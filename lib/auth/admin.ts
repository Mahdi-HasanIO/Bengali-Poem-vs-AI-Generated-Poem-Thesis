import "server-only";
import { getAuth } from "firebase-admin/auth";
import type { NextRequest, NextResponse } from "next/server";
import {
  AdminDbError,
  createAdminDoc,
  deleteAdminDoc,
  getAdminApp,
  getAdminDoc,
  updateAdminLogin,
  writeAdminAudit,
  type AdminDoc,
} from "@/lib/db";
import { EmailValidationError, normalizeAndValidateEmail } from "./email";

export const ADMIN_COOKIE_NAME = "__session";
export const ADMIN_SESSION_HOURS = 8;
export const ADMIN_SESSION_MAX_AGE_S = ADMIN_SESSION_HOURS * 60 * 60;
export const ADMIN_SESSION_EXPIRES_MS = ADMIN_SESSION_MAX_AGE_S * 1000;

export type AdminRole = "superadmin" | "admin";

export interface AuthenticatedAdmin {
  email: string;
  role: AdminRole;
  uid: string;
}

export class AdminAuthError extends Error {
  readonly status: 400 | 401 | 403;
  readonly code: "INVALID_INPUT" | "UNAUTHENTICATED" | "NOT_ADMIN" | "FORBIDDEN";

  constructor(
    status: 400 | 401 | 403,
    code: "INVALID_INPUT" | "UNAUTHENTICATED" | "NOT_ADMIN" | "FORBIDDEN",
    message: string
  ) {
    super(message);
    this.name = "AdminAuthError";
    this.status = status;
    this.code = code;
  }
}

export function getSuperadminEmail(): string | null {
  const raw = process.env.SUPERADMIN_EMAIL;
  if (!raw || raw.trim().length === 0) {
    return null;
  }
  try {
    return normalizeAndValidateEmail(raw);
  } catch {
    return null;
  }
}

function extractCookieFromHeader(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const eqIdx = part.indexOf("=");
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(eqIdx + 1).trim());
    }
  }
  return null;
}

export function readAdminCookie(request: NextRequest | Request): string | null {
  if ("cookies" in request && typeof request.cookies?.get === "function") {
    return request.cookies.get(ADMIN_COOKIE_NAME)?.value ?? null;
  }
  return extractCookieFromHeader(request.headers.get("cookie"), ADMIN_COOKIE_NAME);
}

function isSecureCookie(): boolean {
  return (
    !process.env.FIRESTORE_EMULATOR_HOST &&
    !process.env.FIREBASE_AUTH_EMULATOR_HOST &&
    process.env.NODE_ENV === "production"
  );
}

export function setAdminSessionCookie(
  response: NextResponse,
  sessionCookie: string
): void {
  response.cookies.set({
    name: ADMIN_COOKIE_NAME,
    value: sessionCookie,
    httpOnly: true,
    secure: isSecureCookie(),
    sameSite: "strict",
    path: "/",
    maxAge: ADMIN_SESSION_MAX_AGE_S,
  });
}

export function clearAdminSessionCookie(response: NextResponse): void {
  response.cookies.set({
    name: ADMIN_COOKIE_NAME,
    value: "",
    httpOnly: true,
    secure: isSecureCookie(),
    sameSite: "strict",
    path: "/",
    maxAge: 0,
  });
}

export async function checkAdminAllowlist(email: string): Promise<AdminRole | null> {
  const superadminEmail = getSuperadminEmail();
  if (superadminEmail && email === superadminEmail) {
    return "superadmin";
  }

  const adminDoc = await getAdminDoc(email);
  if (adminDoc && adminDoc.role === "admin") {
    return "admin";
  }
  return null;
}

export async function loginWithIdToken(idToken: string): Promise<{
  sessionCookie: string;
  email: string;
  role: AdminRole;
}> {
  const auth = getAuth(getAdminApp());
  let decoded;
  try {
    decoded = await auth.verifyIdToken(idToken, true);
  } catch {
    throw new AdminAuthError(403, "NOT_ADMIN", "Invalid or expired Google sign-in token.");
  }

  if (
    decoded.email_verified !== true ||
    decoded.firebase?.sign_in_provider !== "google.com" ||
    typeof decoded.email !== "string"
  ) {
    throw new AdminAuthError(
      403,
      "NOT_ADMIN",
      "This Google account does not have admin access."
    );
  }

  let email: string;
  try {
    email = normalizeAndValidateEmail(decoded.email);
  } catch {
    throw new AdminAuthError(
      403,
      "NOT_ADMIN",
      "This Google account does not have admin access."
    );
  }

  const role = await checkAdminAllowlist(email);
  if (!role) {
    throw new AdminAuthError(
      403,
      "NOT_ADMIN",
      "This Google account does not have admin access."
    );
  }

  const sessionCookie = await auth.createSessionCookie(idToken, {
    expiresIn: ADMIN_SESSION_EXPIRES_MS,
  });

  const nowMs = Date.now();
  // Superadmin does not have a document in `admins/{email}` (per SPEC section 7).
  if (role === "admin") {
    await updateAdminLogin(email, decoded.uid, nowMs);
  }
  await writeAdminAudit(email, "login", role, nowMs);

  return { sessionCookie, email, role };
}

export async function requireAdminSession(
  rawCookie: string | undefined | null,
  options: { superadminOnly?: boolean } = {}
): Promise<AuthenticatedAdmin> {
  if (!rawCookie) {
    throw new AdminAuthError(401, "UNAUTHENTICATED", "Admin session required.");
  }

  const auth = getAuth(getAdminApp());
  let decoded;
  try {
    decoded = await auth.verifySessionCookie(rawCookie, true);
  } catch {
    throw new AdminAuthError(401, "UNAUTHENTICATED", "Invalid or expired admin session.");
  }

  if (
    decoded.email_verified !== true ||
    decoded.firebase?.sign_in_provider !== "google.com" ||
    typeof decoded.email !== "string"
  ) {
    throw new AdminAuthError(
      403,
      "NOT_ADMIN",
      "This Google account does not have admin access."
    );
  }

  let email: string;
  try {
    email = normalizeAndValidateEmail(decoded.email);
  } catch {
    throw new AdminAuthError(
      403,
      "NOT_ADMIN",
      "This Google account does not have admin access."
    );
  }

  const role = await checkAdminAllowlist(email);
  if (!role) {
    throw new AdminAuthError(
      403,
      "NOT_ADMIN",
      "This Google account does not have admin access."
    );
  }

  if (options.superadminOnly && role !== "superadmin") {
    throw new AdminAuthError(403, "FORBIDDEN", "Superadmin access required.");
  }

  return { email, role, uid: decoded.uid };
}

export async function requireAdmin(
  request: NextRequest | Request,
  options: { superadminOnly?: boolean } = {}
): Promise<AuthenticatedAdmin> {
  const rawCookie = readAdminCookie(request);
  return requireAdminSession(rawCookie, options);
}

export async function logoutAdminSession(
  request: NextRequest | Request
): Promise<void> {
  const rawCookie = readAdminCookie(request);
  if (!rawCookie) return;

  try {
    const decoded = await getAuth(getAdminApp()).verifySessionCookie(rawCookie, false);
    if (typeof decoded.email === "string") {
      const email = normalizeAndValidateEmail(decoded.email);
      await writeAdminAudit(email, "logout", "session_cleared", Date.now());
    }
  } catch {
    // Clearing an expired or invalid session cookie still succeeds cleanly.
  }
}

export async function addAllowlistedAdmin(params: {
  rawEmail: string;
  addedBy: string;
}): Promise<AdminDoc> {
  let email: string;
  try {
    email = normalizeAndValidateEmail(params.rawEmail);
  } catch (err) {
    const msg = err instanceof EmailValidationError ? err.message : "Invalid email.";
    throw new AdminAuthError(400, "INVALID_INPUT", msg);
  }

  const superadminEmail = getSuperadminEmail();
  if (superadminEmail && email === superadminEmail) {
    throw new AdminAuthError(
      400,
      "INVALID_INPUT",
      "The superadmin cannot be added as a normal admin."
    );
  }

  const nowMs = Date.now();
  const created = await createAdminDoc({
    email,
    addedBy: params.addedBy,
    nowMs,
  });
  await writeAdminAudit(params.addedBy, "add_admin", email, nowMs);
  return created;
}

export async function removeAllowlistedAdmin(params: {
  rawEmail: string;
  removedBy: string;
}): Promise<{ email: string }> {
  let email: string;
  try {
    email = normalizeAndValidateEmail(params.rawEmail);
  } catch (err) {
    const msg = err instanceof EmailValidationError ? err.message : "Invalid email.";
    throw new AdminAuthError(400, "INVALID_INPUT", msg);
  }

  const superadminEmail = getSuperadminEmail();
  if (superadminEmail && email === superadminEmail) {
    throw new AdminAuthError(
      400,
      "INVALID_INPUT",
      "The superadmin cannot be removed."
    );
  }

  const { uid } = await deleteAdminDoc(email);
  if (uid) {
    try {
      await getAuth(getAdminApp()).revokeRefreshTokens(uid);
    } catch (err) {
      // Ignore user-not-found if the auth user was deleted externally.
      const code = (err as { code?: string } | null)?.code;
      if (code !== "auth/user-not-found") {
        throw err;
      }
    }
  }

  await writeAdminAudit(params.removedBy, "remove_admin", email, Date.now());
  return { email };
}

export { AdminDbError };
