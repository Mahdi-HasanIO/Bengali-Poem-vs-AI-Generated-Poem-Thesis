import { describe, expect, it } from "vitest";
import { EmailValidationError, normalizeAndValidateEmail } from "@/lib/auth/email";

describe("normalizeAndValidateEmail", () => {
  it("trims and lowercases valid emails", () => {
    expect(normalizeAndValidateEmail("  Admin.User@Example.COM  ")).toBe(
      "admin.user@example.com"
    );
  });

  it("accepts emails up to 254 characters and rejects longer ones", () => {
    const domain = "@example.com"; // 12 chars
    const validLocal = "a".repeat(254 - domain.length);
    const validEmail = `${validLocal}${domain}`;
    expect(validEmail.length).toBe(254);
    expect(normalizeAndValidateEmail(validEmail)).toBe(validEmail);

    const tooLong = `${"a".repeat(255 - domain.length)}${domain}`;
    expect(tooLong.length).toBe(255);
    expect(() => normalizeAndValidateEmail(tooLong)).toThrow(EmailValidationError);
  });

  it("rejects empty and malformed emails", () => {
    for (const bad of ["", "   ", "not-an-email", "a@b", "bad user@example.com"]) {
      expect(() => normalizeAndValidateEmail(bad)).toThrow(EmailValidationError);
    }
  });
});
