import "server-only";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AdminAuthError, AdminDbError } from "@/lib/auth/admin";
import { EmailValidationError } from "@/lib/auth/email";

export function adminError(
  status: number,
  code: string,
  message: string
): NextResponse {
  return NextResponse.json({ error: code, message }, { status });
}

export function handleAdminRouteError(err: unknown): NextResponse {
  if (err instanceof AdminAuthError) {
    return adminError(err.status, err.code, err.message);
  }
  if (err instanceof AdminDbError) {
    return adminError(err.status, err.code, err.message);
  }
  if (err instanceof EmailValidationError) {
    return adminError(400, "INVALID_INPUT", err.message);
  }
  if (err instanceof ZodError) {
    return adminError(
      400,
      "INVALID_INPUT",
      err.issues.map((i) => i.message).join("; ")
    );
  }
  console.error(
    "Unexpected admin route error:",
    err instanceof Error ? err.name : "UnknownError"
  );
  return adminError(500, "INTERNAL_ERROR", "Unexpected server error.");
}
