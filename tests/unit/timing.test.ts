import { describe, expect, it } from "vitest";
import { deriveShownAtMs } from "@/lib/study/timing";

describe("deriveShownAtMs (shown_at without a write at display time)", () => {
  const prevSubmit = 1_700_000_000_000;
  const submitted = prevSubmit + 60_000;

  it("uses submitted - ms_since_shown when it lies after the previous submit", () => {
    expect(
      deriveShownAtMs({ stampedMs: null, lowerBoundMs: prevSubmit, submittedMs: submitted, msSinceShown: 20_000 })
    ).toBe(submitted - 20_000);
  });

  it("never goes before the previous submit (client cannot inflate time on pair)", () => {
    expect(
      deriveShownAtMs({ stampedMs: null, lowerBoundMs: prevSubmit, submittedMs: submitted, msSinceShown: 10 * 60_000 })
    ).toBe(prevSubmit);
  });

  it("never goes after the submit time and treats negative as 0", () => {
    expect(
      deriveShownAtMs({ stampedMs: null, lowerBoundMs: prevSubmit, submittedMs: submitted, msSinceShown: -5 })
    ).toBe(submitted);
  });

  it("falls back to the previous submit for older clients", () => {
    expect(
      deriveShownAtMs({ stampedMs: null, lowerBoundMs: prevSubmit, submittedMs: submitted, msSinceShown: undefined })
    ).toBe(prevSubmit);
  });

  it("keeps a shown_at stamped by the previous app version", () => {
    expect(
      deriveShownAtMs({ stampedMs: prevSubmit + 5, lowerBoundMs: prevSubmit, submittedMs: submitted, msSinceShown: 1 })
    ).toBe(prevSubmit + 5);
  });
});
