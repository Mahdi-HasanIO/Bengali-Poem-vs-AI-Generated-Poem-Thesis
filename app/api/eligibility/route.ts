import type { NextRequest } from "next/server";
import { z } from "zod";
import { getFormOptions } from "@/lib/data";
import { claimEligibility, getStudyConfig, releaseSingleRater, StudyError } from "@/lib/db";
import { readRaterCredentials, verifySessionToken } from "@/lib/auth/rater";
import { computeIdHash, getIdHashKey, universityKey } from "@/lib/auth/idhash";
import {
  apiError,
  handleRouteError,
  serializeEligibilityResponse,
} from "@/lib/api/rater-response";

export const runtime = "nodejs";

const EligibilityBodySchema = z.object({
  university: z.string().min(1),
  university_other: z.string().trim().max(80).optional().default(""),
  department: z.string().min(1),
  department_other: z.string().trim().max(80).optional().default(""),
  student_id: z.string().min(1),
});

export async function POST(request: NextRequest) {
  try {
    // Fail closed if ID_HASH_KEY is missing or malformed
    const hashKey = getIdHashKey();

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

    const parsed = EligibilityBodySchema.parse(rawBody);
    const formOptions = getFormOptions();
    const validUniversities = new Set(formOptions.universities.map((u) => u.code));
    const validDepartments = new Set(formOptions.departments.map((d) => d.code));

    if (!validUniversities.has(parsed.university)) {
      return apiError(400, "INVALID_INPUT", "Invalid university option.");
    }
    if (!validDepartments.has(parsed.department)) {
      return apiError(400, "INVALID_INPUT", "Invalid department option.");
    }
    if (parsed.university === "other" && parsed.university_other.length === 0) {
      return apiError(400, "INVALID_INPUT", "university_other is required when university is 'other'.");
    }
    if (parsed.department === "other" && parsed.department_other.length === 0) {
      return apiError(400, "INVALID_INPUT", "department_other is required when department is 'other'.");
    }

    const univKey = universityKey(parsed.university, parsed.university_other);
    const idHash = computeIdHash(hashKey, univKey, parsed.student_id, {
      minLength: config.id_min_length,
      maxLength: config.id_max_length,
    });

    const nowMs = Date.now();
    try {
      await claimEligibility({
        raterId: creds.raterId,
        verifyToken: (hash) => verifySessionToken(creds.token, hash),
        university: parsed.university,
        universityOther: parsed.university === "other" ? parsed.university_other : null,
        department: parsed.department,
        departmentOther: parsed.department === "other" ? parsed.department_other : null,
        idHash,
        nowMs,
        reservationHours: config.reservation_hours,
      });
    } catch (err) {
      if (err instanceof StudyError && err.code === "SESSION_EXPIRED") {
        await releaseSingleRater(creds.raterId, nowMs, config.reservation_hours);
      }
      throw err;
    }

    return serializeEligibilityResponse();
  } catch (err) {
    return handleRouteError(err);
  }
}
