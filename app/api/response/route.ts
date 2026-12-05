import type { NextRequest } from "next/server";
import { z } from "zod";
import { getPairById } from "@/lib/data";
import {
  getStudyConfig,
  releaseSingleRater,
  StudyError,
  submitPairResponse,
} from "@/lib/db";
import { readRaterCredentials, verifySessionToken } from "@/lib/auth/rater";
import {
  apiError,
  handleRouteError,
  serializeSubmitResponse,
} from "@/lib/api/rater-response";

export const runtime = "nodejs";

const SubmitIdSchema = z.string().regex(/^[A-Za-z0-9-]{8,64}$/);

const ResponseBodySchema = z.object({
  submit_id: SubmitIdSchema.optional(),
  display_order: z.number().int().min(0).max(13),
  answers: z.object({
    stars_A: z.number().int().min(1).max(5),
    stars_B: z.number().int().min(1).max(5),
    preferred: z.enum(["A", "B"]),
    human_guess: z.enum(["A", "B"]),
    confidence: z.number().int().min(1).max(5),
    familiar_with: z.enum(["none", "A", "B", "both"]),
  }),
  timing: z.object({
    ms_since_shown: z.number().finite().min(0).max(30 * 24 * 3600 * 1000).optional(),
    ms_to_first_answer: z.number().finite().min(0),
    active_ms: z.number().finite().min(0),
    hidden_ms: z.number().finite().min(0),
    tab_hidden_count: z.number().int().min(0),
    answer_changes: z.number().int().min(0),
  }),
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
    const parsed = ResponseBodySchema.parse(rawBody);

    const nowMs = Date.now();
    let result: Awaited<ReturnType<typeof submitPairResponse>>;
    try {
      result = await submitPairResponse({
        raterId: creds.raterId,
        verifyToken: (hash) => verifySessionToken(creds.token, hash),
        displayOrder: parsed.display_order,
        answers: parsed.answers,
        timing: parsed.timing,
        nowMs,
        reservationHours: config.reservation_hours,
        getPairById,
        submitId: parsed.submit_id,
      });
    } catch (err) {
      if (err instanceof StudyError && err.code === "SESSION_EXPIRED") {
        await releaseSingleRater(creds.raterId, nowMs, config.reservation_hours);
      }
      throw err;
    }

    return serializeSubmitResponse({
      display_order: parsed.display_order,
      next_position: result.nextPosition,
      done: result.done,
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
