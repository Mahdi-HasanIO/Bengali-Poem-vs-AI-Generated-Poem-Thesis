import type { LlmType, Side } from "./assign";
import {
  createEmptyFamiliarWith,
  createEmptyScale5,
  type FamiliarWithDist,
  type LlmTypeAgg,
  type Scale5Dist,
  type ScaleKey,
} from "./release";

export interface SummaryAnswersDist {
  university: Record<string, number>;
  department: Record<string, number>;
  age_band: Record<string, number>;
  education_level: Record<string, number>;
  lit_background: Record<string, number>;
  bangla_reading: Record<string, number>;
  poetry_writing: Record<string, number>;
  ai_use: Record<string, number>;
  first_language: Record<string, number>;
  gender: Record<string, number>;
  participated_before: Record<string, number>;
}

export interface PureSummaryData {
  in_progress: number;
  complete: number;
  partial: number;
  attention_failed: number;
  flagged_participated_before: number;
  blocked_duplicate_id: number;
  responses_complete: number;
  responses_partial: number;
  by_llm_type: Record<LlmType, LlmTypeAgg>;
  by_llm: Record<string, number>;
  by_poet: Record<string, number>;
  answers: SummaryAnswersDist;
  poetry_reading: Scale5Dist;
  poet_familiarity: Record<string, Scale5Dist>;
  stars_ai_dist: Scale5Dist;
  stars_real_dist: Scale5Dist;
  confidence_dist: Scale5Dist;
  preferred_ai: number;
  familiar_with: FamiliarWithDist;
  free_text_counts: {
    decision_reason: number;
    comment: number;
  };
  recent_decision_reasons: string[];
  recent_comments: string[];
}

export interface RebuildRaterInput {
  rater_id: string;
  status: "in_progress" | "complete" | "partial";
  flags: readonly string[];
  attention_passed: boolean | null;
  university: string | null;
  department: string | null;
  age_band: string | null;
  education_level: string | null;
  lit_background: boolean | null;
  bangla_reading: string | null;
  poetry_reading: number | null;
  poetry_writing: string | null;
  ai_use: string | null;
  first_language: string | null;
  gender: string | null;
  participated_before: string | null;
  poet_familiarity: Record<string, number> | null;
  decision_reason: string | null;
  comment: string | null;
  finished_at_ms: number | null;
}

export interface RebuildResponseInput {
  rater_id: string;
  llm: string | null;
  llm_type: LlmType | null;
  poet: string | null;
  ai_position: Side | null;
  is_attention_check: boolean;
  stars_A: number;
  stars_B: number;
  preferred: Side;
  human_guess: Side;
  confidence: number;
  familiar_with: "none" | "A" | "B" | "both";
}

export function createEmptyAnswersDist(): SummaryAnswersDist {
  return {
    university: {},
    department: {},
    age_band: {},
    education_level: {},
    lit_background: {},
    bangla_reading: {},
    poetry_writing: {},
    ai_use: {},
    first_language: {},
    gender: {},
    participated_before: {},
  };
}

export function createEmptySummaryData(
  models: readonly { model_id: string }[],
  poetNames: readonly string[]
): PureSummaryData {
  const byLlm: Record<string, number> = {};
  for (const m of models) {
    byLlm[m.model_id] = 0;
  }
  const byPoet: Record<string, number> = {};
  const poetFamiliarity: Record<string, Scale5Dist> = {};
  for (const poet of poetNames) {
    byPoet[poet] = 0;
    poetFamiliarity[poet] = createEmptyScale5();
  }

  return {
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
    answers: createEmptyAnswersDist(),
    poetry_reading: createEmptyScale5(),
    poet_familiarity: poetFamiliarity,
    stars_ai_dist: createEmptyScale5(),
    stars_real_dist: createEmptyScale5(),
    confidence_dist: createEmptyScale5(),
    preferred_ai: 0,
    familiar_with: createEmptyFamiliarWith(),
    free_text_counts: {
      decision_reason: 0,
      comment: 0,
    },
    recent_decision_reasons: [],
    recent_comments: [],
  };
}

function incRecord(map: Record<string, number>, key: string | null | undefined) {
  if (!key) return;
  map[key] = (map[key] ?? 0) + 1;
}

function incScale(map: Scale5Dist, value: number | null | undefined) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 5) {
    return;
  }
  const key = String(value) as ScaleKey;
  map[key] += 1;
}

/**
 * Recomputes the full `counters/summary` payload from raw rater and response documents.
 * Matches incremental counter rules:
 * - Background/final distributions and free-text counts come from `complete` raters only.
 * - Pair-level counts come from non-attention responses of `complete` and `partial` raters.
 */
export function computeSummaryFromDocs(params: {
  raters: readonly RebuildRaterInput[];
  responses: readonly RebuildResponseInput[];
  models: readonly { model_id: string }[];
  poetNames: readonly string[];
}): PureSummaryData {
  const out = createEmptySummaryData(params.models, params.poetNames);
  const statusByRater = new Map<string, RebuildRaterInput["status"]>();

  const reasonsWithTime: Array<{ text: string; finishedAt: number; raterId: string }> = [];
  const commentsWithTime: Array<{ text: string; finishedAt: number; raterId: string }> = [];

  for (const r of params.raters) {
    statusByRater.set(r.rater_id, r.status);

    if (r.flags.includes("blocked_duplicate_id")) {
      out.blocked_duplicate_id += 1;
    }

    if (r.status === "in_progress") {
      out.in_progress += 1;
      continue;
    }

    if (r.status === "partial") {
      out.partial += 1;
      if (r.flags.includes("participated_before")) {
        out.flagged_participated_before += 1;
      }
      continue;
    }

    // complete rater
    out.complete += 1;
    if (r.attention_passed === false) {
      out.attention_failed += 1;
    }
    if (r.flags.includes("participated_before")) {
      out.flagged_participated_before += 1;
    }

    incRecord(out.answers.university, r.university);
    incRecord(out.answers.department, r.department);
    incRecord(out.answers.age_band, r.age_band);
    incRecord(out.answers.education_level, r.education_level);
    if (r.lit_background !== null) {
      incRecord(out.answers.lit_background, r.lit_background ? "yes" : "no");
    }
    incRecord(out.answers.bangla_reading, r.bangla_reading);
    incScale(out.poetry_reading, r.poetry_reading);
    incRecord(out.answers.poetry_writing, r.poetry_writing);
    incRecord(out.answers.ai_use, r.ai_use);
    incRecord(out.answers.first_language, r.first_language);
    incRecord(out.answers.gender, r.gender);
    incRecord(out.answers.participated_before, r.participated_before);

    if (r.poet_familiarity) {
      for (const [poet, score] of Object.entries(r.poet_familiarity)) {
        if (!out.poet_familiarity[poet]) {
          out.poet_familiarity[poet] = createEmptyScale5();
        }
        incScale(out.poet_familiarity[poet]!, score);
      }
    }

    const reason = (r.decision_reason ?? "").trim();
    if (reason.length > 0) {
      out.free_text_counts.decision_reason += 1;
      reasonsWithTime.push({
        text: reason,
        finishedAt: r.finished_at_ms ?? 0,
        raterId: r.rater_id,
      });
    }

    const comment = (r.comment ?? "").trim();
    if (comment.length > 0) {
      out.free_text_counts.comment += 1;
      commentsWithTime.push({
        text: comment,
        finishedAt: r.finished_at_ms ?? 0,
        raterId: r.rater_id,
      });
    }
  }

  reasonsWithTime.sort(
    (a, b) => b.finishedAt - a.finishedAt || a.raterId.localeCompare(b.raterId)
  );
  commentsWithTime.sort(
    (a, b) => b.finishedAt - a.finishedAt || a.raterId.localeCompare(b.raterId)
  );
  out.recent_decision_reasons = reasonsWithTime.slice(0, 5).map((x) => x.text);
  out.recent_comments = commentsWithTime.slice(0, 5).map((x) => x.text);

  for (const resp of params.responses) {
    if (resp.is_attention_check) continue;
    const status = statusByRater.get(resp.rater_id);
    if (status !== "complete" && status !== "partial") continue;
    if (!resp.llm_type || !resp.ai_position) continue;

    if (status === "complete") {
      out.responses_complete += 1;
    } else {
      out.responses_partial += 1;
    }

    const starsAi = resp.ai_position === "A" ? resp.stars_A : resp.stars_B;
    const starsReal = resp.ai_position === "A" ? resp.stars_B : resp.stars_A;
    const realSide: Side = resp.ai_position === "A" ? "B" : "A";
    const isCorrect = resp.human_guess === realSide ? 1 : 0;

    const bucket = out.by_llm_type[resp.llm_type];
    bucket.n += 1;
    bucket.stars_ai_sum += starsAi;
    bucket.stars_real_sum += starsReal;
    bucket.correct += isCorrect;

    if (resp.llm) {
      out.by_llm[resp.llm] = (out.by_llm[resp.llm] ?? 0) + 1;
    }
    if (resp.poet) {
      out.by_poet[resp.poet] = (out.by_poet[resp.poet] ?? 0) + 1;
    }

    incScale(out.stars_ai_dist, starsAi);
    incScale(out.stars_real_dist, starsReal);
    incScale(out.confidence_dist, resp.confidence);
    if (resp.preferred === resp.ai_position) {
      out.preferred_ai += 1;
    }
    out.familiar_with[resp.familiar_with] += 1;
  }

  return out;
}
