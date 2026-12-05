import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  getRater,
  getStudyConfig,
  releaseSingleRater,
  stampPairShown,
  StudyError,
  type RaterDoc,
  type StudyConfigDoc,
} from "@/lib/db";
import { getPairById, getSpecialItem } from "@/lib/data";
import {
  RATER_COOKIE_NAME,
  parseSessionCookieValue,
  verifySessionToken,
} from "@/lib/auth/rater";
import { isRaterExpired } from "@/lib/study/release";

export type RaterRouteStep =
  | "welcome"
  | "consent"
  | "eligibility"
  | "about-you"
  | "pair"
  | "final"
  | "thanks";

export interface ActiveRaterContext {
  config: StudyConfigDoc;
  rater: RaterDoc;
  token: string;
}

export type EntryStateResult =
  | { kind: "closed"; config: StudyConfigDoc }
  | { kind: "welcome"; config: StudyConfigDoc }
  | { kind: "expired"; config: StudyConfigDoc }
  | { kind: "complete"; config: StudyConfigDoc }
  | { kind: "resume"; config: StudyConfigDoc; resumePath: string; currentPosition: number };

export function getCanonicalRaterPath(rater: RaterDoc): string {
  if (!rater.eligibility_at) return "/eligibility";
  if (rater.assignments.length === 0) return "/about-you";
  if (rater.current_position <= 13) return `/pair/${rater.current_position}`;
  return "/final";
}

async function readCookieRater(): Promise<{
  rater: RaterDoc;
  token: string;
} | null> {
  const cookieStore = await cookies();
  const rawCookie = cookieStore.get(RATER_COOKIE_NAME)?.value;
  const parsed = parseSessionCookieValue(rawCookie);
  if (!parsed) return null;

  const rater = await getRater(parsed.raterId);
  if (!rater) return null;

  if (!verifySessionToken(parsed.token, rater.session_token_hash)) {
    return null;
  }

  return { rater, token: parsed.token };
}

/**
 * Resolves entry state for `/` without redirecting.
 */
export async function resolveWelcomeState(): Promise<EntryStateResult> {
  const config = await getStudyConfig();
  if (!config.study_open) {
    return { kind: "closed", config };
  }

  const found = await readCookieRater();
  if (!found) {
    return { kind: "welcome", config };
  }

  const { rater } = found;
  if (rater.status === "complete") {
    return { kind: "complete", config };
  }
  if (rater.status === "partial") {
    return { kind: "expired", config };
  }

  const nowMs = Date.now();
  if (
    isRaterExpired(
      { status: rater.status, session_started_at: rater.session_started_at.toMillis() },
      nowMs,
      config.reservation_hours
    )
  ) {
    await releaseSingleRater(rater.rater_id, nowMs, config.reservation_hours);
    return { kind: "expired", config };
  }

  const resumePath = getCanonicalRaterPath(rater);
  return {
    kind: "resume",
    config,
    resumePath,
    currentPosition: rater.current_position,
  };
}

/**
 * Guards every sub-page (`/consent`, `/eligibility`, `/about-you`, `/pair/[n]`, `/final`, `/thanks`).
 * Redirects out-of-order requests to the rater's canonical step (or `/` when closed/expired/new).
 */
export async function requireRaterStep(
  expectedStep: Exclude<RaterRouteStep, "welcome">,
  pairOrder?: number
): Promise<ActiveRaterContext | null> {
  const config = await getStudyConfig();
  if (!config.study_open) {
    redirect("/");
  }

  const found = await readCookieRater();
  if (!found) {
    if (expectedStep === "consent") {
      return null;
    }
    redirect("/");
  }

  const { rater, token } = found;
  if (rater.status === "complete") {
    if (expectedStep === "thanks") {
      return { config, rater, token };
    }
    redirect("/");
  }

  if (rater.status === "partial") {
    redirect("/");
  }

  const nowMs = Date.now();
  if (
    isRaterExpired(
      { status: rater.status, session_started_at: rater.session_started_at.toMillis() },
      nowMs,
      config.reservation_hours
    )
  ) {
    await releaseSingleRater(rater.rater_id, nowMs, config.reservation_hours);
    redirect("/");
  }

  const canonicalPath = getCanonicalRaterPath(rater);
  const requestedPath =
    expectedStep === "pair" && pairOrder !== undefined
      ? `/pair/${pairOrder}`
      : `/${expectedStep}`;

  if (requestedPath !== canonicalPath) {
    redirect(canonicalPath);
  }

  return { config, rater, token };
}

export async function loadRaterPairForPage(displayOrder: number): Promise<{
  displayOrder: number;
  type: "practice" | "study" | "attention";
  poemA: string;
  poemB: string;
}> {
  const ctx = await requireRaterStep("pair", displayOrder);
  if (!ctx) {
    redirect("/");
  }

  const nowMs = Date.now();
  let assignment;
  try {
    const stamped = await stampPairShown({
      raterId: ctx.rater.rater_id,
      verifyToken: (hash) => verifySessionToken(ctx.token, hash),
      displayOrder,
      nowMs,
      reservationHours: ctx.config.reservation_hours,
    });
    assignment = stamped.assignment;
  } catch (err) {
    if (err instanceof StudyError && err.code === "SESSION_EXPIRED") {
      await releaseSingleRater(ctx.rater.rater_id, nowMs, ctx.config.reservation_hours);
    }
    redirect("/");
  }

  if (assignment.type === "practice" || assignment.type === "attention") {
    const item = assignment.item_id ? getSpecialItem(assignment.item_id) : undefined;
    if (!item) {
      throw new Error(`Missing special item ${assignment.item_id}`);
    }
    return {
      displayOrder,
      type: assignment.type,
      poemA: item.poem_a,
      poemB: item.poem_b,
    };
  }

  const pair = assignment.pair_id ? getPairById(assignment.pair_id) : undefined;
  if (!pair) {
    throw new Error(`Missing pair ${assignment.pair_id}`);
  }
  return {
    displayOrder,
    type: assignment.type,
    poemA: assignment.ai_position === "A" ? pair.ai_poem : pair.real_poem,
    poemB: assignment.ai_position === "A" ? pair.real_poem : pair.ai_poem,
  };
}
