import { describe, expect, it } from "vitest";
import type { StudyAssignmentItem } from "@/lib/study/assign";
import { createEmptyAgg, isRaterExpired, planRelease } from "@/lib/study/release";

describe("session release logic", () => {
  const reservationHours = 2;
  const startedAt = 1_700_000_000_000;

  it("treats exact boundary (2h) as not expired and +1ms as expired", () => {
    const rater = { status: "in_progress" as const, session_started_at: startedAt, id_hash: null };
    expect(isRaterExpired(rater, startedAt + 2 * 3600 * 1000, reservationHours)).toBe(false);
    expect(isRaterExpired(rater, startedAt + 2 * 3600 * 1000 + 1, reservationHours)).toBe(true);
    expect(
      isRaterExpired(
        { status: "complete", session_started_at: startedAt },
        startedAt + 5 * 3600 * 1000,
        reservationHours
      )
    ).toBe(false);
  });

  it("releases only unanswered study assignments and computes exact deltas", () => {
    const assignments: StudyAssignmentItem[] = [
      {
        display_order: 0,
        type: "practice",
        pair_id: null,
        item_id: "PRACTICE_1",
        page_type: null,
        ai_position: null,
        reserved_at: null,
        released_at: null,
        answered: true,
        shown_at: startedAt + 1000,
      },
      {
        display_order: 1,
        type: "study",
        pair_id: "P01_LLM_01",
        item_id: null,
        page_type: 1,
        ai_position: "A",
        reserved_at: startedAt + 5000,
        released_at: null,
        answered: true,
        shown_at: startedAt + 6000,
      },
      {
        display_order: 2,
        type: "study",
        pair_id: "P02_LLM_04",
        item_id: null,
        page_type: 1,
        ai_position: "B",
        reserved_at: startedAt + 5000,
        released_at: null,
        answered: false,
        shown_at: null,
      },
      {
        display_order: 3,
        type: "study",
        pair_id: "P03_LLM_08",
        item_id: null,
        page_type: 2,
        ai_position: "A",
        reserved_at: startedAt + 5000,
        released_at: null,
        answered: false,
        shown_at: null,
      },
      {
        display_order: 4,
        type: "attention",
        pair_id: null,
        item_id: "ATTN_1",
        page_type: null,
        ai_position: null,
        reserved_at: null,
        released_at: null,
        answered: false,
        shown_at: null,
      },
    ];

    const agg = createEmptyAgg();
    agg.n = 1;
    agg.by_llm_type.Multilingual = { n: 1, stars_ai_sum: 3, stars_real_sum: 4, correct: 1 };
    agg.by_llm["LLM_01"] = 1;
    agg.by_poet["Jibanananda Das"] = 1;

    const nowMs = startedAt + 3 * 3600 * 1000;
    const plan = planRelease(
      {
        status: "in_progress",
        session_started_at: startedAt,
        id_hash: "a".repeat(64),
        assignments,
        agg,
        flags: ["participated_before"],
      },
      nowMs,
      { reservation_hours: reservationHours }
    );

    expect(plan.shouldRelease).toBe(true);
    if (!plan.shouldRelease) return;

    expect(plan.newStatus).toBe("partial");
    expect(plan.id_hash).toBe("a".repeat(64));
    expect(plan.assignments[1]!.released_at).toBeNull();
    expect(plan.assignments[2]!.released_at).toBe(nowMs);
    expect(plan.assignments[3]!.released_at).toBe(nowMs);
    expect(plan.assignments[4]!.released_at).toBeNull();

    expect(plan.counterDeltas).toEqual([
      { pair_id: "P02_LLM_04", page1: -1, total: -1 },
      { pair_id: "P03_LLM_08", page1: 0, total: -1 },
    ]);

    expect(plan.summaryDeltas.in_progress).toBe(-1);
    expect(plan.summaryDeltas.partial).toBe(1);
    expect(plan.summaryDeltas.responses_partial).toBe(1);
    expect(plan.summaryDeltas.flagged_participated_before).toBe(1);
    expect(plan.summaryDeltas.by_llm["LLM_01"]).toBe(1);
  });
});
