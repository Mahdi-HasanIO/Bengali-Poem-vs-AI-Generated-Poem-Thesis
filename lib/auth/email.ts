import "server-only";
import { z } from "zod";

export const EMAIL_MAX_LENGTH = 254;

const EmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, "Email is required.")
  .max(EMAIL_MAX_LENGTH, `Email must be at most ${EMAIL_MAX_LENGTH} characters.`)
  .email("Must be a valid email address.");

export class EmailValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EmailValidationError";
  }
}

/**
 * Normalises (trim + lowercase) and validates an admin email address.
 * Throws EmailValidationError on invalid input.
 */
export function normalizeAndValidateEmail(raw: string): string {
  const parsed = EmailSchema.safeParse(raw);
  if (!parsed.success) {
    throw new EmailValidationError(parsed.error.issues[0]?.message ?? "Invalid email.");
  }
  return parsed.data;
}
