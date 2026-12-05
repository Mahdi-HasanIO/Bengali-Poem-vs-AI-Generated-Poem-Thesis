import type { NextRequest } from "next/server";
import { getPairById, getSpecialItem } from "@/lib/data";
import {
  getStudyConfig,
  releaseSingleRater,
  stampPairShown,
  StudyError,
  timestampToIso,
} from "@/lib/db";
import { readRaterCredentials, verifySessionToken } from "@/lib/auth/rater";
import {
  apiError,
  handleRouteError,
  serializePairResponse,
} from "@/lib/api/rater-response";

export const runtime = "nodejs";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ n: string }> }
) {
  try {
    const { n: rawN } = await context.params;
    if (!/^\d+$/.test(rawN)) {
      return apiError(400, "INVALID_INPUT", "Pair index must be an integer between 0 and 13.");
    }
    const n = Number(rawN);
    if (!Number.isInteger(n) || n < 0 || n > 13) {
      return apiError(400, "INVALID_INPUT", "Pair index must be between 0 and 13.");
    }

    const creds = readRaterCredentials(request);
    if (!creds) {
      return apiError(401, "NO_SESSION", "Valid session cookie required.");
    }

    const config = await getStudyConfig();
    if (!config.study_open) {
      return apiError(423, "STUDY_CLOSED", "This study is closed.");
    }

    const nowMs = Date.now();
    let stamped: Awaited<ReturnType<typeof stampPairShown>>;
    try {
      stamped = await stampPairShown({
        raterId: creds.raterId,
        verifyToken: (hash) => verifySessionToken(creds.token, hash),
        displayOrder: n,
        nowMs,
        reservationHours: config.reservation_hours,
      });
    } catch (err) {
      if (err instanceof StudyError && err.code === "SESSION_EXPIRED") {
        await releaseSingleRater(creds.raterId, nowMs, config.reservation_hours);
      }
      throw err;
    }

    const { assignment, shownAt } = stamped;
    let poemA: string;
    let poemB: string;

    if (assignment.type === "practice" || assignment.type === "attention") {
      const item = assignment.item_id ? getSpecialItem(assignment.item_id) : undefined;
      if (!item) {
        throw new Error(`Missing special item ${String(assignment.item_id)}`);
      }
      poemA = item.poem_a;
      poemB = item.poem_b;
    } else {
      const pair = assignment.pair_id ? getPairById(assignment.pair_id) : undefined;
      if (!pair) {
        throw new Error(`Missing pair ${String(assignment.pair_id)}`);
      }
      if (assignment.ai_position === "A") {
        poemA = pair.ai_poem;
        poemB = pair.real_poem;
      } else {
        poemA = pair.real_poem;
        poemB = pair.ai_poem;
      }
    }

    return serializePairResponse({
      display_order: n,
      type: assignment.type,
      poem_a: poemA,
      poem_b: poemB,
      shown_at: timestampToIso(shownAt)!,
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
