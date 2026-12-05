import { describe, expect, it } from "vitest";
import {
  computeIdHash,
  getIdHashKey,
  IdHashConfigError,
  IdValidationError,
  normaliseStudentId,
  universityKey,
} from "@/lib/auth/idhash";

const TEST_KEY = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

describe("student ID normalisation and HMAC hashing", () => {
  it("normalises dashes, spaces, slashes, and case identically", () => {
    const n1 = normaliseStudentId("221-115-001");
    const n2 = normaliseStudentId("221115001");
    const n3 = normaliseStudentId(" 221 115/001 ");
    expect(n1).toBe("221115001");
    expect(n1).toBe(n2);
    expect(n2).toBe(n3);

    const h1 = computeIdHash(TEST_KEY, "metropolitan", "221-115-001");
    const h2 = computeIdHash(TEST_KEY, "metropolitan", "221115001");
    const h3 = computeIdHash(TEST_KEY, "metropolitan", " 221 115/001 ");
    expect(h1).toMatch(/^[0-9a-f]{64}$/);
    expect(h1).toBe(h2);
    expect(h2).toBe(h3);
  });

  it("produces different hashes for different universities", () => {
    const h1 = computeIdHash(TEST_KEY, universityKey("metropolitan"), "221-115-001");
    const h2 = computeIdHash(TEST_KEY, universityKey("sust"), "221-115-001");
    expect(h1).not.toBe(h2);
  });

  it("produces different hashes for different 'other' university names", () => {
    const h1 = computeIdHash(TEST_KEY, universityKey("other", "Sylhet International"), "221-115-001");
    const h2 = computeIdHash(TEST_KEY, universityKey("other", "North East University"), "221-115-001");
    expect(h1).not.toBe(h2);
  });

  it("ignores case and repeated spacing in 'other' university names", () => {
    const k1 = universityKey("other", "  East   West  University ");
    const k2 = universityKey("other", "east west university");
    expect(k1).toBe("other:east west university");
    expect(k1).toBe(k2);
    expect(computeIdHash(TEST_KEY, k1, "ab-12345")).toBe(
      computeIdHash(TEST_KEY, k2, "AB/12345")
    );
  });

  it("is deterministic for identical inputs", () => {
    const a = computeIdHash(TEST_KEY, "leading", "CSE-2023-042");
    const b = computeIdHash(TEST_KEY, "leading", "cse 2023 042");
    expect(a).toBe(b);
  });

  it("rejects wrong key lengths or malformed keys", () => {
    expect(() => computeIdHash("abcd", "metropolitan", "221115001")).toThrow(
      IdHashConfigError
    );
    expect(() =>
      computeIdHash("z".repeat(64), "metropolitan", "221115001")
    ).toThrow(IdHashConfigError);

    const prev = process.env.ID_HASH_KEY;
    try {
      delete process.env.ID_HASH_KEY;
      expect(() => getIdHashKey()).toThrow(IdHashConfigError);
      process.env.ID_HASH_KEY = "1234";
      expect(() => getIdHashKey()).toThrow(IdHashConfigError);
      process.env.ID_HASH_KEY = TEST_KEY;
      expect(getIdHashKey()).toBe(TEST_KEY);
    } finally {
      if (prev === undefined) delete process.env.ID_HASH_KEY;
      else process.env.ID_HASH_KEY = prev;
    }
  });

  it("validates allowed characters and length without echoing raw ID in errors", () => {
    const secretRaw = "BAD@ID_999";
    try {
      normaliseStudentId(secretRaw);
      expect.unreachable("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(IdValidationError);
      expect((err as Error).message).not.toContain(secretRaw);
    }

    const tooShort = "12-3";
    expect(() => normaliseStudentId(tooShort, { minLength: 5, maxLength: 20 })).toThrow(
      IdValidationError
    );
    const tooLong = "123456789012345678901";
    expect(() => normaliseStudentId(tooLong, { minLength: 5, maxLength: 20 })).toThrow(
      IdValidationError
    );
  });
});
