import "server-only";
import { FieldValue, type Timestamp } from "firebase-admin/firestore";
import type { LlmType, PairCandidate, Side, StudyAssignmentItem } from "@/lib/study/assign";
import { buildAssignment } from "@/lib/study/assign";
import type { Rng } from "@/lib/study/rng";
import {
  createEmptyAgg,
  isRaterExpired,
  planRelease,
  type RaterAggData,
} from "@/lib/study/release";
import { attentionPassed } from "@/lib/study/scoring";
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
import { getDb, timestampFromMillis } from "./firestore";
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
  | "ASSIGNMENT_FAILED";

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

  const out: Record<string, unknown> = {};
  if (Object.keys(byLlmType).length > 0) out.by_llm_type = byLlmType;
  if (Object.keys(byLlm).length > 0) out.by_llm = byLlm;
  if (Object.keys(byPoet).length > 0) out.by_poet = byPoet;
  return out;
}

export async function getStudyConfig(): Promise<StudyConfigDoc> {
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
  const db = getDb();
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

  await db.runTransaction(async (tx) => {
    tx.create(raterRef(params.raterId), raterDoc);
    tx.set(
      summaryRef(),
      {
        in_progress: FieldValue.increment(1),
        updated_at: nowTs,
      } as unknown as Partial<SummaryDoc>,
      { merge: true }
    );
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
  const db = getDb();
  const nowTs = timestampFromMillis(params.nowMs);

  const outcome = await db.runTransaction(async (tx) => {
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
  const db = getDb();
  const nowTs = timestampFromMillis(nowMs);

  return db.runTransaction(async (tx) => {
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

  return db.runTransaction(async (tx) => {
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
      return { rater, alreadyAssigned: true };
    }

    const coverageSnap = await tx.get(coverageRef());
    recordRead(1);
    const coverageMap = coverageSnap.exists ? coverageSnap.data()!.pairs : {};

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

    tx.update(raterRef(params.raterId), raterUpdate);
    recordWrite(1);

    const pairsPatch: Record<string, Record<string, unknown>> = {};
    for (const delta of counterDeltas) {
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

    return {
      rater: { ...rater, ...raterUpdate },
      alreadyAssigned: false,
    };
  });
}

export async function stampPairShown(params: {
  raterId: string;
  verifyToken?: (expectedHash: string) => boolean;
  displayOrder: number;
  nowMs: number;
  reservationHours: number;
}): Promise<{ rater: RaterDoc; assignment: RaterAssignmentDoc; shownAt: Timestamp }> {
  const db = getDb();
  const nowTs = timestampFromMillis(params.nowMs);

  return db.runTransaction(async (tx) => {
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

    if (assignment.shown_at !== null) {
      return { rater, assignment, shownAt: assignment.shown_at };
    }

    const updatedAssignments = rater.assignments.map((item, idx) =>
      idx === params.displayOrder ? { ...item, shown_at: nowTs } : item
    );

    tx.update(raterRef(params.raterId), { assignments: updatedAssignments });
    recordWrite(1);

    const updatedAssignment = updatedAssignments[params.displayOrder]!;
    return {
      rater: { ...rater, assignments: updatedAssignments },
      assignment: updatedAssignment,
      shownAt: nowTs,
    };
  });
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
}): Promise<{ nextPosition: number; done: boolean }> {
  const db = getDb();
  const submittedTs = timestampFromMillis(params.nowMs);

  return db.runTransaction(async (tx) => {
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

    const shownTs = assignment.shown_at ?? submittedTs;
    const shownMs = shownTs.toMillis();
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
      agg: nextAgg,
    });
    recordWrite(2);

    return { nextPosition, done: params.displayOrder === 13 };
  });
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
}): Promise<{ status: "complete"; attentionPassed: boolean }> {
  const db = getDb();
  const nowTs = timestampFromMillis(params.nowMs);

  return db.runTransaction(async (tx) => {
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
    const attnRespSnap = await tx.get(responseRef(`${params.raterId}_${attnNn}`));
    recordRead(1);
    if (!attnRespSnap.exists) {
      throw new Error(`Missing attention response ${params.raterId}_${attnNn}`);
    }

    const attnResp = attnRespSnap.data()!;
    const passed = attentionPassed(
      {
        stars_A: attnResp.stars_A,
        stars_B: attnResp.stars_B,
        preferred: attnResp.preferred,
      },
      params.brokenSide
    );

    tx.update(raterRef(params.raterId), {
      status: "complete",
      finished_at: nowTs,
      thanked_at: nowTs,
      poet_familiarity: params.poetFamiliarity,
      decision_reason: params.decisionReason,
      comment: params.comment,
      attention_passed: passed,
    });
    recordWrite(1);

    const summaryPatch: Record<string, unknown> = {
      in_progress: FieldValue.increment(-1),
      complete: FieldValue.increment(1),
      responses_complete: FieldValue.increment(rater.agg.n),
      updated_at: nowTs,
      ...buildAggMergeIncrements(rater.agg),
    };
    if (!passed) {
      summaryPatch.attention_failed = FieldValue.increment(1);
    }
    if (rater.flags.includes("participated_before")) {
      summaryPatch.flagged_participated_before = FieldValue.increment(1);
    }

    tx.set(summaryRef(), summaryPatch as Partial<SummaryDoc>, { merge: true });
    recordWrite(1);

    return { status: "complete", attentionPassed: passed };
  });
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
    const byLlm: Record<string, number> = {};
    for (const m of params.models) {
      byLlm[m.model_id] = 0;
    }
    const byPoet: Record<string, number> = {};
    for (const poet of params.poetNames) {
      byPoet[poet] = 0;
    }
    const summaryDoc: SummaryDoc = {
      in_progress: 0,
      complete: 0,
      partial: 0,
      attention_failed: 0,
      flagged_participated_before: 0,
      blocked_duplicate_id: 0,
      responses_complete: 0,
      responses_partial: 0,
      by_llm_type: {
        "Bangla-specific": { n: 0, stars_ai_sum: 0, stars_real_sum: 0, correct: 0 },
        Multilingual: { n: 0, stars_ai_sum: 0, stars_real_sum: 0, correct: 0 },
      },
      by_llm: byLlm,
      by_poet: byPoet,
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
