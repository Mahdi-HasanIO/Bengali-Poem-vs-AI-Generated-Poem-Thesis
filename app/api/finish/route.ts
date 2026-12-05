import type { NextRequest } from "next/server";
import { z } from "zod";
import { getConsent, getPoetNames, getSpecialItem } from "@/lib/data";
import { finishRater, getStudyConfig, releaseSingleRater, StudyError } from "@/lib/db";
import { readRaterCredentials, verifySessionToken } from "@/lib/auth/rater";
import {
  apiError,
  handleRouteError,
  serializeFinishResponse,
} from "@/lib/api/rater-response";

export const runtime = "nodejs";

const FinishBodySchema = z.object({
  submit_id: z.string().regex(/^[A-Za-z0-9-]{8,64}$/).optional(),
  poet_familiarity: z.record(z.string(), z.number().int().min(1).max(5)),
  decision_reason: z.string().trim().max(2000).optional().default(""),
  comment: z.string().trim().max(2000).optional().default(""),
});

export async function POST(request: NextRequest) {
  try {
    const creds = readRaterCredentials(request);
    if (!creds) {
      return apiError(401, "NO_SESSION", "Valid session cookie required.");
    }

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

    const parsed = FinishBodySchema.parse(rawBody);
    const expectedPoets = getPoetNames();
    const providedKeys = Object.keys(parsed.poet_familiarity);
    const missing = expectedPoets.filter((p) => !(p in parsed.poet_familiarity));
    const extra = providedKeys.filter((k) => !expectedPoets.includes(k));
    if (missing.length > 0 || extra.length > 0) {
      return apiError(
        400,
        "INVALID_INPUT",
        `poet_familiarity must contain exactly the ${expectedPoets.length} study poets.`
      );
    }

    const attnItem = getSpecialItem("ATTN_1");
    if (!attnItem || (attnItem.broken_side !== "A" && attnItem.broken_side !== "B")) {
      throw new Error("ATTN_1 missing or invalid broken_side in special_items.json");
    }

    const nowMs = Date.now();
    try {
      await finishRater({
        raterId: creds.raterId,
        verifyToken: (hash) => verifySessionToken(creds.token, hash),
        poetFamiliarity: parsed.poet_familiarity,
        decisionReason: parsed.decision_reason,
        comment: parsed.comment,
        nowMs,
        reservationHours: config.reservation_hours,
        brokenSide: attnItem.broken_side,
        submitId: parsed.submit_id,
      });
    } catch (err) {
      if (err instanceof StudyError && err.code === "SESSION_EXPIRED") {
        await releaseSingleRater(creds.raterId, nowMs, config.reservation_hours);
      }
      throw err;
    }

    return serializeFinishResponse({
      status: "complete",
      thank_you: getConsent().thank_you,
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
