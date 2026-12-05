import "server-only";
import crypto from "node:crypto";

const ID_HASH_KEY_RE = /^[0-9a-fA-F]{64}$/;
const ALLOWED_RAW_ID_RE = /^[A-Za-z0-9 \-/]+$/;

export interface IdLengthBounds {
  minLength: number;
  maxLength: number;
}

const DEFAULT_BOUNDS: IdLengthBounds = {
  minLength: 5,
  maxLength: 20,
};

export class IdHashConfigError extends Error {
  constructor(message = "Server configuration error.") {
    super(message);
    this.name = "IdHashConfigError";
  }
}

export class IdValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "IdValidationError";
  }
}

/**
 * Validates and returns the 64-hex-char HMAC key from ID_HASH_KEY.
 * Fails closed if missing or malformed.
 */
export function getIdHashKey(): string {
  const key = process.env.ID_HASH_KEY?.trim() ?? "";
  if (!ID_HASH_KEY_RE.test(key)) {
    throw new IdHashConfigError("ID_HASH_KEY is missing or malformed.");
  }
  return key;
}

/**
 * Normalises a raw student ID per SPEC 8a:
 * - Only letters, digits, space, hyphen and slash allowed
 * - Trim, uppercase, remove spaces, hyphens and slashes
 * - Length between minLength and maxLength after normalisation
 * Never includes the raw ID in error messages.
 */
export function normaliseStudentId(
  raw: string,
  bounds: IdLengthBounds = DEFAULT_BOUNDS
): string {
  if (typeof raw !== "string") {
    throw new IdValidationError("Student ID must be a string.");
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0 || !ALLOWED_RAW_ID_RE.test(trimmed)) {
    throw new IdValidationError(
      "Student ID may contain only letters, digits, spaces, hyphens, and slashes."
    );
  }
  const normalised = trimmed.toUpperCase().replace(/[ \-/]+/g, "");
  if (normalised.length < bounds.minLength || normalised.length > bounds.maxLength) {
    throw new IdValidationError(
      `Student ID must be between ${bounds.minLength} and ${bounds.maxLength} characters after formatting.`
    );
  }
  return normalised;
}

/**
 * Computes the canonical university key per SPEC 8a:
 * option code, or "other:" + university_other lowercased, trimmed, repeated spaces collapsed.
 */
export function universityKey(code: string, other?: string): string {
  if (code !== "other") {
    return code;
  }
  const normOther = (other ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  if (normOther.length === 0) {
    throw new IdValidationError("University name is required when 'Other' is selected.");
  }
  return `other:${normOther}`;
}

/**
 * Computes HMAC-SHA256(key, universityKey + "|" + normalisedId) as lowercase hex.
 */
export function computeIdHash(
  keyHex: string,
  univKey: string,
  rawId: string,
  bounds: IdLengthBounds = DEFAULT_BOUNDS
): string {
  if (!ID_HASH_KEY_RE.test(keyHex)) {
    throw new IdHashConfigError("ID_HASH_KEY must be 64 hexadecimal characters.");
  }
  const normalisedId = normaliseStudentId(rawId, bounds);
  const keyBuf = Buffer.from(keyHex, "hex");
  return crypto
    .createHmac("sha256", keyBuf)
    .update(`${univKey}|${normalisedId}`, "utf8")
    .digest("hex");
}
