import type { NextRequest } from "next/server";
import { z } from "zod";
import {
  createRaterWithConsent,
  getStudyConfig,
  releaseSingleRater,
  StudyError,
} from "@/lib/db";
import { parseUserAgent, readRater, setRaterCookie } from "@/lib/auth/rater";
import { getIdHashKey } from "@/lib/auth/idhash";
import { apiError, handleRouteError, serializeConsentResponse } from "@/lib/api/rater-response";
import { cryptoRng, generateRaterId, generateSessionToken } from "@/lib/study/rng";
import { hashSessionToken } from "@/lib/auth/rater";
import { isRaterExpired } from "@/lib/study/release";

export const runtime = "nodejs";

const ConsentBodySchema = z.object({
  ticks: z.tuple([z.literal(true), z.literal(true), z.literal(true), z.literal(true)]),
});

export async function POST(request: NextRequest) {
  try {
    getIdHashKey();

    const config = await getStudyConfig();
    if (!config.study_open) {
      return apiError(423, "STUDY_CLOSED", "This study is closed.");
    }

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return apiError(400, "INVALID_INPUT", "Invalid JSON body.");
    }
    ConsentBodySchema.parse(rawBody);

    const existing = await readRater(request);
    if (existing) {
      if (existing.status === "complete") {
        throw new StudyError(409, "ALREADY_COMPLETE", "You have already completed this study.");
      }
      const nowMs = Date.now();
      if (
        existing.status === "partial" ||
        isRaterExpired(
          {
            status: existing.status,
            session_started_at: existing.session_started_at.toMillis(),
          },
          nowMs,
          config.reservation_hours
        )
      ) {
        if (existing.status === "in_progress") {
          await releaseSingleRater(existing.rater_id, nowMs, config.reservation_hours);
        }
        throw new StudyError(410, "SESSION_EXPIRED", "Your previous session has expired.");
      }
      return serializeConsentResponse({
        rater_id: existing.rater_id,
        status: "in_progress",
        current_position: existing.current_position,
      });
    }

    const raterId = generateRaterId(cryptoRng());
    const token = generateSessionToken();
    const tokenHash = hashSessionToken(token);
    const { device_type, browser_family } = parseUserAgent(
      request.headers.get("user-agent")
    );

    const rater = await createRaterWithConsent({
      raterId,
      tokenHash,
      consentVersion: config.consent_version,
      dataVersion: config.data_version,
      deviceType: device_type,
      browserFamily: browser_family,
      nowMs: Date.now(),
    });

    const response = serializeConsentResponse({
      rater_id: rater.rater_id,
      status: "in_progress",
      current_position: rater.current_position,
    });
    setRaterCookie(response, raterId, token);
    return response;
  } catch (err) {
    return handleRouteError(err);
  }
}
