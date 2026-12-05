import { describe, expect, it } from "vitest";
import { attentionPassed } from "@/lib/study/scoring";

describe("provisional attention scoring", () => {
  it("passes when broken side is B, stars_B <= 2, and preferred is A", () => {
    expect(attentionPassed({ stars_A: 4, stars_B: 1, preferred: "A" }, "B")).toBe(true);
    expect(attentionPassed({ stars_A: 2, stars_B: 2, preferred: "A" }, "B")).toBe(true);
  });

  it("fails when broken side is B and stars_B > 2 or preferred is B", () => {
    expect(attentionPassed({ stars_A: 5, stars_B: 3, preferred: "A" }, "B")).toBe(false);
    expect(attentionPassed({ stars_A: 4, stars_B: 1, preferred: "B" }, "B")).toBe(false);
  });

  it("mirrors symmetrically when broken side is A", () => {
    expect(attentionPassed({ stars_A: 2, stars_B: 5, preferred: "B" }, "A")).toBe(true);
    expect(attentionPassed({ stars_A: 3, stars_B: 5, preferred: "B" }, "A")).toBe(false);
    expect(attentionPassed({ stars_A: 1, stars_B: 5, preferred: "A" }, "A")).toBe(false);
  });
});
