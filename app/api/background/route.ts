import type { NextRequest } from "next/server";
import { z } from "zod";
import { getPairs } from "@/lib/data";
import {
  assignRaterBackground,
  getStudyConfig,
  releaseExpiredRaters,
  releaseSingleRater,
  StudyError,
} from "@/lib/db";
import { readRaterCredentials, verifySessionToken } from "@/lib/auth/rater";
import {
  apiError,
  handleRouteError,
  serializeBackgroundResponse,
} from "@/lib/api/rater-response";
import { cryptoRng } from "@/lib/study/rng";

export const runtime = "nodejs";

const BackgroundBodySchema = z
  .object({
    age_band: z.enum(["18-20", "21-23", "24-26", "27+"]),
    education_level: z.enum(["undergraduate", "postgraduate", "other"]),
    lit_background: z.boolean(),
    lit_description: z.string().trim().max(300).optional().default(""),
    bangla_reading: z.enum(["never", "sometimes", "weekly", "daily"]),
    poetry_reading: z.number().int().min(1).max(5),
    poetry_writing: z.enum(["never", "sometimes", "often"]),
    ai_use: z.enum(["never", "sometimes", "often"]),
    first_language: z.enum(["bangla", "other"]),
    first_language_other: z.string().trim().max(100).optional().default(""),
    gender: z.enum(["man", "woman", "other", "no_answer"]).nullable().optional(),
    participated_before: z.enum(["yes", "no", "not_sure"]),
  })
  .superRefine((val, ctx) => {
    if (val.lit_background && val.lit_description.trim().length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["lit_description"],
        message: "lit_description is required when lit_background is true",
      });
    }
    if (val.first_language === "other" && val.first_language_other.trim().length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["first_language_other"],
        message: "first_language_other is required when first_language is 'other'",
      });
    }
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
    const parsed = BackgroundBodySchema.parse(rawBody);

    const nowMs = Date.now();
    await releaseExpiredRaters(nowMs, config.reservation_hours, 20);

    try {
      const { rater: updated } = await assignRaterBackground({
        raterId: creds.raterId,
        verifyToken: (hash) => verifySessionToken(creds.token, hash),
        background: {
          age_band: parsed.age_band,
          education_level: parsed.education_level,
          lit_background: parsed.lit_background,
          lit_description: parsed.lit_background ? parsed.lit_description : "",
          bangla_reading: parsed.bangla_reading,
          poetry_reading: parsed.poetry_reading,
          poetry_writing: parsed.poetry_writing,
          ai_use: parsed.ai_use,
          first_language: parsed.first_language,
          first_language_other:
            parsed.first_language === "other" ? parsed.first_language_other : "",
          gender: parsed.gender ?? null,
          participated_before: parsed.participated_before,
        },
        nowMs,
        config,
        pairs: getPairs(),
        rng: cryptoRng(),
      });

      return serializeBackgroundResponse({
        status: "in_progress",
        current_position: updated.current_position,
        assigned: true,
      });
    } catch (err) {
      if (err instanceof StudyError && err.code === "SESSION_EXPIRED") {
        await releaseSingleRater(creds.raterId, nowMs, config.reservation_hours);
      }
      throw err;
    }
  } catch (err) {
    return handleRouteError(err);
  }
}
