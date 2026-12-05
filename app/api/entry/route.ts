import type { NextRequest } from "next/server";
import { getConsent } from "@/lib/data";
import { getStudyConfig, releaseSingleRater } from "@/lib/db";
import { readRater } from "@/lib/auth/rater";
import { handleRouteError, serializeEntryResponse } from "@/lib/api/rater-response";
import { isRaterExpired } from "@/lib/study/release";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    const config = await getStudyConfig();
    if (!config.study_open) {
      return serializeEntryResponse({ state: "closed" });
    }

    const rater = await readRater(request);
    if (!rater) {
      return serializeEntryResponse({ state: "new", consent: getConsent() });
    }

    if (rater.status === "complete") {
      return serializeEntryResponse({ state: "complete" });
    }
    if (rater.status === "partial") {
      return serializeEntryResponse({ state: "expired" });
    }

    const nowMs = Date.now();
    if (
      isRaterExpired(
        { status: rater.status, session_started_at: rater.session_started_at.toMillis() },
        nowMs,
        config.reservation_hours
      )
    ) {
      await releaseSingleRater(rater.rater_id, nowMs, config.reservation_hours);
      return serializeEntryResponse({ state: "expired" });
    }

    if (!rater.eligibility_at) {
      return serializeEntryResponse({
        state: "in_progress",
        step: "eligibility",
        current_position: rater.current_position,
      });
    }

    if (rater.assignments.length === 0) {
      return serializeEntryResponse({
        state: "in_progress",
        step: "about-you",
        current_position: rater.current_position,
      });
    }

    if (rater.current_position <= 13) {
      return serializeEntryResponse({
        state: "in_progress",
        step: "pair",
        current_position: rater.current_position,
      });
    }

    return serializeEntryResponse({
      state: "in_progress",
      step: "final",
      current_position: rater.current_position,
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
