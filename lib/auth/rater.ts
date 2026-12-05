import "server-only";
import crypto from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import { getRater, type BrowserFamily, type DeviceType, type RaterDoc } from "@/lib/db";

export const RATER_COOKIE_NAME = "bp_session";
const COOKIE_MAX_AGE_SECONDS = 180 * 24 * 60 * 60;
const RATER_ID_RE = /^R_[a-z2-7]{10}$/;
const TOKEN_HEX_RE = /^[0-9a-f]{64}$/;

export function hashSessionToken(token: string): string {
  return crypto.createHash("sha256").update(token, "utf8").digest("hex");
}

export function verifySessionToken(token: string, expectedHash: string): boolean {
  if (!TOKEN_HEX_RE.test(token) || !TOKEN_HEX_RE.test(expectedHash)) {
    return false;
  }
  const actualHash = hashSessionToken(token);
  const actualBuf = Buffer.from(actualHash, "hex");
  const expectedBuf = Buffer.from(expectedHash, "hex");
  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function parseSessionCookieValue(
  rawValue: string | undefined | null
): { raterId: string; token: string } | null {
  if (!rawValue) return null;
  const parts = rawValue.split(".");
  if (parts.length !== 2) return null;
  const [raterId, token] = parts;
  if (!raterId || !token) return null;
  if (!RATER_ID_RE.test(raterId) || !TOKEN_HEX_RE.test(token)) {
    return null;
  }
  return { raterId, token };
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

export function readRaterCredentials(
  request: NextRequest | Request
): { raterId: string; token: string } | null {
  let rawCookie: string | undefined | null = null;
  if ("cookies" in request && typeof request.cookies?.get === "function") {
    rawCookie = request.cookies.get(RATER_COOKIE_NAME)?.value;
  } else {
    rawCookie = extractCookieFromHeader(request.headers.get("cookie"), RATER_COOKIE_NAME);
  }
  return parseSessionCookieValue(rawCookie);
}

export async function readRater(request: NextRequest | Request): Promise<RaterDoc | null> {
  const parsed = readRaterCredentials(request);
  if (!parsed) return null;

  const rater = await getRater(parsed.raterId);
  if (!rater) return null;

  if (!verifySessionToken(parsed.token, rater.session_token_hash)) {
    return null;
  }

  return rater;
}

export function setRaterCookie(
  response: NextResponse,
  raterId: string,
  token: string
): void {
  const isSecure =
    !process.env.FIRESTORE_EMULATOR_HOST && process.env.NODE_ENV === "production";
  response.cookies.set({
    name: RATER_COOKIE_NAME,
    value: `${raterId}.${token}`,
    httpOnly: true,
    secure: isSecure,
    sameSite: "lax",
    path: "/",
    maxAge: COOKIE_MAX_AGE_SECONDS,
  });
}

export function parseUserAgent(userAgent: string | null): {
  device_type: DeviceType;
  browser_family: BrowserFamily;
} {
  const ua = userAgent ?? "";

  let device_type: DeviceType = "desktop";
  if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/i.test(ua)) {
    device_type = "tablet";
  } else if (/mobi|iphone|ipod|android.*mobile|opera mini|blackberry|iemobile/i.test(ua)) {
    device_type = "mobile";
  }

  let browser_family: BrowserFamily = "Other";
  if (/samsungbrowser/i.test(ua)) {
    browser_family = "Samsung";
  } else if (/edg/i.test(ua)) {
    browser_family = "Edge";
  } else if (/firefox|fxios/i.test(ua)) {
    browser_family = "Firefox";
  } else if (/chrome|crios/i.test(ua)) {
    browser_family = "Chrome";
  } else if (/safari/i.test(ua)) {
    browser_family = "Safari";
  }

  return { device_type, browser_family };
}
