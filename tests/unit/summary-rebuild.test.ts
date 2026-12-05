import { describe, expect, it } from "vitest";
import { getModels, getPoetNames } from "@/lib/data";
import {
  computeSummaryFromDocs,
  type RebuildRaterInput,
  type RebuildResponseInput,
} from "@/lib/study/summary";

function makeRater(
  id: string,
  overrides: Partial<RebuildRaterInput> = {}
): RebuildRaterInput {
  return {
    rater_id: id,
    status: "complete",
    flags: [],
    attention_passed: true,
    university: "metropolitan",
    department: "cse",
    age_band: "21-23",
    education_level: "undergraduate",
    lit_background: false,
    bangla_reading: "daily",
    poetry_reading: 4,
    poetry_writing: "sometimes",
    ai_use: "often",
    first_language: "bangla",
    gender: "woman",
    participated_before: "no",
    poet_familiarity: {
      "Jibanananda Das": 5,
      "Michael Madhusudan Dutta": 4,
      "Sukanta Bhattacharya": 3,
      "Satyendranath Dutta": 2,
      "Jatindranath Sengupta": 1,
    },
    decision_reason: `Reason from ${id}`,
    comment: "",
    finished_at_ms: 1_700_000_000_000,
    ...overrides,
  };
}

describe("computeSummaryFromDocs (rebuild-summary core)", () => {
  it("computes complete, partial, in_progress, blocked, scales, free-text, and pair distributions", () => {
    const models = getModels();
    const poetNames = getPoetNames();

    const raters: RebuildRaterInput[] = [
      makeRater("R_01", {
        finished_at_ms: 1000,
        decision_reason: "First reason",
        comment: "First comment",
        attention_passed: false,
        flags: ["participated_before"],
      }),
      makeRater("R_02", {
        finished_at_ms: 3000,
        university: "sust",
        lit_background: true,
        gender: null,
        poetry_reading: 2,
        decision_reason: "Latest reason",
        comment: "Latest comment",
      }),
      makeRater("R_03", {
        status: "partial",
        finished_at_ms: null,
        university: "leading",
        poetry_reading: 1,
        decision_reason: "Should be ignored",
      }),
      makeRater("R_04", {
        status: "in_progress",
        finished_at_ms: null,
        flags: ["blocked_duplicate_id"],
      }),
    ];

    const responses: RebuildResponseInput[] = [
      // Complete rater R_01 study response: ai_position A, stars_A=2 (ai), stars_B=5 (real), preferred B (real), human_guess B (correct), conf 4, familiar none
      {
        rater_id: "R_01",
        llm: "LLM_01",
        llm_type: "Multilingual",
        poet: "Jibanananda Das",
        ai_position: "A",
        is_attention_check: false,
        stars_A: 2,
        stars_B: 5,
        preferred: "B",
        human_guess: "B",
        confidence: 4,
        familiar_with: "none",
      },
      // Complete rater R_01 attention check (ignored for pair counters)
      {
        rater_id: "R_01",
        llm: null,
        llm_type: null,
        poet: null,
        ai_position: null,
        is_attention_check: true,
        stars_A: 5,
        stars_B: 5,
        preferred: "B",
        human_guess: "B",
        confidence: 5,
        familiar_with: "both",
      },
      // Partial rater R_03 study response: ai_position B, stars_A=3 (real), stars_B=4 (ai), preferred B (ai), human_guess B (wrong), conf 2, familiar A
      {
        rater_id: "R_03",
        llm: "LLM_04",
        llm_type: "Bangla-specific",
        poet: "Sukanta Bhattacharya",
        ai_position: "B",
        is_attention_check: false,
        stars_A: 3,
        stars_B: 4,
        preferred: "B",
        human_guess: "B",
        confidence: 2,
        familiar_with: "A",
      },
      // In-progress rater R_04 study response (must be ignored until finish/release)
      {
        rater_id: "R_04",
        llm: "LLM_02",
        llm_type: "Multilingual",
        poet: "Jibanananda Das",
        ai_position: "A",
        is_attention_check: false,
        stars_A: 1,
        stars_B: 1,
        preferred: "A",
        human_guess: "A",
        confidence: 1,
        familiar_with: "both",
      },
    ];

    const summary = computeSummaryFromDocs({
      raters,
      responses,
      models,
      poetNames,
    });

    expect(summary.complete).toBe(2);
    expect(summary.partial).toBe(1);
    expect(summary.in_progress).toBe(1);
    expect(summary.attention_failed).toBe(1);
    expect(summary.flagged_participated_before).toBe(1);
    expect(summary.blocked_duplicate_id).toBe(1);
    expect(summary.responses_complete).toBe(1);
    expect(summary.responses_partial).toBe(1);

    // Background answers count complete raters only (R_01 + R_02, NOT R_03 partial)
    expect(summary.answers.university).toEqual({ metropolitan: 1, sust: 1 });
    expect(summary.answers.lit_background).toEqual({ no: 1, yes: 1 });
    expect(summary.answers.gender).toEqual({ woman: 1 });
    expect(summary.poetry_reading).toEqual({ "1": 0, "2": 1, "3": 0, "4": 1, "5": 0 });
    expect(summary.poet_familiarity["Jibanananda Das"]).toEqual({
      "1": 0,
      "2": 0,
      "3": 0,
      "4": 0,
      "5": 2,
    });

    expect(summary.free_text_counts).toEqual({ decision_reason: 2, comment: 2 });
    expect(summary.recent_decision_reasons).toEqual(["Latest reason", "First reason"]);
    expect(summary.recent_comments).toEqual(["Latest comment", "First comment"]);

    // Pair counters include complete + partial, exclude in_progress and attention
    expect(summary.stars_ai_dist).toEqual({ "1": 0, "2": 1, "3": 0, "4": 1, "5": 0 });
    expect(summary.stars_real_dist).toEqual({ "1": 0, "2": 0, "3": 1, "4": 0, "5": 1 });
    expect(summary.confidence_dist).toEqual({ "1": 0, "2": 1, "3": 0, "4": 1, "5": 0 });
    expect(summary.preferred_ai).toBe(1);
    expect(summary.familiar_with).toEqual({ none: 1, A: 1, B: 0, both: 0 });
    expect(summary.by_llm_type.Multilingual).toEqual({
      n: 1,
      stars_ai_sum: 2,
      stars_real_sum: 5,
      correct: 1,
    });
    expect(summary.by_llm_type["Bangla-specific"]).toEqual({
      n: 1,
      stars_ai_sum: 4,
      stars_real_sum: 3,
      correct: 0,
    });
  });
});
