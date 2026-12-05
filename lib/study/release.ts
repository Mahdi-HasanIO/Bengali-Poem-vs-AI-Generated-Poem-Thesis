import type { CounterDelta, LlmType, StudyAssignmentItem } from "./assign";

export interface LlmTypeAgg {
  n: number;
  stars_ai_sum: number;
  stars_real_sum: number;
  correct: number;
}

export interface RaterAggData {
  n: number;
  by_llm_type: Record<LlmType, LlmTypeAgg>;
  by_llm: Record<string, number>;
  by_poet: Record<string, number>;
}

export interface ReleasableRater {
  status: "in_progress" | "complete" | "partial";
  session_started_at: number | null;
  id_hash: string | null;
  assignments: readonly StudyAssignmentItem[];
  agg: RaterAggData;
  flags: readonly string[];
}

export interface ReleaseConfig {
  reservation_hours: number;
}

export interface SummaryDeltas {
  in_progress: number;
  partial: number;
  responses_partial: number;
  flagged_participated_before: number;
  by_llm_type: Record<LlmType, LlmTypeAgg>;
  by_llm: Record<string, number>;
  by_poet: Record<string, number>;
}

export type ReleasePlan =
  | { shouldRelease: false }
  | {
      shouldRelease: true;
      newStatus: "partial";
      id_hash: string | null;
      assignments: StudyAssignmentItem[];
      counterDeltas: CounterDelta[];
      summaryDeltas: SummaryDeltas;
    };

export function createEmptyAgg(): RaterAggData {
  return {
    n: 0,
    by_llm_type: {
      "Bangla-specific": { n: 0, stars_ai_sum: 0, stars_real_sum: 0, correct: 0 },
      Multilingual: { n: 0, stars_ai_sum: 0, stars_real_sum: 0, correct: 0 },
    },
    by_llm: {},
    by_poet: {},
  };
}

/**
 * Returns true when an in_progress session is older than `reservation_hours`.
 */
export function isRaterExpired(
  rater: Pick<ReleasableRater, "status" | "session_started_at">,
  nowMs: number,
  reservationHours: number
): boolean {
  if (rater.status !== "in_progress" || rater.session_started_at === null) {
    return false;
  }
  return nowMs - rater.session_started_at > reservationHours * 3600 * 1000;
}

/**
 * Computes all state changes for releasing an expired rater session per SPEC section 6.
 */
export function planRelease(
  rater: ReleasableRater,
  nowMs: number,
  config: ReleaseConfig
): ReleasePlan {
  if (!isRaterExpired(rater, nowMs, config.reservation_hours)) {
    return { shouldRelease: false };
  }

  const counterDeltas: CounterDelta[] = [];
  const updatedAssignments: StudyAssignmentItem[] = rater.assignments.map((item) => {
    if (item.type === "study" && !item.answered && item.released_at === null && item.pair_id) {
      counterDeltas.push({
        pair_id: item.pair_id,
        page1: item.page_type === 1 ? -1 : 0,
        total: -1,
      });
      return {
        ...item,
        released_at: nowMs,
      };
    }
    return { ...item };
  });

  const summaryDeltas: SummaryDeltas = {
    in_progress: -1,
    partial: 1,
    responses_partial: rater.agg.n,
    flagged_participated_before: rater.flags.includes("participated_before") ? 1 : 0,
    by_llm_type: rater.agg.by_llm_type,
    by_llm: rater.agg.by_llm,
    by_poet: rater.agg.by_poet,
  };

  return {
    shouldRelease: true,
    newStatus: "partial",
    id_hash: rater.id_hash,
    assignments: updatedAssignments,
    counterDeltas,
    summaryDeltas,
  };
}
