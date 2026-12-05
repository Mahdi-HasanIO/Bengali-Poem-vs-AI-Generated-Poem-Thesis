import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  clearAdminSessionCookie,
  loginWithIdToken,
  logoutAdminSession,
  setAdminSessionCookie,
} from "@/lib/auth/admin";
import { adminError, handleAdminRouteError } from "@/lib/api/admin-response";

export const runtime = "nodejs";

const SessionBodySchema = z.object({
  idToken: z.string().min(1, "idToken is required."),
});

export async function POST(request: NextRequest) {
  try {
    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return adminError(400, "INVALID_INPUT", "Invalid JSON body.");
    }

    const parsed = SessionBodySchema.parse(rawBody);
    const { sessionCookie, email, role } = await loginWithIdToken(parsed.idToken);

    const response = NextResponse.json({ ok: true, email, role }, { status: 200 });
    setAdminSessionCookie(response, sessionCookie);
    return response;
  } catch (err) {
    return handleAdminRouteError(err);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    await logoutAdminSession(request);
    const response = NextResponse.json({ ok: true }, { status: 200 });
    clearAdminSessionCookie(response);
    return response;
  } catch (err) {
    return handleAdminRouteError(err);
  }
}
