import type { CounterDelta, LlmType, StudyAssignmentItem } from "./assign";

export type ScaleKey = "1" | "2" | "3" | "4" | "5";
export type Scale5Dist = Record<ScaleKey, number>;
export type FamiliarWithKey = "none" | "A" | "B" | "both";
export type FamiliarWithDist = Record<FamiliarWithKey, number>;

export const SCALE_KEYS: readonly ScaleKey[] = ["1", "2", "3", "4", "5"];
export const FAMILIAR_WITH_KEYS: readonly FamiliarWithKey[] = ["none", "A", "B", "both"];

export function createEmptyScale5(): Scale5Dist {
  return { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 };
}

export function createEmptyFamiliarWith(): FamiliarWithDist {
  return { none: 0, A: 0, B: 0, both: 0 };
}

export function normalizeScale5(raw?: Partial<Record<string, number>> | null): Scale5Dist {
  return {
    "1": raw?.["1"] ?? 0,
    "2": raw?.["2"] ?? 0,
    "3": raw?.["3"] ?? 0,
    "4": raw?.["4"] ?? 0,
    "5": raw?.["5"] ?? 0,
  };
}

export function normalizeFamiliarWith(
  raw?: Partial<Record<string, number>> | null
): FamiliarWithDist {
  return {
    none: raw?.none ?? 0,
    A: raw?.A ?? 0,
    B: raw?.B ?? 0,
    both: raw?.both ?? 0,
  };
}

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
  stars_ai_dist?: Scale5Dist;
  stars_real_dist?: Scale5Dist;
  confidence_dist?: Scale5Dist;
  preferred_ai?: number;
  familiar_with?: FamiliarWithDist;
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
  stars_ai_dist: Scale5Dist;
  stars_real_dist: Scale5Dist;
  confidence_dist: Scale5Dist;
  preferred_ai: number;
  familiar_with: FamiliarWithDist;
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
    stars_ai_dist: createEmptyScale5(),
    stars_real_dist: createEmptyScale5(),
    confidence_dist: createEmptyScale5(),
    preferred_ai: 0,
    familiar_with: createEmptyFamiliarWith(),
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
    stars_ai_dist: normalizeScale5(rater.agg.stars_ai_dist),
    stars_real_dist: normalizeScale5(rater.agg.stars_real_dist),
    confidence_dist: normalizeScale5(rater.agg.confidence_dist),
    preferred_ai: rater.agg.preferred_ai ?? 0,
    familiar_with: normalizeFamiliarWith(rater.agg.familiar_with),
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
