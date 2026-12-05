import type { Side } from "./assign";

export interface AttentionResponseInput {
  stars_A: number;
  stars_B: number;
  preferred: Side;
}

/**
 * Provisional attention check rule (SPEC section 5):
 * pass if stars on the broken side <= 2 AND preferred is the non-broken side.
 */
export function attentionPassed(
  response: AttentionResponseInput,
  brokenSide: Side
): boolean {
  const brokenStars = brokenSide === "A" ? response.stars_A : response.stars_B;
  const nonBrokenSide: Side = brokenSide === "A" ? "B" : "A";
  return brokenStars <= 2 && response.preferred === nonBrokenSide;
}
