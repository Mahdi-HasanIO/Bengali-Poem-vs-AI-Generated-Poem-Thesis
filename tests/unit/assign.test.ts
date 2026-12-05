import { describe, expect, it } from "vitest";
import { getDefaultConfig, getPairs, getPairsByIdMap } from "@/lib/data";
import { AssignmentFailedError, buildAssignment, type CoverageMap } from "@/lib/study/assign";
import { checkGlobalInvariants, checkInvariants } from "@/lib/study/invariants";
import { createSeededRng } from "@/lib/study/rng";

describe("assignment engine", () => {
  it("satisfies all invariants across 1,000 seeded runs", () => {
    const pairs = getPairs();
    const pairsById = getPairsByIdMap();
    const config = getDefaultConfig();

    for (let seed = 1; seed <= 1000; seed++) {
      const rng = createSeededRng(seed);
      const coverage: CoverageMap = {};
      const { items } = buildAssignment({
        pairs,
        coverage,
        config,
        rng,
        now: 1700000000000 + seed,
      });

      const inv = checkInvariants(items, pairsById, config);
      expect(inv.errors, `seed=${seed}`).toEqual([]);
      expect(inv.ok).toBe(true);
    }
  });

  it("maintains global cap and coverage invariants across 150 simulated raters", () => {
    const pairs = getPairs();
    const pairsById = getPairsByIdMap();
    const config = getDefaultConfig();
    const rng = createSeededRng(42);
    const coverage: CoverageMap = {};
    const raters: Array<{ assignments: ReturnType<typeof buildAssignment>["items"] }> = [];

    for (let i = 0; i < 150; i++) {
      const { items, counterDeltas } = buildAssignment({
        pairs,
        coverage,
        config,
        rng,
        now: 1700000000000 + i,
      });
      const inv = checkInvariants(items, pairsById, config);
      expect(inv.ok, inv.errors.join("; ")).toBe(true);

      for (const delta of counterDeltas) {
        const cur = coverage[delta.pair_id] ?? { page1: 0, total: 0 };
        coverage[delta.pair_id] = {
          page1: cur.page1 + delta.page1,
          total: cur.total + delta.total,
        };
      }
      raters.push({ assignments: items });
    }

    const globalInv = checkGlobalInvariants(raters, coverage, config);
    expect(globalInv.errors).toEqual([]);
    expect(globalInv.ok).toBe(true);
  });

  it("works when 30 pairs are missing from the dataset", () => {
    const allPairs = getPairs();
    const subset = allPairs.slice(30); // Remove 30 pairs -> 370 pairs remaining
    const pairsById = new Map(subset.map((p) => [p.pair_id, p]));
    const config = getDefaultConfig();

    for (let seed = 1; seed <= 100; seed++) {
      const rng = createSeededRng(seed * 7);
      const { items } = buildAssignment({
        pairs: subset,
        coverage: {},
        config,
        rng,
        now: 1700000000000,
      });
      const inv = checkInvariants(items, pairsById, config);
      expect(inv.errors, `missing-30 seed=${seed}`).toEqual([]);
    }
  });

  it("throws ASSIGNMENT_FAILED without relaxing rules when eligible pairs are insufficient", () => {
    const pairs = getPairs().slice(0, 10); // Too few poems (only 1 poem, 10 LLMs)
    const config = getDefaultConfig();
    const rng = createSeededRng(1);

    expect(() =>
      buildAssignment({
        pairs,
        coverage: {},
        config,
        rng,
      })
    ).toThrow(AssignmentFailedError);
  });
});
