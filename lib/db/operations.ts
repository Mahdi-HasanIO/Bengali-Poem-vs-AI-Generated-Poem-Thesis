import "server-only";
import { FieldPath, FieldValue } from "firebase-admin/firestore";
import { revalidateTag, unstable_cache } from "next/cache";
import { cache } from "react";
import type { LlmType, PairCandidate, Side, StudyAssignmentItem } from "@/lib/study/assign";
import { buildAssignment } from "@/lib/study/assign";
import type { Rng } from "@/lib/study/rng";
import {
  FAMILIAR_WITH_KEYS,
  SCALE_KEYS,
  createEmptyAgg,
  isRaterExpired,
  normalizeFamiliarWith,
  normalizeScale5,
  planRelease,
  type FamiliarWithKey,
  type RaterAggData,
  type ScaleKey,
} from "@/lib/study/release";
import { createEmptySummaryData, type SummaryAnswersDist } from "@/lib/study/summary";
import { attentionPassed } from "@/lib/study/scoring";
import { deriveShownAtMs } from "@/lib/study/timing";
import type { Pair, StudyConfigFile } from "@/lib/data";
import {
  coverageRef,
  idLockRef,
  idLocksCollection,
  raterRef,
  ratersCollection,
  responseRef,
  responsesCollection,
  studyConfigRef,
  summaryRef,
} from "./collections";
import {
  commitOptimistic,
  getDb,
  runCountedTransaction,
  timestampFromMillis,
} from "./firestore";
import { recordRead, recordWrite } from "./metrics";
import type {
  BrowserFamily,
  CoverageDoc,
  DeviceType,
  RaterAssignmentDoc,
  RaterBackgroundInput,
  RaterDoc,
  ResponseDoc,
  StudyConfigDoc,
  SummaryDoc,
} from "./types";

export type StudyErrorCode =
  | "INVALID_INPUT"
  | "NO_SESSION"
  | "ELIGIBILITY_REQUIRED"
  | "ID_ALREADY_USED"
  | "WRONG_POSITION"
  | "ALREADY_ANSWERED"
  | "ALREADY_COMPLETE"
  | "SESSION_EXPIRED"
  | "STUDY_CLOSED"
  | "ASSIGNMENT_FAILED"
  | "BUSY";

export class StudyError extends Error {
  readonly status: number;
  readonly code: StudyErrorCode;

  constructor(status: number, code: StudyErrorCode, message: string) {
    super(message);
    this.name = "StudyError";
    this.status = status;
    this.code = code;
  }
}

function toStudyAssignmentItems(docs: readonly RaterAssignmentDoc[]): StudyAssignmentItem[] {
  return docs.map((d) => ({
    display_order: d.display_order,
    type: d.type,
    pair_id: d.pair_id,
    item_id: d.item_id,
    page_type: d.page_type,
    ai_position: d.ai_position,
    reserved_at: d.reserved_at ? d.reserved_at.toMillis() : null,
    released_at: d.released_at ? d.released_at.toMillis() : null,
    answered: d.answered,
    shown_at: d.shown_at ? d.shown_at.toMillis() : null,
  }));
}

function toAssignmentDocs(items: readonly StudyAssignmentItem[]): RaterAssignmentDoc[] {
  return items.map((item) => ({
    display_order: item.display_order,
    type: item.type,
    pair_id: item.pair_id,
    item_id: item.item_id,
    page_type: item.page_type,
    ai_position: item.ai_position,
    reserved_at: item.reserved_at !== null ? timestampFromMillis(item.reserved_at) : null,
    released_at: item.released_at !== null ? timestampFromMillis(item.released_at) : null,
    answered: item.answered,
    shown_at: item.shown_at !== null ? timestampFromMillis(item.shown_at) : null,
  }));
}

function buildAggMergeIncrements(agg: RaterAggData): Record<string, unknown> {
  const byLlmType: Record<string, Record<string, unknown>> = {};
  for (const llmType of ["Bangla-specific", "Multilingual"] as const) {
    const entry = agg.by_llm_type[llmType];
    if (
      entry &&
      (entry.n !== 0 ||
        entry.stars_ai_sum !== 0 ||
        entry.stars_real_sum !== 0 ||
        entry.correct !== 0)
    ) {
      byLlmType[llmType] = {
        n: FieldValue.increment(entry.n),
        stars_ai_sum: FieldValue.increment(entry.stars_ai_sum),
        stars_real_sum: FieldValue.increment(entry.stars_real_sum),
        correct: FieldValue.increment(entry.correct),
      };
    }
  }

  const byLlm: Record<string, unknown> = {};
  for (const [llm, count] of Object.entries(agg.by_llm)) {
    if (count !== 0) {
      byLlm[llm] = FieldValue.increment(count);
    }
  }

  const byPoet: Record<string, unknown> = {};
  for (const [poet, count] of Object.entries(agg.by_poet)) {
    if (count !== 0) {
      byPoet[poet] = FieldValue.increment(count);
    }
  }

  const buildScalePatch = (dist?: Partial<Record<string, number>>) => {
    if (!dist) return undefined;
    const patch: Record<string, unknown> = {};
    for (const k of SCALE_KEYS) {
      const val = dist[k] ?? 0;
      if (val !== 0) patch[k] = FieldValue.increment(val);
    }
    return Object.keys(patch).length > 0 ? patch : undefined;
  };

  const starsAiPatch = buildScalePatch(agg.stars_ai_dist);
  const starsRealPatch = buildScalePatch(agg.stars_real_dist);
  const confPatch = buildScalePatch(agg.confidence_dist);

  const familiarWithPatch: Record<string, unknown> = {};
  if (agg.familiar_with) {
    for (const k of FAMILIAR_WITH_KEYS) {
      const val = agg.familiar_with[k] ?? 0;
      if (val !== 0) familiarWithPatch[k] = FieldValue.increment(val);
    }
  }

  const out: Record<string, unknown> = {};
  if (Object.keys(byLlmType).length > 0) out.by_llm_type = byLlmType;
  if (Object.keys(byLlm).length > 0) out.by_llm = byLlm;
  if (Object.keys(byPoet).length > 0) out.by_poet = byPoet;
  if (starsAiPatch) out.stars_ai_dist = starsAiPatch;
  if (starsRealPatch) out.stars_real_dist = starsRealPatch;
  if (confPatch) out.confidence_dist = confPatch;
  if ((agg.preferred_ai ?? 0) !== 0) {
    out.preferred_ai = FieldValue.increment(agg.preferred_ai!);
  }
  if (Object.keys(familiarWithPatch).length > 0) {
    out.familiar_with = familiarWithPatch;
  }
  return out;
}

/** Reads config/study from Firestore (1 read). Admin pages use this so they always show the stored value. */
export async function getStudyConfigFresh(): Promise<StudyConfigDoc> {
  let snap;
  try {
    snap = await studyConfigRef().get();
  } catch (err) {
    const code = (err as { code?: unknown } | null)?.code;
    if (code === 5 || code === 7) {
      throw new Error(
        "Cloud Firestore database is not ready for this project. In Firebase Console, create the Firestore (default) database (region asia-south1), then run `npm run seed-config` — or run locally with `npm run dev:emu`."
      );
    }
    throw err;
  }
  recordRead(1);
  if (!snap.exists) {
    throw new Error("config/study document is missing. Run npm run seed-config first.");
  }
  return snap.data()!;
}

export const STUDY_CONFIG_CACHE_TAG = "study-config";
/** Upper bound for how long a config change made outside the admin UI (seed script) takes to apply. */
export const STUDY_CONFIG_CACHE_SECONDS = 30;

type CachedConfig = Omit<StudyConfigDoc, "updated_at"> & { updated_at_ms: number | null };

const getCachedConfigData = unstable_cache(
  async (): Promise<CachedConfig> => {
    const { updated_at, ...rest } = await getStudyConfigFresh();
    return { ...rest, updated_at_ms: updated_at ? updated_at.toMillis() : null };
  },
  ["study-config-v1"],
  { tags: [STUDY_CONFIG_CACHE_TAG], revalidate: STUDY_CONFIG_CACHE_SECONDS }
);

function isOutsideNextCacheScope(err: unknown): boolean {
  return err instanceof Error && /incrementalCache missing/i.test(err.message);
}

/**
 * config/study for participant requests: served from the Next.js data cache
 * (shared across requests and instances on Vercel), so most requests cost 0
 * Firestore reads. The admin "Study open" switch invalidates it at once
 * (invalidateStudyConfigCache); other writes apply within STUDY_CONFIG_CACHE_SECONDS.
 * Outside a Next.js server (scripts, tests) it reads Firestore directly.
 * React.cache dedupes calls within one request.
 */
export const getStudyConfig = cache(async (): Promise<StudyConfigDoc> => {
  let data: CachedConfig;
  try {
    data = await getCachedConfigData();
  } catch (err) {
    if (isOutsideNextCacheScope(err)) return getStudyConfigFresh();
    throw err;
  }
  const { updated_at_ms, ...rest } = data;
  return {
    ...rest,
    updated_at: timestampFromMillis(updated_at_ms ?? 0),
  };
});

/** Call after writing config/study from a route handler. No-op outside a Next.js server. */
export function invalidateStudyConfigCache(): void {
  try {
    revalidateTag(STUDY_CONFIG_CACHE_TAG, { expire: 0 });
  } catch {
    // Outside a Next.js request (scripts/tests): nothing is cached there.
  }
}

export async function getCoverage(): Promise<CoverageDoc | null> {
  const snap = await coverageRef().get();
  recordRead(1);
  return snap.exists ? snap.data()! : null;
}

export async function getSummary(): Promise<SummaryDoc | null> {
  const snap = await summaryRef().get();
  recordRead(1);
  return snap.exists ? snap.data()! : null;
}

export async function getRater(raterId: string): Promise<RaterDoc | null> {
  const snap = await raterRef(raterId).get();
  recordRead(1);
  return snap.exists ? snap.data()! : null;
}

export async function getResponsesForRater(raterId: string): Promise<ResponseDoc[]> {
  const snap = await responsesCollection()
    .where("rater_id", "==", raterId)
    .orderBy("display_order", "asc")
    .get();
  recordRead(Math.max(1, snap.size));
  return snap.docs.map((d) => d.data());
}

export async function createRaterWithConsent(params: {
  raterId: string;
  tokenHash: string;
  consentVersion: string;
  dataVersion: string;
  deviceType: DeviceType;
  browserFamily: BrowserFamily;
  nowMs: number;
}): Promise<RaterDoc> {
  const nowTs = timestampFromMillis(params.nowMs);

  const raterDoc: RaterDoc = {
    rater_id: params.raterId,
    session_token_hash: params.tokenHash,
    consent_version: params.consentVersion,
    data_version: params.dataVersion,
    consent_at: nowTs,
    device_type: params.deviceType,
    browser_family: params.browserFamily,
    university: null,
    university_other: null,
    department: null,
    department_other: null,
    id_hash: null,
    eligibility_at: null,
    age_band: null,
    education_level: null,
    lit_background: null,
    lit_description: null,
    bangla_reading: null,
    poetry_reading: null,
    poetry_writing: null,
    ai_use: null,
    first_language: null,
    first_language_other: null,
    gender: null,
    participated_before: null,
    status: "in_progress",
    session_started_at: nowTs,
    assigned_at: null,
    current_position: 0,
    finished_at: null,
    flags: [],
    assignments: [],
    agg: createEmptyAgg(),
    poet_familiarity: null,
    decision_reason: null,
    comment: null,
    attention_passed: null,
    thanked_at: null,
  };

  // Writes only (no reads), so an atomic batch instead of a transaction: no locks
  // to wait for when many people consent at the same moment.
  await commitOptimistic("consent", async () => {
    const batch = getDb().batch();
    batch.create(raterRef(params.raterId), raterDoc);
    batch.set(
      summaryRef(),
      {
        in_progress: FieldValue.increment(1),
        updated_at: nowTs,
      } as unknown as Partial<SummaryDoc>,
      { merge: true }
    );
    return { batch, result: undefined };
  });
  recordWrite(2);

  return raterDoc;
}

export async function claimEligibility(params: {
  raterId: string;
  verifyToken?: (expectedHash: string) => boolean;
  university: string;
  universityOther: string | null;
  department: string;
  departmentOther: string | null;
  idHash: string;
  nowMs: number;
  reservationHours: number;
}): Promise<void> {
  const nowTs = timestampFromMillis(params.nowMs);

  const outcome = await runCountedTransaction(async (tx) => {
    const raterSnap = await tx.get(raterRef(params.raterId));
    recordRead(1);
    if (!raterSnap.exists) {
      throw new StudyError(401, "NO_SESSION", "Rater session does not exist.");
    }

    const rater = raterSnap.data()!;
    if (params.verifyToken && !params.verifyToken(rater.session_token_hash)) {
      throw new StudyError(401, "NO_SESSION", "Invalid session token.");
    }
    if (rater.status === "complete") {
      throw new StudyError(409, "ALREADY_COMPLETE", "Study already completed.");
    }
    if (
      rater.status === "partial" ||
      isRaterExpired(
        {
          status: rater.status,
          session_started_at: rater.session_started_at.toMillis(),
        },
        params.nowMs,
        params.reservationHours
      )
    ) {
      throw new StudyError(410, "SESSION_EXPIRED", "Session has expired.");
    }

    if (rater.eligibility_at !== null && rater.id_hash !== params.idHash) {
      throw new StudyError(
        409,
        "ALREADY_ANSWERED",
        "Eligibility has already been completed for this session."
      );
    }

    const lockSnap = await tx.get(idLockRef(params.idHash));
    recordRead(1);

    if (!lockSnap.exists) {
      tx.create(idLockRef(params.idHash), {
        rater_id: params.raterId,
        created_at: nowTs,
      });
      tx.update(raterRef(params.raterId), {
        university: params.university,
        university_other: params.universityOther,
        department: params.department,
        department_other: params.departmentOther,
        id_hash: params.idHash,
        eligibility_at: nowTs,
      });
      recordWrite(2);
      return { allowed: true as const };
    }

    const lock = lockSnap.data()!;
    if (lock.rater_id === params.raterId) {
      if (rater.eligibility_at === null) {
        tx.update(raterRef(params.raterId), {
          university: params.university,
          university_other: params.universityOther,
          department: params.department,
          department_other: params.departmentOther,
          id_hash: params.idHash,
          eligibility_at: nowTs,
        });
        recordWrite(1);
      }
      return { allowed: true as const };
    }

    const ownerSnap = await tx.get(raterRef(lock.rater_id));
    recordRead(1);
    const owner = ownerSnap.exists ? ownerSnap.data()! : null;
    const ownerIsActive =
      owner !== null &&
      (owner.status === "complete" ||
        (owner.status === "in_progress" &&
          !isRaterExpired(
            {
              status: owner.status,
              session_started_at: owner.session_started_at.toMillis(),
            },
            params.nowMs,
            params.reservationHours
          )));

    if (ownerIsActive) {
      tx.update(raterRef(params.raterId), {
        flags: FieldValue.arrayUnion("blocked_duplicate_id") as unknown as string[],
      });
      tx.set(
        summaryRef(),
        {
          blocked_duplicate_id: FieldValue.increment(1),
          updated_at: nowTs,
        } as unknown as Partial<SummaryDoc>,
        { merge: true }
      );
      recordWrite(2);
      return { allowed: false as const };
    }

    // Take over expired or partial lock
    tx.set(idLockRef(params.idHash), {
      rater_id: params.raterId,
      created_at: nowTs,
    });
    tx.update(raterRef(params.raterId), {
      university: params.university,
      university_other: params.universityOther,
      department: params.department,
      department_other: params.departmentOther,
      id_hash: params.idHash,
      eligibility_at: nowTs,
    });
    recordWrite(2);
    return { allowed: true as const };
  });

  if (!outcome.allowed) {
    throw new StudyError(
      409,
      "ID_ALREADY_USED",
      "This student ID has already been used for this study."
    );
  }
}

export async function releaseSingleRater(
  raterId: string,
  nowMs: number,
  reservationHours: number
): Promise<{ released: boolean; rater: RaterDoc | null }> {
  const nowTs = timestampFromMillis(nowMs);

  return runCountedTransaction(async (tx) => {
    const raterSnap = await tx.get(raterRef(raterId));
    recordRead(1);
    if (!raterSnap.exists) {
      return { released: false, rater: null };
    }

    const rater = raterSnap.data()!;
    const plan = planRelease(
      {
        status: rater.status,
        session_started_at: rater.session_started_at.toMillis(),
        id_hash: rater.id_hash,
        assignments: toStudyAssignmentItems(rater.assignments),
        agg: rater.agg,
        flags: rater.flags,
      },
      nowMs,
      { reservation_hours: reservationHours }
    );

    if (!plan.shouldRelease) {
      return { released: false, rater };
    }

    let lockOwned = false;
    if (plan.id_hash) {
      const lockSnap = await tx.get(idLockRef(plan.id_hash));
      recordRead(1);
      if (lockSnap.exists && lockSnap.data()!.rater_id === raterId) {
        lockOwned = true;
      }
    }

    const updatedAssignmentDocs = toAssignmentDocs(plan.assignments);
    tx.update(raterRef(raterId), {
      status: plan.newStatus,
      assignments: updatedAssignmentDocs,
    });
    recordWrite(1);

    if (lockOwned && plan.id_hash) {
      tx.delete(idLockRef(plan.id_hash));
      recordWrite(1);
    }

    if (plan.counterDeltas.length > 0) {
      const pairsPatch: Record<string, Record<string, unknown>> = {};
      for (const delta of plan.counterDeltas) {
        const entry: Record<string, unknown> = {
          total: FieldValue.increment(delta.total),
        };
        if (delta.page1 !== 0) {
          entry.page1 = FieldValue.increment(delta.page1);
        }
        pairsPatch[delta.pair_id] = entry;
      }
      tx.set(
        coverageRef(),
        {
          pairs: pairsPatch,
          updated_at: nowTs,
        } as unknown as Partial<CoverageDoc>,
        { merge: true }
      );
      recordWrite(1);
    }

    const summaryPatch: Record<string, unknown> = {
      in_progress: FieldValue.increment(plan.summaryDeltas.in_progress),
      partial: FieldValue.increment(plan.summaryDeltas.partial),
      responses_partial: FieldValue.increment(plan.summaryDeltas.responses_partial),
      updated_at: nowTs,
      ...buildAggMergeIncrements(rater.agg),
    };
    if (plan.summaryDeltas.flagged_participated_before !== 0) {
      summaryPatch.flagged_participated_before = FieldValue.increment(
        plan.summaryDeltas.flagged_participated_before
      );
    }

    tx.set(summaryRef(), summaryPatch as Partial<SummaryDoc>, { merge: true });
    recordWrite(1);

    return {
      released: true,
      rater: {
        ...rater,
        status: plan.newStatus,
        assignments: updatedAssignmentDocs,
      },
    };
  });
}

export async function releaseExpiredRaters(
  nowMs: number,
  reservationHours: number,
  limit = 20
): Promise<number> {
  const cutoffMs = nowMs - reservationHours * 3600 * 1000;
  const cutoffTs = timestampFromMillis(cutoffMs);

  const snap = await ratersCollection()
    .where("status", "==", "in_progress")
    .where("session_started_at", "<", cutoffTs)
    .orderBy("session_started_at", "asc")
    .limit(limit)
    .get();
  recordRead(Math.max(1, snap.size));

  let releasedCount = 0;
  for (const doc of snap.docs) {
    const res = await releaseSingleRater(doc.id, nowMs, reservationHours);
    if (res.released) releasedCount += 1;
  }
  return releasedCount;
}

export async function assignRaterBackground(params: {
  raterId: string;
  verifyToken?: (expectedHash: string) => boolean;
  background: RaterBackgroundInput;
  nowMs: number;
  config: StudyConfigDoc;
  pairs: readonly PairCandidate[];
  rng: Rng;
}): Promise<{ rater: RaterDoc; alreadyAssigned: boolean }> {
  const db = getDb();
  const nowTs = timestampFromMillis(params.nowMs);

  // Optimistic commit instead of a locking transaction: many raters can start at
  // the same moment and all of them touch counters/coverage. The assignment is
  // computed from the coverage that was read and committed only if coverage (and
  // the rater) are unchanged since that read, so the cap and page-1 rules are
  // applied to the exact state they change. Otherwise: fresh read and retry.
  const outcome = await commitOptimistic("assignment", async () => {
    const [raterSnap, coverageSnap] = await db.getAll(raterRef(params.raterId), coverageRef());
    recordRead(2);
    if (!raterSnap.exists) {
      throw new StudyError(401, "NO_SESSION", "Rater session does not exist.");
    }

    const rater = raterSnap.data() as RaterDoc;
    if (params.verifyToken && !params.verifyToken(rater.session_token_hash)) {
      throw new StudyError(401, "NO_SESSION", "Invalid session token.");
    }
    if (rater.status === "complete") {
      throw new StudyError(409, "ALREADY_COMPLETE", "Study already completed.");
    }
    if (rater.status === "partial") {
      throw new StudyError(410, "SESSION_EXPIRED", "Session has expired.");
    }
    if (
      isRaterExpired(
        {
          status: rater.status,
          session_started_at: rater.session_started_at.toMillis(),
        },
        params.nowMs,
        params.config.reservation_hours
      )
    ) {
      throw new StudyError(410, "SESSION_EXPIRED", "Session has expired.");
    }
    if (!rater.eligibility_at) {
      throw new StudyError(
        409,
        "ELIGIBILITY_REQUIRED",
        "Eligibility check must be completed before background."
      );
    }

    // Idempotent if already assigned
    if (rater.assignments.length > 0) {
      return { result: { rater, alreadyAssigned: true, writes: 0 } };
    }

    if (!coverageSnap.exists) {
      throw new Error("counters/coverage document is missing. Run npm run seed-config first.");
    }
    const coverageMap = (coverageSnap.data() as CoverageDoc).pairs ?? {};

    const { items, counterDeltas } = buildAssignment({
      pairs: params.pairs,
      coverage: coverageMap,
      config: params.config,
      rng: params.rng,
      now: params.nowMs,
    });

    const assignmentDocs = toAssignmentDocs(items);
    const flags = Array.from(
      new Set([
        ...rater.flags,
        ...(params.background.participated_before === "yes" ? ["participated_before"] : []),
      ])
    );

    const raterUpdate: Partial<RaterDoc> = {
      ...params.background,
      flags,
      assignments: assignmentDocs,
      assigned_at: nowTs,
      agg: rater.agg ?? createEmptyAgg(),
    };

    // Field-path increments (FieldPath, so any pair id is safe) on the coverage map.
    const coverageArgs: unknown[] = [];
    for (const delta of counterDeltas) {
      coverageArgs.push(new FieldPath("pairs", delta.pair_id, "total"), FieldValue.increment(delta.total));
      if (delta.page1 !== 0) {
        coverageArgs.push(new FieldPath("pairs", delta.pair_id, "page1"), FieldValue.increment(delta.page1));
      }
    }

    const batch = db.batch();
    batch.update(raterRef(params.raterId), raterUpdate, {
      lastUpdateTime: raterSnap.updateTime!,
    });
    batch.update(
      coverageRef(),
      "updated_at",
      nowTs,
      ...coverageArgs,
      { lastUpdateTime: coverageSnap.updateTime! }
    );
    return {
      batch,
      result: { rater: { ...rater, ...raterUpdate }, alreadyAssigned: false, writes: 2 },
    };
  }, { deadlineMs: 20_000, maxDelayMs: 400 });

  recordWrite(outcome.writes);
  return { rater: outcome.rater, alreadyAssigned: outcome.alreadyAssigned };
}

/**
 * Checks that pair `displayOrder` may be shown to this rater (pure, no I/O, no write).
 * Same rules as before: in progress, not expired, assigned, n == current_position,
 * not answered. shown_at is no longer stamped here (see deriveShownAtMs).
 */
export function resolvePairForView(params: {
  rater: RaterDoc;
  displayOrder: number;
  nowMs: number;
  reservationHours: number;
}): RaterAssignmentDoc {
  const { rater } = params;
  if (rater.status === "complete") {
    throw new StudyError(409, "ALREADY_COMPLETE", "Study already completed.");
  }
  if (rater.status === "partial") {
    throw new StudyError(410, "SESSION_EXPIRED", "Session has expired.");
  }
  if (
    isRaterExpired(
      { status: rater.status, session_started_at: rater.session_started_at.toMillis() },
      params.nowMs,
      params.reservationHours
    )
  ) {
    throw new StudyError(410, "SESSION_EXPIRED", "Session has expired.");
  }
  if (rater.assignments.length !== 14) {
    throw new StudyError(409, "WRONG_POSITION", "Background step not completed.");
  }
  const assignment = rater.assignments[params.displayOrder];
  if (!assignment) {
    throw new StudyError(409, "WRONG_POSITION", "Invalid pair position.");
  }
  if (assignment.answered) {
    throw new StudyError(409, "ALREADY_ANSWERED", "This pair has already been answered.");
  }
  if (params.displayOrder !== rater.current_position) {
    throw new StudyError(
      409,
      "WRONG_POSITION",
      `Expected position ${rater.current_position}, got ${params.displayOrder}.`
    );
  }
  return assignment;
}

export interface SubmitAnswerInput {
  stars_A: number;
  stars_B: number;
  preferred: Side;
  human_guess: Side;
  confidence: number;
  familiar_with: "none" | "A" | "B" | "both";
}

export interface SubmitTimingInput {
  /** Milliseconds the pair has been on screen, measured in the browser. Optional for older clients. */
  ms_since_shown?: number;
  ms_to_first_answer: number;
  active_ms: number;
  hidden_ms: number;
  tab_hidden_count: number;
  answer_changes: number;
}

export async function submitPairResponse(params: {
  raterId: string;
  verifyToken?: (expectedHash: string) => boolean;
  displayOrder: number;
  answers: SubmitAnswerInput;
  timing: SubmitTimingInput;
  nowMs: number;
  reservationHours: number;
  getPairById: (pairId: string) => Pair | undefined;
  /** Idempotency key chosen by the browser for this pair view (optional for older clients). */
  submitId?: string;
}): Promise<{ nextPosition: number; done: boolean }> {
  const submittedTs = timestampFromMillis(params.nowMs);

  return runCountedTransaction(async (tx) => {
    const raterSnap = await tx.get(raterRef(params.raterId));
    recordRead(1);
    if (!raterSnap.exists) {
      throw new StudyError(401, "NO_SESSION", "Rater session does not exist.");
    }

    const rater = raterSnap.data()!;
    if (params.verifyToken && !params.verifyToken(rater.session_token_hash)) {
      throw new StudyError(401, "NO_SESSION", "Invalid session token.");
    }
    // Same answer sent again (retry after a lost reply, double submit): it is
    // already stored once, so return the same result and write nothing.
    if (
      params.submitId &&
      rater.last_submit_id === params.submitId &&
      rater.last_submit_order === params.displayOrder
    ) {
      return { nextPosition: params.displayOrder + 1, done: params.displayOrder === 13 };
    }
    if (rater.status === "complete") {
      throw new StudyError(409, "ALREADY_COMPLETE", "Study already completed.");
    }
    if (rater.status === "partial") {
      throw new StudyError(410, "SESSION_EXPIRED", "Session has expired.");
    }
    if (
      isRaterExpired(
        {
          status: rater.status,
          session_started_at: rater.session_started_at.toMillis(),
        },
        params.nowMs,
        params.reservationHours
      )
    ) {
      throw new StudyError(410, "SESSION_EXPIRED", "Session has expired.");
    }

    if (rater.assignments.length !== 14) {
      throw new StudyError(409, "WRONG_POSITION", "Background step not completed.");
    }

    const assignment = rater.assignments[params.displayOrder];
    if (!assignment) {
      throw new StudyError(409, "WRONG_POSITION", "Invalid pair position.");
    }
    if (assignment.answered) {
      throw new StudyError(409, "ALREADY_ANSWERED", "This pair has already been answered.");
    }
    if (params.displayOrder !== rater.current_position) {
      throw new StudyError(
        409,
        "WRONG_POSITION",
        `Expected position ${rater.current_position}, got ${params.displayOrder}.`
      );
    }

    // shown_at (no write when the pair is shown): the browser reports how long the
    // pair has been on screen (ms_since_shown); the server clamps it between the
    // previous submit (or assignment) time and now. A value stamped by an older
    // version of the app (assignment.shown_at) wins when present.
    const shownMs = deriveShownAtMs({
      stampedMs: assignment.shown_at ? assignment.shown_at.toMillis() : null,
      lowerBoundMs: (rater.last_submitted_at ?? rater.assigned_at ?? rater.session_started_at).toMillis(),
      submittedMs: params.nowMs,
      msSinceShown: params.timing.ms_since_shown,
    });
    const shownTs = timestampFromMillis(shownMs);
    const elapsedMs = Math.max(0, params.nowMs - shownMs);
    const clampedFirstMs = Math.min(Math.max(0, params.timing.ms_to_first_answer), elapsedMs);
    const firstAnswerTs = timestampFromMillis(shownMs + clampedFirstMs);

    const updatedAssignments = rater.assignments.map((item, idx) =>
      idx === params.displayOrder ? { ...item, shown_at: shownTs, answered: true } : item
    );
    const nextPosition = params.displayOrder + 1;

    if (assignment.type === "practice") {
      tx.update(raterRef(params.raterId), {
        assignments: updatedAssignments,
        current_position: nextPosition,
        last_submitted_at: submittedTs,
        last_submit_id: params.submitId ?? null,
        last_submit_order: params.displayOrder,
      });
      recordWrite(1);
      return { nextPosition, done: false };
    }

    const nn = String(params.displayOrder).padStart(2, "0");
    const respId = `${params.raterId}_${nn}`;

    let responseDoc: ResponseDoc;
    const nextAgg: RaterAggData = {
      n: rater.agg.n,
      by_llm_type: {
        "Bangla-specific": { ...rater.agg.by_llm_type["Bangla-specific"] },
        Multilingual: { ...rater.agg.by_llm_type.Multilingual },
      },
      by_llm: { ...rater.agg.by_llm },
      by_poet: { ...rater.agg.by_poet },
      stars_ai_dist: normalizeScale5(rater.agg.stars_ai_dist),
      stars_real_dist: normalizeScale5(rater.agg.stars_real_dist),
      confidence_dist: normalizeScale5(rater.agg.confidence_dist),
      preferred_ai: rater.agg.preferred_ai ?? 0,
      familiar_with: normalizeFamiliarWith(rater.agg.familiar_with),
    };

    if (assignment.type === "study") {
      if (!assignment.pair_id || !assignment.ai_position) {
        throw new Error(`Malformed study assignment at order ${params.displayOrder}`);
      }
      const pair = params.getPairById(assignment.pair_id);
      if (!pair) {
        throw new Error(`Missing pair ${assignment.pair_id} in data layer`);
      }

      responseDoc = {
        rater_id: params.raterId,
        pair_id: pair.pair_id,
        poem_id: pair.poem_id,
        llm: pair.llm,
        llm_type: pair.llm_type,
        poet: pair.poet,
        page_type: assignment.page_type,
        display_order: params.displayOrder,
        ai_position: assignment.ai_position,
        is_attention_check: false,
        stars_A: params.answers.stars_A,
        stars_B: params.answers.stars_B,
        preferred: params.answers.preferred,
        human_guess: params.answers.human_guess,
        confidence: params.answers.confidence,
        familiar_with: params.answers.familiar_with,
        shown_at: shownTs,
        first_answer_at: firstAnswerTs,
        submitted_at: submittedTs,
        time_on_pair_s: elapsedMs / 1000,
        time_to_first_answer_s: clampedFirstMs / 1000,
        active_time_s: params.timing.active_ms / 1000,
        tab_hidden_count: params.timing.tab_hidden_count,
        hidden_time_s: params.timing.hidden_ms / 1000,
        answer_changes: params.timing.answer_changes,
      };

      const starsAi =
        assignment.ai_position === "A" ? params.answers.stars_A : params.answers.stars_B;
      const starsReal =
        assignment.ai_position === "A" ? params.answers.stars_B : params.answers.stars_A;
      const realSide: Side = assignment.ai_position === "A" ? "B" : "A";
      const isCorrect = params.answers.human_guess === realSide ? 1 : 0;

      nextAgg.n += 1;
      const typeBucket = nextAgg.by_llm_type[pair.llm_type as LlmType];
      typeBucket.n += 1;
      typeBucket.stars_ai_sum += starsAi;
      typeBucket.stars_real_sum += starsReal;
      typeBucket.correct += isCorrect;
      nextAgg.by_llm[pair.llm] = (nextAgg.by_llm[pair.llm] ?? 0) + 1;
      nextAgg.by_poet[pair.poet] = (nextAgg.by_poet[pair.poet] ?? 0) + 1;
      const aiKey = String(starsAi) as ScaleKey;
      const realKey = String(starsReal) as ScaleKey;
      const confKey = String(params.answers.confidence) as ScaleKey;
      const famKey = params.answers.familiar_with as FamiliarWithKey;
      nextAgg.stars_ai_dist![aiKey] += 1;
      nextAgg.stars_real_dist![realKey] += 1;
      nextAgg.confidence_dist![confKey] += 1;
      if (params.answers.preferred === assignment.ai_position) {
        nextAgg.preferred_ai = (nextAgg.preferred_ai ?? 0) + 1;
      }
      nextAgg.familiar_with![famKey] += 1;
    } else {
      // Attention check item
      const itemId = assignment.item_id ?? "ATTN_1";
      responseDoc = {
        rater_id: params.raterId,
        pair_id: itemId,
        poem_id: itemId,
        llm: null,
        llm_type: null,
        poet: null,
        page_type: null,
        display_order: params.displayOrder,
        ai_position: null,
        is_attention_check: true,
        stars_A: params.answers.stars_A,
        stars_B: params.answers.stars_B,
        preferred: params.answers.preferred,
        human_guess: params.answers.human_guess,
        confidence: params.answers.confidence,
        familiar_with: params.answers.familiar_with,
        shown_at: shownTs,
        first_answer_at: firstAnswerTs,
        submitted_at: submittedTs,
        time_on_pair_s: elapsedMs / 1000,
        time_to_first_answer_s: clampedFirstMs / 1000,
        active_time_s: params.timing.active_ms / 1000,
        tab_hidden_count: params.timing.tab_hidden_count,
        hidden_time_s: params.timing.hidden_ms / 1000,
        answer_changes: params.timing.answer_changes,
      };
    }

    tx.set(responseRef(respId), responseDoc);
    tx.update(raterRef(params.raterId), {
      assignments: updatedAssignments,
      current_position: nextPosition,
      last_submitted_at: submittedTs,
      last_submit_id: params.submitId ?? null,
      last_submit_order: params.displayOrder,
      agg: nextAgg,
    });
    recordWrite(2);

    return { nextPosition, done: params.displayOrder === 13 };
  });
}

/**
 * Flattens a nested patch ({a: {b: increment(1)}}) into update() arguments
 * [FieldPath("a","b"), increment(1), ...] so update() only touches those leaves
 * (an update() with a nested object would replace the whole map).
 */
function toFieldPathArgs(patch: Record<string, unknown>, prefix: string[] = []): unknown[] {
  const out: unknown[] = [];
  for (const [key, value] of Object.entries(patch)) {
    const path = [...prefix, key];
    if (
      value !== null &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      Object.getPrototypeOf(value) === Object.prototype
    ) {
      out.push(...toFieldPathArgs(value as Record<string, unknown>, path));
    } else {
      out.push(new FieldPath(...path), value);
    }
  }
  return out;
}

export async function finishRater(params: {
  raterId: string;
  verifyToken?: (expectedHash: string) => boolean;
  poetFamiliarity: Record<string, number>;
  decisionReason: string;
  comment: string;
  nowMs: number;
  reservationHours: number;
  brokenSide: Side;
  /** Idempotency key chosen by the browser (optional for older clients). */
  submitId?: string;
}): Promise<{ status: "complete"; attentionPassed: boolean }> {
  const db = getDb();
  const nowTs = timestampFromMillis(params.nowMs);
  const trimmedReason = params.decisionReason.trim();
  const trimmedComment = params.comment.trim();
  const needsSummaryRead = trimmedReason.length > 0 || trimmedComment.length > 0;

  // Optimistic commit (no read locks): counters/summary is written by every
  // participant, so a locking transaction that reads it aborts under a burst.
  // The rater update is conditional on the rater being unchanged since it was
  // read (exactly one finish can win); the summary update is conditional on the
  // summary being unchanged only when its recent free-text lists were read.
  const outcome = await commitOptimistic("finish", async () => {
    const [raterSnap, summarySnap] = needsSummaryRead
      ? await db.getAll(raterRef(params.raterId), summaryRef())
      : [await raterRef(params.raterId).get(), null];
    recordRead(needsSummaryRead ? 2 : 1);
    if (!raterSnap.exists) {
      throw new StudyError(401, "NO_SESSION", "Rater session does not exist.");
    }

    const rater = raterSnap.data() as RaterDoc;
    if (params.verifyToken && !params.verifyToken(rater.session_token_hash)) {
      throw new StudyError(401, "NO_SESSION", "Invalid session token.");
    }
    if (
      rater.status === "complete" &&
      params.submitId &&
      rater.finish_submit_id === params.submitId
    ) {
      // Repeat of the finish that was already saved: same result, no write.
      return {
        result: {
          status: "complete" as const,
          attentionPassed: rater.attention_passed === true,
          wrote: false,
        },
      };
    }
    if (rater.status === "complete") {
      throw new StudyError(409, "ALREADY_COMPLETE", "Study already completed.");
    }
    if (rater.status === "partial") {
      throw new StudyError(410, "SESSION_EXPIRED", "Session has expired.");
    }
    if (
      isRaterExpired(
        {
          status: rater.status,
          session_started_at: rater.session_started_at.toMillis(),
        },
        params.nowMs,
        params.reservationHours
      )
    ) {
      throw new StudyError(410, "SESSION_EXPIRED", "Session has expired.");
    }

    if (
      rater.assignments.length !== 14 ||
      rater.assignments.slice(1).some((a) => !a.answered)
    ) {
      throw new StudyError(
        409,
        "WRONG_POSITION",
        "All pairs 1 through 13 must be answered before finishing."
      );
    }

    const attnAssignment = rater.assignments.find((a) => a.type === "attention");
    if (!attnAssignment) {
      throw new Error(`Missing attention assignment for rater ${params.raterId}`);
    }
    const attnNn = String(attnAssignment.display_order).padStart(2, "0");
    const attnRespSnap = await responseRef(`${params.raterId}_${attnNn}`).get();
    recordRead(1);
    if (!attnRespSnap.exists) {
      throw new Error(`Missing attention response ${params.raterId}_${attnNn}`);
    }

    const existingSummary: SummaryDoc | null =
      summarySnap && summarySnap.exists ? (summarySnap.data() as SummaryDoc) : null;

    const attnResp = attnRespSnap.data()!;
    const passed = attentionPassed(
      {
        stars_A: attnResp.stars_A,
        stars_B: attnResp.stars_B,
        preferred: attnResp.preferred,
      },
      params.brokenSide
    );

    const batch = db.batch();
    batch.update(
      raterRef(params.raterId),
      {
        status: "complete",
        finished_at: nowTs,
        thanked_at: nowTs,
        poet_familiarity: params.poetFamiliarity,
        decision_reason: params.decisionReason,
        comment: params.comment,
        attention_passed: passed,
        finish_submit_id: params.submitId ?? null,
      },
      { lastUpdateTime: raterSnap.updateTime! }
    );

    const answersPatch: Partial<Record<keyof SummaryAnswersDist, Record<string, unknown>>> = {};
    const addAnswerInc = (field: keyof SummaryAnswersDist, value: string | null | undefined) => {
      if (!value) return;
      answersPatch[field] = { [value]: FieldValue.increment(1) };
    };
    addAnswerInc("university", rater.university);
    addAnswerInc("department", rater.department);
    addAnswerInc("age_band", rater.age_band);
    addAnswerInc("education_level", rater.education_level);
    if (rater.lit_background !== null) {
      addAnswerInc("lit_background", rater.lit_background ? "yes" : "no");
    }
    addAnswerInc("bangla_reading", rater.bangla_reading);
    addAnswerInc("poetry_writing", rater.poetry_writing);
    addAnswerInc("ai_use", rater.ai_use);
    addAnswerInc("first_language", rater.first_language);
    addAnswerInc("gender", rater.gender);
    addAnswerInc("participated_before", rater.participated_before);

    const poetFamPatch: Record<string, Record<string, unknown>> = {};
    for (const [poet, score] of Object.entries(params.poetFamiliarity)) {
      poetFamPatch[poet] = { [String(score)]: FieldValue.increment(1) };
    }

    const summaryPatch: Record<string, unknown> = {
      in_progress: FieldValue.increment(-1),
      complete: FieldValue.increment(1),
      responses_complete: FieldValue.increment(rater.agg.n),
      updated_at: nowTs,
      ...buildAggMergeIncrements(rater.agg),
    };
    if (Object.keys(answersPatch).length > 0) {
      summaryPatch.answers = answersPatch;
    }
    if (rater.poetry_reading !== null) {
      summaryPatch.poetry_reading = {
        [String(rater.poetry_reading)]: FieldValue.increment(1),
      };
    }
    if (Object.keys(poetFamPatch).length > 0) {
      summaryPatch.poet_familiarity = poetFamPatch;
    }
    const freeTextCountsPatch: Record<string, unknown> = {};
    if (trimmedReason.length > 0) {
      freeTextCountsPatch.decision_reason = FieldValue.increment(1);
      summaryPatch.recent_decision_reasons = [
        trimmedReason,
        ...(existingSummary?.recent_decision_reasons ?? []),
      ].slice(0, 5);
    }
    if (trimmedComment.length > 0) {
      freeTextCountsPatch.comment = FieldValue.increment(1);
      summaryPatch.recent_comments = [
        trimmedComment,
        ...(existingSummary?.recent_comments ?? []),
      ].slice(0, 5);
    }
    if (Object.keys(freeTextCountsPatch).length > 0) {
      summaryPatch.free_text_counts = freeTextCountsPatch;
    }
    if (!passed) {
      summaryPatch.attention_failed = FieldValue.increment(1);
    }
    if (rater.flags.includes("participated_before")) {
      summaryPatch.flagged_participated_before = FieldValue.increment(1);
    }

    if (summarySnap && summarySnap.exists) {
      // The recent lists were computed from this exact summary: commit only if unchanged.
      const [firstPath, firstValue, ...rest] = toFieldPathArgs(summaryPatch);
      batch.update(summaryRef(), firstPath as FieldPath, firstValue, ...rest, {
        lastUpdateTime: summarySnap.updateTime!,
      });
    } else {
      batch.set(summaryRef(), summaryPatch as Partial<SummaryDoc>, { merge: true });
    }

    return {
      batch,
      result: { status: "complete" as const, attentionPassed: passed, wrote: true },
    };
  });

  if (outcome.wrote) recordWrite(2);
  return { status: outcome.status, attentionPassed: outcome.attentionPassed };
}

export async function seedInitialDocs(params: {
  configFile: StudyConfigFile;
  dataVersion: string;
  pairs: readonly Pair[];
  models: readonly { model_id: string }[];
  poetNames: readonly string[];
  force?: boolean;
}): Promise<{ configWritten: boolean; coverageWritten: boolean; summaryWritten: boolean }> {
  const nowTs = timestampFromMillis(Date.now());
  const force = Boolean(params.force);

  const [configSnap, coverageSnap, summarySnap] = await Promise.all([
    studyConfigRef().get(),
    coverageRef().get(),
    summaryRef().get(),
  ]);
  recordRead(3);

  let configWritten = false;
  let coverageWritten = false;
  let summaryWritten = false;

  if (force || !configSnap.exists) {
    const configDoc: StudyConfigDoc = {
      ...params.configFile,
      data_version: params.dataVersion,
      updated_at: nowTs,
    };
    await studyConfigRef().set(configDoc);
    recordWrite(1);
    configWritten = true;
  }

  if (force || !coverageSnap.exists) {
    const pairsMap: Record<string, { page1: number; total: number }> = {};
    for (const pair of params.pairs) {
      pairsMap[pair.pair_id] = { page1: 0, total: 0 };
    }
    await coverageRef().set({ pairs: pairsMap, updated_at: nowTs });
    recordWrite(1);
    coverageWritten = true;
  }

  if (force || !summarySnap.exists) {
    const emptySummary = createEmptySummaryData(params.models, params.poetNames);
    const summaryDoc: SummaryDoc = {
      ...emptySummary,
      updated_at: nowTs,
    };
    await summaryRef().set(summaryDoc);
    recordWrite(1);
    summaryWritten = true;
  }

  if (force && process.env.FIRESTORE_EMULATOR_HOST) {
    const db = getDb();
    while (true) {
      const snap = await idLocksCollection().limit(500).get();
      recordRead(Math.max(1, snap.size));
      if (snap.empty) break;
      const batch = db.batch();
      for (const doc of snap.docs) {
        batch.delete(doc.ref);
      }
      await batch.commit();
      recordWrite(snap.size);
    }
  }

  return { configWritten, coverageWritten, summaryWritten };
}
