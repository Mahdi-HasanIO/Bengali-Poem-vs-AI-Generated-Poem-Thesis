/**
 * shown_at for a response without a write at display time.
 * - stampedMs: a shown_at stamped by an older app version (kept as is).
 * - otherwise submitted - msSinceShown, clamped to [lowerBound, submitted];
 *   lowerBound is the previous submit time (or assignment time for pair 0).
 * - without msSinceShown (old client) the lower bound is used.
 */
export function deriveShownAtMs(input: {
  stampedMs: number | null;
  lowerBoundMs: number;
  submittedMs: number;
  msSinceShown: number | undefined;
}): number {
  if (input.stampedMs !== null) return input.stampedMs;
  const lower = Math.min(input.lowerBoundMs, input.submittedMs);
  if (input.msSinceShown === undefined || !Number.isFinite(input.msSinceShown)) {
    return lower;
  }
  const claimed = input.submittedMs - Math.max(0, input.msSinceShown);
  return Math.min(input.submittedMs, Math.max(lower, claimed));
}
