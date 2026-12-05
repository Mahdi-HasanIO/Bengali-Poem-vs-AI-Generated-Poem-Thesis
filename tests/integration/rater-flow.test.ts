import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import {
  getDataVersion,
  getDefaultConfig,
  getModels,
  getPairs,
  getPairsByIdMap,
  getPoetNames,
} from "@/lib/data";
import {
  coverageRef,
  getDb,
  idLockRef,
  raterRef,
  responseRef,
  seedInitialDocs,
  studyConfigRef,
  summaryRef,
  timestampFromMillis,
} from "@/lib/db";
import { computeIdHash } from "@/lib/auth/idhash";
import { checkInvariants } from "@/lib/study/invariants";
import type { StudyAssignmentItem } from "@/lib/study/assign";
import { GET as getEntry } from "@/app/api/entry/route";
import { POST as postConsent } from "@/app/api/consent/route";
import { POST as postEligibility } from "@/app/api/eligibility/route";
import { POST as postBackground } from "@/app/api/background/route";
import { GET as getSession } from "@/app/api/session/route";
import { GET as getPair } from "@/app/api/pair/[n]/route";
import { POST as postResponse } from "@/app/api/response/route";
import { POST as postFinish } from "@/app/api/finish/route";

const TEST_ID_HASH_KEY =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

const FORBIDDEN_KEYS = new Set([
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

function assertNoForbiddenFields(obj: unknown, label: string) {
  if (obj === null || obj === undefined || typeof obj !== "object") return;
  if (Array.isArray(obj)) {
    obj.forEach((item, idx) => assertNoForbiddenFields(item, `${label}[${idx}]`));
    return;
  }
  for (const [k, v] of Object.entries(obj)) {
    expect(FORBIDDEN_KEYS.has(k), `Forbidden key "${k}" leaked in ${label}`).toBe(false);
    assertNoForbiddenFields(v, `${label}.${k}`);
  }
}

async function clearEmulatorDb() {
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  if (!host) {
    throw new Error("Integration tests require FIRESTORE_EMULATOR_HOST to be set.");
  }
  const projectId = process.env.FIREBASE_PROJECT_ID || "demo-bangla-poetry";
  const res = await fetch(
    `http://${host}/emulator/v1/projects/${projectId}/databases/(default)/documents`,
    { method: "DELETE" }
  );
  if (!res.ok) {
    throw new Error(`Failed to clear emulator: ${res.status}`);
  }
}

function makeReq(
  path: string,
  options: { method?: string; cookie?: string; body?: unknown; userAgent?: string } = {}
): NextRequest {
  const headers = new Headers();
  if (options.cookie) headers.set("cookie", options.cookie);
  if (options.body !== undefined) headers.set("content-type", "application/json");
  headers.set(
    "user-agent",
    options.userAgent ??
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36"
  );
  return new NextRequest(`http://localhost:3000${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
}

function getCookiePair(res: Response): { header: string; raterId: string } {
  const raw = res.headers.get("set-cookie");
  if (!raw) throw new Error("Missing Set-Cookie header");
  const header = raw.split(";")[0]!;
  const value = header.split("=")[1]!;
  const raterId = value.split(".")[0]!;
  return { header, raterId };
}

const VALID_BACKGROUND = {
  age_band: "21-23" as const,
  education_level: "undergraduate" as const,
  lit_background: false,
  bangla_reading: "daily" as const,
  poetry_reading: 3,
  poetry_writing: "sometimes" as const,
  ai_use: "often" as const,
  first_language: "bangla" as const,
  gender: "no_answer" as const,
  participated_before: "no" as const,
};

async function createConsentedAndEligibleRater(studentId: string, university = "metropolitan") {
  const cRes = await postConsent(
    makeReq("/api/consent", { method: "POST", body: { ticks: [true, true, true, true] } })
  );
  expect(cRes.status).toBe(201);
  const cookiePair = getCookiePair(cRes);
  const eligRes = await postEligibility(
    makeReq("/api/eligibility", {
      method: "POST",
      cookie: cookiePair.header,
      body: {
        university,
        department: "cse",
        student_id: studentId,
      },
    })
  );
  expect(eligRes.status).toBe(200);
  return cookiePair;
}

describe("rater API integration (Firestore emulator)", () => {
  beforeAll(() => {
    if (!process.env.FIRESTORE_EMULATOR_HOST) {
      throw new Error("Refusing to run integration tests without FIRESTORE_EMULATOR_HOST.");
    }
    process.env.ID_HASH_KEY = TEST_ID_HASH_KEY;
    getDb();
  });

  beforeEach(async () => {
    process.env.ID_HASH_KEY = TEST_ID_HASH_KEY;
    await clearEmulatorDb();
    await seedInitialDocs({
      configFile: getDefaultConfig(),
      dataVersion: getDataVersion(),
      pairs: getPairs(),
      models: getModels(),
      poetNames: getPoetNames(),
      force: true,
    });
  });

  it("completes full rater flow with eligibility and never leaks secret fields or raw student IDs", async () => {
    const rawIdWithDashes = "221-115-001";
    const rawIdPlain = "221115001";

    const logLines: string[] = [];
    const origLog = console.log;
    const origWarn = console.warn;
    const origError = console.error;
    const logSpy = vi.spyOn(console, "log").mockImplementation((...args) => {
      logLines.push(args.map(String).join(" "));
      origLog(...args);
    });
    const warnSpy = vi.spyOn(console, "warn").mockImplementation((...args) => {
      logLines.push(args.map(String).join(" "));
      origWarn(...args);
    });
    const errorSpy = vi.spyOn(console, "error").mockImplementation((...args) => {
      logLines.push(args.map(String).join(" "));
      origError(...args);
    });

    try {
      // 1. Entry before consent
      const entry1 = await getEntry(makeReq("/api/entry"));
      expect(entry1.status).toBe(200);
      const entry1Json = await entry1.json();
      expect(entry1Json.state).toBe("new");
      assertNoForbiddenFields(entry1Json, "entry(new)");

      // 2. Consent
      const consentRes = await postConsent(
        makeReq("/api/consent", {
          method: "POST",
          body: { ticks: [true, true, true, true] },
        })
      );
      expect(consentRes.status).toBe(201);
      const { header: cookie, raterId } = getCookiePair(consentRes);
      const consentJson = await consentRes.json();
      expect(consentJson.rater_id).toBe(raterId);
      assertNoForbiddenFields(consentJson, "consent");

      // Entry now reports eligibility step
      const entryElig = await getEntry(makeReq("/api/entry", { cookie }));
      const entryEligJson = await entryElig.json();
      expect(entryEligJson).toEqual({
        state: "in_progress",
        step: "eligibility",
        current_position: 0,
      });
      assertNoForbiddenFields(entryEligJson, "entry(eligibility)");

      // 3. Eligibility (+ idempotent repeat with alternate formatting)
      const eligRes1 = await postEligibility(
        makeReq("/api/eligibility", {
          method: "POST",
          cookie,
          body: {
            university: "metropolitan",
            department: "cse",
            student_id: rawIdWithDashes,
          },
        })
      );
      expect(eligRes1.status).toBe(200);
      const eligJson1 = await eligRes1.json();
      expect(eligJson1).toEqual({ ok: true, next: "about-you" });
      assertNoForbiddenFields(eligJson1, "eligibility1");

      const eligRes2 = await postEligibility(
        makeReq("/api/eligibility", {
          method: "POST",
          cookie,
          body: {
            university: "metropolitan",
            department: "cse",
            student_id: " 221 115/001 ",
          },
        })
      );
      expect(eligRes2.status).toBe(200);
      assertNoForbiddenFields(await eligRes2.json(), "eligibility2");

      // Entry now reports about-you step
      const entryAbout = await getEntry(makeReq("/api/entry", { cookie }));
      const entryAboutJson = await entryAbout.json();
      expect(entryAboutJson.step).toBe("about-you");
      assertNoForbiddenFields(entryAboutJson, "entry(about-you)");

      // 4. Background (+ idempotent repeat call)
      const bgRes1 = await postBackground(
        makeReq("/api/background", {
          method: "POST",
          cookie,
          body: { ...VALID_BACKGROUND, participated_before: "yes" },
        })
      );
      expect(bgRes1.status).toBe(200);
      const bgJson1 = await bgRes1.json();
      expect(bgJson1).toEqual({ status: "in_progress", current_position: 0, assigned: true });
      assertNoForbiddenFields(bgJson1, "background1");

      const bgRes2 = await postBackground(
        makeReq("/api/background", {
          method: "POST",
          cookie,
          body: { ...VALID_BACKGROUND, participated_before: "yes" },
        })
      );
      expect(bgRes2.status).toBe(200);
      assertNoForbiddenFields(await bgRes2.json(), "background2");

      // 5. Session
      const sessRes = await getSession(makeReq("/api/session", { cookie }));
      expect(sessRes.status).toBe(200);
      const sessJson = await sessRes.json();
      expect(sessJson.items).toHaveLength(14);
      expect(sessJson.items[0]).toEqual({ display_order: 0, type: "practice" });
      assertNoForbiddenFields(sessJson, "session");

      // 6. All 14 pairs
      for (let n = 0; n <= 13; n++) {
        const pairRes = await getPair(makeReq(`/api/pair/${n}`, { cookie }), {
          params: Promise.resolve({ n: String(n) }),
        });
        expect(pairRes.status).toBe(200);
        const pairJson = await pairRes.json();
        expect(pairJson.display_order).toBe(n);
        assertNoForbiddenFields(pairJson, `pair[${n}]`);

        const isAttn = pairJson.type === "attention";
        const respRes = await postResponse(
          makeReq("/api/response", {
            method: "POST",
            cookie,
            body: {
              display_order: n,
              answers: {
                stars_A: isAttn ? 5 : 4,
                stars_B: isAttn ? 1 : 2,
                preferred: "A",
                human_guess: "A",
                confidence: 4,
                familiar_with: "none",
              },
              timing: {
                ms_to_first_answer: n === 1 ? 999_999_999 : 500,
                active_ms: 3000,
                hidden_ms: 100,
                tab_hidden_count: 0,
                answer_changes: 1,
              },
            },
          })
        );
        expect(respRes.status).toBe(200);
        const respJson = await respRes.json();
        expect(respJson.next_position).toBe(n + 1);
        expect(respJson.done).toBe(n === 13);
        assertNoForbiddenFields(respJson, `response[${n}]`);
      }

      // Practice writes nothing
      const practiceDoc = await responseRef(`${raterId}_00`).get();
      expect(practiceDoc.exists).toBe(false);

      // Order 1 first_answer_at clamped to submitted_at
      const resp01 = (await responseRef(`${raterId}_01`).get()).data()!;
      expect(resp01.first_answer_at.toMillis()).toBe(resp01.submitted_at.toMillis());

      // 7. Finish
      const fam: Record<string, number> = {};
      for (const poet of getPoetNames()) fam[poet] = 3;
      const finishRes = await postFinish(
        makeReq("/api/finish", {
          method: "POST",
          cookie,
          body: { poet_familiarity: fam, decision_reason: "Imagery", comment: "" },
        })
      );
      expect(finishRes.status).toBe(200);
      const finishJson = await finishRes.json();
      expect(finishJson.status).toBe("complete");
      assertNoForbiddenFields(finishJson, "finish");

      // Entry now reports complete
      const entryDone = await getEntry(makeReq("/api/entry", { cookie }));
      const entryDoneJson = await entryDone.json();
      expect(entryDoneJson.state).toBe("complete");
      assertNoForbiddenFields(entryDoneJson, "entry(complete)");

      // Verify Firestore state
      const expectedHash = computeIdHash(TEST_ID_HASH_KEY, "metropolitan", rawIdWithDashes);
      const raterDoc = (await raterRef(raterId).get()).data()!;
      expect(raterDoc.status).toBe("complete");
      expect(raterDoc.university).toBe("metropolitan");
      expect(raterDoc.department).toBe("cse");
      expect(raterDoc.id_hash).toBe(expectedHash);
      expect(raterDoc.eligibility_at).not.toBeNull();
      expect(raterDoc.attention_passed).toBe(true);
      expect(raterDoc.flags).toContain("participated_before");

      const lockSnap = await idLockRef(expectedHash).get();
      expect(lockSnap.exists).toBe(true);
      expect(Object.keys(lockSnap.data()!).sort()).toEqual(["created_at", "rater_id"]);
      expect(lockSnap.data()!.rater_id).toBe(raterId);

      const pureItems: StudyAssignmentItem[] = raterDoc.assignments.map((a) => ({
        display_order: a.display_order,
        type: a.type,
        pair_id: a.pair_id,
        item_id: a.item_id,
        page_type: a.page_type,
        ai_position: a.ai_position,
        reserved_at: a.reserved_at ? a.reserved_at.toMillis() : null,
        released_at: a.released_at ? a.released_at.toMillis() : null,
        answered: a.answered,
        shown_at: a.shown_at ? a.shown_at.toMillis() : null,
      }));
      expect(checkInvariants(pureItems, getPairsByIdMap(), getDefaultConfig()).ok).toBe(true);

      const summary = (await summaryRef().get()).data()!;
      expect(summary.in_progress).toBe(0);
      expect(summary.complete).toBe(1);
      expect(summary.responses_complete).toBe(12);

      // Full Firestore scan: raw student ID must not appear anywhere in any document
      const db = getDb();
      const collections = await db.listCollections();
      for (const col of collections) {
        const snap = await col.get();
        for (const doc of snap.docs) {
          const serialized = JSON.stringify({ id: doc.id, data: doc.data() });
          expect(serialized).not.toContain(rawIdWithDashes);
          expect(serialized).not.toContain(rawIdPlain);
        }
      }

      // Captured logs scan: raw student ID must not appear in any log line
      const allLogs = logLines.join("\n");
      expect(allLogs).not.toContain(rawIdWithDashes);
      expect(allLogs).not.toContain(rawIdPlain);
    } finally {
      logSpy.mockRestore();
      warnSpy.mockRestore();
      errorSpy.mockRestore();
    }
  });

  it("blocks duplicate IDs, enforces ELIGIBILITY_REQUIRED, and fails closed without ID_HASH_KEY", async () => {
    // Missing ID_HASH_KEY fails closed with 500 and generic message
    const cTemp = await postConsent(
      makeReq("/api/consent", { method: "POST", body: { ticks: [true, true, true, true] } })
    );
    const kTemp = getCookiePair(cTemp);

    const prevKey = process.env.ID_HASH_KEY;
    try {
      delete process.env.ID_HASH_KEY;
      const failElig = await postEligibility(
        makeReq("/api/eligibility", {
          method: "POST",
          cookie: kTemp.header,
          body: { university: "sust", department: "cse", student_id: "SECRET-99999" },
        })
      );
      expect(failElig.status).toBe(500);
      const failJson = await failElig.json();
      expect(failJson.message).toBe("Server configuration error.");
      expect(JSON.stringify(failJson)).not.toContain("SECRET-99999");

      const failConsent = await postConsent(
        makeReq("/api/consent", { method: "POST", body: { ticks: [true, true, true, true] } })
      );
      expect(failConsent.status).toBe(500);
    } finally {
      process.env.ID_HASH_KEY = prevKey;
    }

    // Background before eligibility -> 409 ELIGIBILITY_REQUIRED
    const bgBeforeElig = await postBackground(
      makeReq("/api/background", {
        method: "POST",
        cookie: kTemp.header,
        body: VALID_BACKGROUND,
      })
    );
    expect(bgBeforeElig.status).toBe(409);
    expect((await bgBeforeElig.json()).error).toBe("ELIGIBILITY_REQUIRED");

    // Rater 1 claims ID
    await postEligibility(
      makeReq("/api/eligibility", {
        method: "POST",
        cookie: kTemp.header,
        body: { university: "metropolitan", department: "cse", student_id: "221-115-555" },
      })
    );

    // Rater 2 tries the same normalised ID at the same university
    const c2 = await postConsent(
      makeReq("/api/consent", { method: "POST", body: { ticks: [true, true, true, true] } })
    );
    const k2 = getCookiePair(c2);
    const dupElig = await postEligibility(
      makeReq("/api/eligibility", {
        method: "POST",
        cookie: k2.header,
        body: { university: "metropolitan", department: "eee", student_id: "221115555" },
      })
    );
    expect(dupElig.status).toBe(409);
    const dupJson = await dupElig.json();
    expect(dupJson.error).toBe("ID_ALREADY_USED");
    assertNoForbiddenFields(dupJson, "dupElig");

    const r2Doc = (await raterRef(k2.raterId).get()).data()!;
    expect(r2Doc.flags).toContain("blocked_duplicate_id");
    expect(r2Doc.eligibility_at).toBeNull();

    const summary = (await summaryRef().get()).data()!;
    expect(summary.blocked_duplicate_id).toBe(1);
  });

  it("allows takeover after partial or 3h-expired session and release deletes only its own lock", async () => {
    const idHash = computeIdHash(TEST_ID_HASH_KEY, "leading", "LU-2023-777");

    // Case A: Takeover when owner is partial (with lock still pointing to owner)
    const k1 = await createConsentedAndEligibleRater("LU-2023-777", "leading");
    await raterRef(k1.raterId).update({ status: "partial" });

    const c2 = await postConsent(
      makeReq("/api/consent", { method: "POST", body: { ticks: [true, true, true, true] } })
    );
    const k2 = getCookiePair(c2);
    const takeoverPartial = await postEligibility(
      makeReq("/api/eligibility", {
        method: "POST",
        cookie: k2.header,
        body: { university: "leading", department: "cse", student_id: "LU-2023-777" },
      })
    );
    expect(takeoverPartial.status).toBe(200);
    expect((await idLockRef(idHash).get()).data()!.rater_id).toBe(k2.raterId);

    // Case B: Takeover after moving session_started_at back 3h, then release old rater
    const idHash2 = computeIdHash(TEST_ID_HASH_KEY, "sust", "SUST-2023-888");
    const k3 = await createConsentedAndEligibleRater("SUST-2023-888", "sust");
    await raterRef(k3.raterId).update({
      session_started_at: timestampFromMillis(Date.now() - 3 * 3600 * 1000),
    });

    const c4 = await postConsent(
      makeReq("/api/consent", { method: "POST", body: { ticks: [true, true, true, true] } })
    );
    const k4 = getCookiePair(c4);
    const takeoverExpired = await postEligibility(
      makeReq("/api/eligibility", {
        method: "POST",
        cookie: k4.header,
        body: { university: "sust", department: "eee", student_id: "SUST-2023-888" },
      })
    );
    expect(takeoverExpired.status).toBe(200);
    expect((await idLockRef(idHash2).get()).data()!.rater_id).toBe(k4.raterId);

    // Releasing k3 must NOT delete k4's lock!
    const releaseEntry = await getEntry(makeReq("/api/entry", { cookie: k3.header }));
    expect((await releaseEntry.json()).state).toBe("expired");
    expect((await raterRef(k3.raterId).get()).data()!.status).toBe("partial");
    const lockAfter = await idLockRef(idHash2).get();
    expect(lockAfter.exists).toBe(true);
    expect(lockAfter.data()!.rater_id).toBe(k4.raterId);
  });

  it("allows exactly one winner when two concurrent eligibility calls claim the same ID", async () => {
    const c1 = await postConsent(
      makeReq("/api/consent", { method: "POST", body: { ticks: [true, true, true, true] } })
    );
    const c2 = await postConsent(
      makeReq("/api/consent", { method: "POST", body: { ticks: [true, true, true, true] } })
    );
    const k1 = getCookiePair(c1);
    const k2 = getCookiePair(c2);

    const [e1, e2] = await Promise.all([
      postEligibility(
        makeReq("/api/eligibility", {
          method: "POST",
          cookie: k1.header,
          body: { university: "metropolitan", department: "cse", student_id: "221-115-999" },
        })
      ),
      postEligibility(
        makeReq("/api/eligibility", {
          method: "POST",
          cookie: k2.header,
          body: { university: "metropolitan", department: "cse", student_id: "221115999" },
        })
      ),
    ]);

    const statuses = [e1.status, e2.status].sort();
    expect(statuses).toEqual([200, 409]);

    const winnerId = e1.status === 200 ? k1.raterId : k2.raterId;
    const loserId = e1.status === 409 ? k1.raterId : k2.raterId;
    const idHash = computeIdHash(TEST_ID_HASH_KEY, "metropolitan", "221-115-999");

    expect((await idLockRef(idHash).get()).data()!.rater_id).toBe(winnerId);
    expect((await raterRef(loserId).get()).data()!.flags).toContain("blocked_duplicate_id");
    expect((await summaryRef().get()).data()!.blocked_duplicate_id).toBe(1);
  });

  it("prevents two concurrent background calls from taking the same last page-1 pair", async () => {
    const pairs = getPairs();
    const targetPairId = "P01_LLM_04";
    const coveragePairs: Record<string, { page1: number; total: number }> = {};
    for (const p of pairs) {
      coveragePairs[p.pair_id] =
        p.pair_id === targetPairId ? { page1: 0, total: 5 } : { page1: 1, total: 0 };
    }
    await coverageRef().update({ pairs: coveragePairs });

    const k1 = await createConsentedAndEligibleRater("221-115-101");
    const k2 = await createConsentedAndEligibleRater("221-115-102");

    const [bg1, bg2] = await Promise.all([
      postBackground(
        makeReq("/api/background", { method: "POST", cookie: k1.header, body: VALID_BACKGROUND })
      ),
      postBackground(
        makeReq("/api/background", { method: "POST", cookie: k2.header, body: VALID_BACKGROUND })
      ),
    ]);

    expect(bg1.status).toBe(200);
    expect(bg2.status).toBe(200);

    const r1 = (await raterRef(k1.raterId).get()).data()!;
    const r2 = (await raterRef(k2.raterId).get()).data()!;

    const r1GotTargetOnPage1 = r1.assignments.some(
      (a) => a.pair_id === targetPairId && a.page_type === 1
    );
    const r2GotTargetOnPage1 = r2.assignments.some(
      (a) => a.pair_id === targetPairId && a.page_type === 1
    );
    expect(Number(r1GotTargetOnPage1) + Number(r2GotTargetOnPage1)).toBe(1);

    const finalCov = (await coverageRef().get()).data()!;
    expect(finalCov.pairs[targetPairId]).toEqual({ page1: 1, total: 6 });
  });

  it("rolls back cleanly with 500 ASSIGNMENT_FAILED when eligible pairs are exhausted", async () => {
    const pairs = getPairs();
    const coveragePairs: Record<string, { page1: number; total: number }> = {};
    for (const p of pairs) {
      coveragePairs[p.pair_id] = {
        page1: 0,
        total: p.poem_id === "P01" ? 0 : 6,
      };
    }
    await coverageRef().update({ pairs: coveragePairs });

    const { header: cookie, raterId } = await createConsentedAndEligibleRater("221-115-201");

    const bgRes = await postBackground(
      makeReq("/api/background", { method: "POST", cookie, body: VALID_BACKGROUND })
    );
    expect(bgRes.status).toBe(500);
    const bgJson = await bgRes.json();
    expect(bgJson.error).toBe("ASSIGNMENT_FAILED");

    const raterDoc = (await raterRef(raterId).get()).data()!;
    expect(raterDoc.assignments).toEqual([]);
    expect(raterDoc.assigned_at).toBeNull();
    const covAfter = (await coverageRef().get()).data()!;
    expect(covAfter.pairs["P01_LLM_01"]!.total).toBe(0);
  });

  it("releases expired sessions, deletes owned id_lock, and preserves answered counts", async () => {
    const { header: cookie, raterId } = await createConsentedAndEligibleRater("221-115-301");
    const expectedHash = computeIdHash(TEST_ID_HASH_KEY, "metropolitan", "221-115-301");

    await postBackground(
      makeReq("/api/background", { method: "POST", cookie, body: VALID_BACKGROUND })
    );

    for (let n = 0; n <= 2; n++) {
      await getPair(makeReq(`/api/pair/${n}`, { cookie }), {
        params: Promise.resolve({ n: String(n) }),
      });
      await postResponse(
        makeReq("/api/response", {
          method: "POST",
          cookie,
          body: {
            display_order: n,
            answers: {
              stars_A: 4,
              stars_B: 2,
              preferred: "A",
              human_guess: "A",
              confidence: 3,
              familiar_with: "none",
            },
            timing: {
              ms_to_first_answer: 400,
              active_ms: 2000,
              hidden_ms: 0,
              tab_hidden_count: 0,
              answer_changes: 0,
            },
          },
        })
      );
    }

    const beforeRater = (await raterRef(raterId).get()).data()!;
    const answeredStudyCount = beforeRater.assignments.filter(
      (a) => a.type === "study" && a.answered
    ).length;
    const unansweredStudyPairs = beforeRater.assignments
      .filter((a) => a.type === "study" && !a.answered)
      .map((a) => a.pair_id!);

    await raterRef(raterId).update({
      session_started_at: timestampFromMillis(Date.now() - 3 * 3600 * 1000),
    });

    const entryRes = await getEntry(makeReq("/api/entry", { cookie }));
    expect(entryRes.status).toBe(200);
    expect((await entryRes.json()).state).toBe("expired");

    const nextPairRes = await getPair(makeReq("/api/pair/3", { cookie }), {
      params: Promise.resolve({ n: "3" }),
    });
    expect(nextPairRes.status).toBe(410);
    expect((await nextPairRes.json()).error).toBe("SESSION_EXPIRED");

    const afterRater = (await raterRef(raterId).get()).data()!;
    expect(afterRater.status).toBe("partial");
    expect((await idLockRef(expectedHash).get()).exists).toBe(false);

    const covAfter = (await coverageRef().get()).data()!;
    for (const pairId of unansweredStudyPairs) {
      expect(covAfter.pairs[pairId]!.total).toBe(0);
      expect(covAfter.pairs[pairId]!.page1).toBe(0);
    }

    const summaryAfter = (await summaryRef().get()).data()!;
    expect(summaryAfter.in_progress).toBe(0);
    expect(summaryAfter.partial).toBe(1);
    expect(summaryAfter.responses_partial).toBe(answeredStudyCount);
  });

  it("enforces WRONG_POSITION, ALREADY_ANSWERED, NO_SESSION, and STUDY_CLOSED", async () => {
    const noSess = await getSession(makeReq("/api/session"));
    expect(noSess.status).toBe(401);
    expect((await noSess.json()).error).toBe("NO_SESSION");

    const { header: cookie } = await createConsentedAndEligibleRater("221-115-401");
    await postBackground(
      makeReq("/api/background", { method: "POST", cookie, body: VALID_BACKGROUND })
    );

    const wrongGet = await getPair(makeReq("/api/pair/1", { cookie }), {
      params: Promise.resolve({ n: "1" }),
    });
    expect(wrongGet.status).toBe(409);
    expect((await wrongGet.json()).error).toBe("WRONG_POSITION");

    const wrongPost = await postResponse(
      makeReq("/api/response", {
        method: "POST",
        cookie,
        body: {
          display_order: 1,
          answers: {
            stars_A: 3,
            stars_B: 3,
            preferred: "A",
            human_guess: "A",
            confidence: 3,
            familiar_with: "none",
          },
          timing: {
            ms_to_first_answer: 100,
            active_ms: 1000,
            hidden_ms: 0,
            tab_hidden_count: 0,
            answer_changes: 0,
          },
        },
      })
    );
    expect(wrongPost.status).toBe(409);
    expect((await wrongPost.json()).error).toBe("WRONG_POSITION");

    await getPair(makeReq("/api/pair/0", { cookie }), {
      params: Promise.resolve({ n: "0" }),
    });
    const okPost = await postResponse(
      makeReq("/api/response", {
        method: "POST",
        cookie,
        body: {
          display_order: 0,
          answers: {
            stars_A: 3,
            stars_B: 4,
            preferred: "B",
            human_guess: "A",
            confidence: 3,
            familiar_with: "none",
          },
          timing: {
            ms_to_first_answer: 200,
            active_ms: 1200,
            hidden_ms: 0,
            tab_hidden_count: 0,
            answer_changes: 0,
          },
        },
      })
    );
    expect(okPost.status).toBe(200);

    const dupGet = await getPair(makeReq("/api/pair/0", { cookie }), {
      params: Promise.resolve({ n: "0" }),
    });
    expect(dupGet.status).toBe(409);
    expect((await dupGet.json()).error).toBe("ALREADY_ANSWERED");

    const dupPost = await postResponse(
      makeReq("/api/response", {
        method: "POST",
        cookie,
        body: {
          display_order: 0,
          answers: {
            stars_A: 3,
            stars_B: 4,
            preferred: "B",
            human_guess: "A",
            confidence: 3,
            familiar_with: "none",
          },
          timing: {
            ms_to_first_answer: 200,
            active_ms: 1200,
            hidden_ms: 0,
            tab_hidden_count: 0,
            answer_changes: 0,
          },
        },
      })
    );
    expect(dupPost.status).toBe(409);
    expect((await dupPost.json()).error).toBe("ALREADY_ANSWERED");

    await studyConfigRef().update({ study_open: false });
    const closedConsent = await postConsent(
      makeReq("/api/consent", { method: "POST", body: { ticks: [true, true, true, true] } })
    );
    expect(closedConsent.status).toBe(423);
    expect((await closedConsent.json()).error).toBe("STUDY_CLOSED");
  });
  it("saves a retried answer and a retried finish exactly once (idempotency keys)", async () => {
    const { header: cookie, raterId } = await createConsentedAndEligibleRater("221-115-901");
    expect(
      (await postBackground(makeReq("/api/background", { method: "POST", cookie, body: VALID_BACKGROUND })))
        .status
    ).toBe(200);

    const answerBody = (n: number, submitId: string, starsA = 3) => ({
      submit_id: submitId,
      display_order: n,
      answers: { stars_A: starsA, stars_B: 2, preferred: "A", human_guess: "B", confidence: 4, familiar_with: "none" },
      timing: { ms_since_shown: 5000, ms_to_first_answer: 800, active_ms: 4000, hidden_ms: 0, tab_hidden_count: 0, answer_changes: 0 },
    });

    for (let n = 0; n <= 13; n++) {
      const key = `retry-key-${String(n).padStart(2, "0")}`;
      const first = await postResponse(makeReq("/api/response", { method: "POST", cookie, body: answerBody(n, key) }));
      expect(first.status).toBe(200);
      const firstJson = await first.json();
      // Same key again (reply lost, double tap): same result, nothing written twice.
      const again = await postResponse(makeReq("/api/response", { method: "POST", cookie, body: answerBody(n, key, 5) }));
      expect(again.status).toBe(200);
      expect(await again.json()).toEqual(firstJson);
      // Another tab with a different key for the answered pair: still rejected.
      if (n === 5) {
        const other = await postResponse(
          makeReq("/api/response", { method: "POST", cookie, body: answerBody(n, "other-tab-key-05") })
        );
        expect(other.status).toBe(409);
      }
    }

    const respSnap = await getDb().collection("responses").where("rater_id", "==", raterId).get();
    expect(respSnap.size).toBe(13);
    // The first answer is the stored one (stars_A 3, not the retried 5).
    expect(respSnap.docs.every((d) => d.data().stars_A === 3)).toBe(true);
    const raterMid = (await raterRef(raterId).get()).data()!;
    expect(raterMid.agg.n).toBe(12);
    expect(raterMid.current_position).toBe(14);

    const fam = Object.fromEntries(getPoetNames().map((p) => [p, 2]));
    const finishBody = { submit_id: "finish-key-0001", poet_familiarity: fam, decision_reason: "Rhythm", comment: "" };
    const summaryBefore = (await summaryRef().get()).data()!;
    const f1 = await postFinish(makeReq("/api/finish", { method: "POST", cookie, body: finishBody }));
    expect(f1.status).toBe(200);
    const f2 = await postFinish(makeReq("/api/finish", { method: "POST", cookie, body: finishBody }));
    expect(f2.status).toBe(200);
    const f3 = await postFinish(
      makeReq("/api/finish", { method: "POST", cookie, body: { ...finishBody, submit_id: "another-finish-01" } })
    );
    expect(f3.status).toBe(409);
    const summaryAfter = (await summaryRef().get()).data()!;
    expect(summaryAfter.complete - summaryBefore.complete).toBe(1);
    expect(summaryAfter.responses_complete - summaryBefore.responses_complete).toBe(12);
    expect(summaryAfter.in_progress - summaryBefore.in_progress).toBe(-1);
  });

  it("assigns 20 raters who submit About you at the same moment without failures or cap overruns", async () => {
    // Pairs of 14 poems have one free slot left and are first in line for page 1
    // (page1 = 0), so simultaneous assignments compete for the same last slots.
    const pairs = getPairs();
    const openPoems = new Set(pairs.map((p) => p.poem_id).sort().slice(0, 14));
    const coveragePairs: Record<string, { page1: number; total: number }> = {};
    for (const p of pairs) {
      coveragePairs[p.pair_id] = openPoems.has(p.poem_id) ? { page1: 0, total: 5 } : { page1: 1, total: 0 };
    }
    await coverageRef().update({ pairs: coveragePairs });
    const before = (await coverageRef().get()).data()!.pairs;

    const raters = [];
    for (let i = 0; i < 20; i++) {
      raters.push(await createConsentedAndEligibleRater(`BURST-${String(i).padStart(4, "0")}`));
    }
    const results = await Promise.all(
      raters.map((r) =>
        postBackground(makeReq("/api/background", { method: "POST", cookie: r.header, body: VALID_BACKGROUND }))
      )
    );
    const statuses = results.map((r) => r.status);
    // Every request ends in an assignment or a clean "no eligible pairs left" — never a 5xx contention error.
    expect(statuses.every((st) => st === 200 || st === 500)).toBe(true);
    for (const res of results) {
      if (res.status === 500) expect((await res.json()).error).toBe("ASSIGNMENT_FAILED");
    }
    expect(statuses.filter((st) => st === 200).length).toBeGreaterThan(0);

    // Coverage equals before + a recount of the new assignments; no pair above the cap.
    const after = (await coverageRef().get()).data()!.pairs;
    const added: Record<string, { page1: number; total: number }> = {};
    for (const r of raters) {
      const doc = (await raterRef(r.raterId).get()).data()!;
      const items: StudyAssignmentItem[] = doc.assignments.map((a) => ({
        display_order: a.display_order, type: a.type, pair_id: a.pair_id, item_id: a.item_id,
        page_type: a.page_type, ai_position: a.ai_position, reserved_at: null, released_at: null,
        answered: a.answered, shown_at: null,
      }));
      if (items.length > 0) {
        expect(checkInvariants(items, getPairsByIdMap(), getDefaultConfig()).ok).toBe(true);
      }
      for (const a of doc.assignments) {
        if (a.type !== "study" || !a.pair_id) continue;
        const e = (added[a.pair_id] ??= { page1: 0, total: 0 });
        e.total += 1;
        if (a.page_type === 1) e.page1 += 1;
      }
    }
    for (const p of pairs) {
      const expTotal = before[p.pair_id]!.total + (added[p.pair_id]?.total ?? 0);
      const expPage1 = before[p.pair_id]!.page1 + (added[p.pair_id]?.page1 ?? 0);
      expect(after[p.pair_id]).toEqual({ page1: expPage1, total: expTotal });
      expect(after[p.pair_id]!.total).toBeLessThanOrEqual(6);
    }
  });
});
