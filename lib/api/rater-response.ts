import "server-only";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { IdHashConfigError, IdValidationError } from "@/lib/auth/idhash";
import { ContentionError, StudyError, type StudyErrorCode } from "@/lib/db";
import { AssignmentFailedError, type AssignmentType } from "@/lib/study/assign";
import type { Consent } from "@/lib/data";

const FORBIDDEN_RATER_KEYS = new Set([
  "id_hash",
  "student_id",
  "ai_position",
  "llm",
  "llm_type",
  "pair_id",
  "poet",
  "theme_label",
  "is_mock",
  "session_token_hash",
]);

function assertNoForbiddenKeys(value: unknown, path = ""): void {
  if (value === null || value === undefined || typeof value !== "object") {
    return;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      assertNoForbiddenKeys(value[i], `${path}[${i}]`);
    }
    return;
  }
  for (const [key, val] of Object.entries(value)) {
    if (FORBIDDEN_RATER_KEYS.has(key)) {
      throw new Error(`Security violation: forbidden key "${key}" in rater response at ${path}`);
    }
    assertNoForbiddenKeys(val, path ? `${path}.${key}` : key);
  }
}

export function serializeRaterJson<T extends Record<string, unknown>>(
  payload: T,
  status = 200
): NextResponse {
  assertNoForbiddenKeys(payload);
  return NextResponse.json(payload, { status });
}

export function apiError(
  status: number,
  code: StudyErrorCode,
  message: string
): NextResponse {
  return NextResponse.json({ error: code, message }, { status });
}

export function handleRouteError(err: unknown): NextResponse {
  if (err instanceof StudyError) {
    return apiError(err.status, err.code, err.message);
  }
  if (err instanceof IdHashConfigError) {
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Server configuration error." },
      { status: 500 }
    );
  }
  if (err instanceof IdValidationError) {
    return apiError(400, "INVALID_INPUT", err.message);
  }
  if (err instanceof AssignmentFailedError) {
    return apiError(500, "ASSIGNMENT_FAILED", err.message);
  }
  if (err instanceof ContentionError) {
    // Safe to repeat: every write route is idempotent.
    return apiError(
      503,
      "BUSY",
      "Many people are starting at the same moment. Please try again in a few seconds."
    );
  }
  if (err instanceof ZodError) {
    return apiError(400, "INVALID_INPUT", err.issues.map((i) => i.message).join("; "));
  }
  // Log only the error class and the numeric gRPC code (never messages: they could echo input).
  const grpcCode = (err as { code?: unknown } | null)?.code;
  console.error(
    "Unexpected rater route error:",
    err instanceof Error ? err.name : "UnknownError",
    typeof grpcCode === "number" ? `code=${grpcCode}` : ""
  );
  return NextResponse.json(
    { error: "INTERNAL_ERROR", message: "Unexpected server error." },
    { status: 500 }
  );
}

export function serializeEntryResponse(input: {
  state: "new" | "in_progress" | "expired" | "complete" | "closed";
  step?: "eligibility" | "about-you" | "pair" | "final";
  current_position?: number;
  consent?: Consent;
}): NextResponse {
  const out: Record<string, unknown> = { state: input.state };
  if (input.step !== undefined) out.step = input.step;
  if (input.current_position !== undefined) out.current_position = input.current_position;
  if (input.consent !== undefined) {
    out.consent = {
      version: input.consent.version,
      is_draft: input.consent.is_draft,
      title: input.consent.title,
      researchers: input.consent.researchers,
      sections: input.consent.sections.map((s) => ({ heading: s.heading, body: s.body })),
      ticks: input.consent.ticks.slice(),
    };
  }
  return serializeRaterJson(out, 200);
}

export function serializeConsentResponse(input: {
  rater_id: string;
  status: "in_progress";
  current_position: number;
}): NextResponse {
  return serializeRaterJson(
    {
      rater_id: input.rater_id,
      status: input.status,
      current_position: input.current_position,
    },
    201
  );
}

export function serializeEligibilityResponse(): NextResponse {
  return serializeRaterJson(
    {
      ok: true,
      next: "about-you",
    },
    200
  );
}

export function serializeBackgroundResponse(input: {
  status: "in_progress";
  current_position: number;
  assigned: boolean;
}): NextResponse {
  return serializeRaterJson(
    {
      status: input.status,
      current_position: input.current_position,
      assigned: input.assigned,
    },
    200
  );
}

export function serializeSessionResponse(input: {
  status: "in_progress";
  current_position: number;
  items: ReadonlyArray<{ display_order: number; type: AssignmentType }>;
}): NextResponse {
  return serializeRaterJson(
    {
      status: input.status,
      current_position: input.current_position,
      items: input.items.map((item) => ({
        display_order: item.display_order,
        type: item.type,
      })),
    },
    200
  );
}

export function serializePairResponse(input: {
  display_order: number;
  type: AssignmentType;
  poem_a: string;
  poem_b: string;
}): NextResponse {
  return serializeRaterJson(
    {
      display_order: input.display_order,
      type: input.type,
      poem_a: input.poem_a,
      poem_b: input.poem_b,
    },
    200
  );
}

export function serializeSubmitResponse(input: {
  display_order: number;
  next_position: number;
  done: boolean;
}): NextResponse {
  return serializeRaterJson(
    {
      display_order: input.display_order,
      next_position: input.next_position,
      done: input.done,
    },
    200
  );
}

export function serializeFinishResponse(input: {
  status: "complete";
  thank_you: string;
}): NextResponse {
  return serializeRaterJson(
    {
      status: input.status,
      thank_you: input.thank_you,
    },
    200
  );
}
