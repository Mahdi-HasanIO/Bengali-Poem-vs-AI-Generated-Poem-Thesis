import type { NextRequest } from "next/server";
import { getStudyConfig, releaseSingleRater } from "@/lib/db";
import { readRater } from "@/lib/auth/rater";
import {
  apiError,
  handleRouteError,
  serializeSessionResponse,
} from "@/lib/api/rater-response";
import { isRaterExpired } from "@/lib/study/release";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    const rater = await readRater(request);
    if (!rater) {
      return apiError(401, "NO_SESSION", "Valid session cookie required.");
    }

    const config = await getStudyConfig();
    if (!config.study_open) {
      return apiError(423, "STUDY_CLOSED", "This study is closed.");
    }

    if (rater.status === "complete") {
      return apiError(409, "ALREADY_COMPLETE", "Study already completed.");
    }

    const nowMs = Date.now();
    if (
      rater.status === "partial" ||
      isRaterExpired(
        { status: rater.status, session_started_at: rater.session_started_at.toMillis() },
        nowMs,
        config.reservation_hours
      )
    ) {
      if (rater.status === "in_progress") {
        await releaseSingleRater(rater.rater_id, nowMs, config.reservation_hours);
      }
      return apiError(410, "SESSION_EXPIRED", "Session has expired.");
    }

    return serializeSessionResponse({
      status: "in_progress",
      current_position: rater.current_position,
      items: rater.assignments.map((item) => ({
        display_order: item.display_order,
        type: item.type,
      })),
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
