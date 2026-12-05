import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { getAuth } from "firebase-admin/auth";
import {
  getDataVersion,
  getDefaultConfig,
  getModels,
  getPairs,
  getPoetNames,
} from "@/lib/data";
import {
  adminAuditCollection,
  adminRef,
  getAdminApp,
  getDbMetrics,
  raterRef,
  resetDbMetrics,
  seedInitialDocs,
  timestampFromMillis,
} from "@/lib/db";
import { UTF8_BOM } from "@/lib/export/csv";
import { POST as postConsent } from "@/app/api/consent/route";
import { POST as postEligibility } from "@/app/api/eligibility/route";
import { POST as postBackground } from "@/app/api/background/route";
import { GET as getPair } from "@/app/api/pair/[n]/route";
import { POST as postResponse } from "@/app/api/response/route";
import { POST as postFinish } from "@/app/api/finish/route";
import { GET as getEntry } from "@/app/api/entry/route";
import { DELETE as deleteAdminSession, POST as postAdminSession } from "@/app/api/admin/session/route";
import { GET as getAdminOverview } from "@/app/api/admin/overview/route";
import { GET as getAdminCoverage } from "@/app/api/admin/coverage/route";
import { GET as getAdminRaters } from "@/app/api/admin/raters/route";
import {
  DELETE as deleteAdminRater,
  GET as getAdminRaterDetail,
} from "@/app/api/admin/raters/[id]/route";
import { POST as postAdminBulkExclude } from "@/app/api/admin/raters/bulk-exclude/route";
import { POST as postAdminFlagTest } from "@/app/api/admin/raters/[id]/flag-test/route";
import { GET as getAdminResponses } from "@/app/api/admin/responses/route";
import { GET as getAdminExport } from "@/app/api/admin/export/route";
import { GET as getAdminExportStatus } from "@/app/api/admin/export/status/route";
import { POST as postAdminExpire } from "@/app/api/admin/expire/route";
import { GET as getAdminSettings, PATCH as patchAdminSettings } from "@/app/api/admin/settings/route";
import {
  DELETE as deleteAdminAdmins,
  GET as getAdminAdmins,
  POST as postAdminAdmins,
} from "@/app/api/admin/admins/route";
import { GET as getAdminAudit } from "@/app/api/admin/audit/route";

const TEST_ID_HASH_KEY =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const SUPERADMIN_EMAIL = "superadmin@example.com";

function getProjectId(): string {
  return process.env.FIREBASE_PROJECT_ID || "demo-bangla-poetry";
}

async function clearEmulators() {
  const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST;
  const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  if (!firestoreHost || !authHost) {
    throw new Error(
      "Admin integration tests require FIRESTORE_EMULATOR_HOST and FIREBASE_AUTH_EMULATOR_HOST."
    );
  }
  const projectId = getProjectId();

  const [fsRes, authRes] = await Promise.all([
    fetch(
      `http://${firestoreHost}/emulator/v1/projects/${projectId}/databases/(default)/documents`,
      { method: "DELETE" }
    ),
    fetch(`http://${authHost}/emulator/v1/projects/${projectId}/accounts`, {
      method: "DELETE",
    }),
  ]);
  if (!fsRes.ok) throw new Error(`Failed to clear Firestore emulator: ${fsRes.status}`);
  if (!authRes.ok) throw new Error(`Failed to clear Auth emulator: ${authRes.status}`);
}

async function getGoogleEmulatorIdToken(params: {
  email: string;
  emailVerified?: boolean;
  sub?: string;
}): Promise<string> {
  const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST!;
  const sub = params.sub ?? `google_sub_${params.email}`;
  const idpToken = JSON.stringify({
    sub,
    email: params.email,
    email_verified: params.emailVerified ?? true,
    name: params.email.split("@")[0],
  });
  const postBody = `id_token=${encodeURIComponent(idpToken)}&providerId=google.com`;

  const res = await fetch(
    `http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=fake-api-key`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        requestUri: "http://localhost",
        postBody,
        returnSecureToken: true,
      }),
    }
  );
  if (!res.ok) {
    throw new Error(`signInWithIdp failed: ${res.status} ${await res.text()}`);
  }
  const data = (await res.json()) as { idToken: string };
  return data.idToken;
}

async function getPasswordEmulatorIdToken(email: string): Promise<string> {
  const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST!;
  const res = await fetch(
    `http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email,
        password: "Password123!",
        returnSecureToken: true,
      }),
    }
  );
  if (!res.ok) {
    throw new Error(`signUp failed: ${res.status} ${await res.text()}`);
  }
  const data = (await res.json()) as { idToken: string };
  return data.idToken;
}

function makeReq(
  path: string,
  options: { method?: string; cookie?: string; body?: unknown } = {}
): NextRequest {
  const headers = new Headers();
  if (options.cookie) headers.set("cookie", options.cookie);
  if (options.body !== undefined) headers.set("content-type", "application/json");
  headers.set(
    "user-agent",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36"
  );
  return new NextRequest(`http://localhost:3000${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
}

function extractCookieHeader(res: Response, cookieName = "__session"): string {
  const raw = res.headers.get("set-cookie");
  if (!raw) throw new Error(`Missing Set-Cookie header for ${cookieName}`);
  const first = raw.split(";")[0]!;
  if (!first.startsWith(`${cookieName}=`)) {
    throw new Error(`Expected cookie ${cookieName}, got ${first}`);
  }
  return first;
}

async function signInAsGoogleUser(email: string): Promise<string> {
  const idToken = await getGoogleEmulatorIdToken({ email, emailVerified: true });
  const res = await postAdminSession(
    makeReq("/api/admin/session", { method: "POST", body: { idToken } })
  );
  if (res.status !== 200) {
    throw new Error(`Admin login failed for ${email}: ${res.status} ${await res.text()}`);
  }
  return extractCookieHeader(res, "__session");
}

function parseCsvRows(raw: string): string[][] {
  const text = raw.startsWith(UTF8_BOM) ? raw.slice(1) : raw;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\r" && text[i + 1] === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      i += 1;
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

async function createCompletedRater(params: {
  studentId: string;
  banglaComment?: string;
  decisionReason?: string;
}) {
  const cRes = await postConsent(
    makeReq("/api/consent", { method: "POST", body: { ticks: [true, true, true, true] } })
  );
  expect(cRes.status).toBe(201);
  const bpCookie = extractCookieHeader(cRes, "bp_session");
  const raterId = bpCookie.split("=")[1]!.split(".")[0]!;

  const eRes = await postEligibility(
    makeReq("/api/eligibility", {
      method: "POST",
      cookie: bpCookie,
      body: {
        university: "metropolitan",
        department: "cse",
        student_id: params.studentId,
      },
    })
  );
  expect(eRes.status).toBe(200);

  const bRes = await postBackground(
    makeReq("/api/background", {
      method: "POST",
      cookie: bpCookie,
      body: {
        age_band: "21-23",
        education_level: "undergraduate",
        lit_background: false,
        bangla_reading: "daily",
        poetry_reading: 3,
        poetry_writing: "sometimes",
        ai_use: "often",
        first_language: "bangla",
        gender: "no_answer",
        participated_before: "no",
      },
    })
  );
  expect(bRes.status).toBe(200);

  for (let n = 0; n <= 13; n++) {
    const pRes = await getPair(
      makeReq(`/api/pair/${n}`, { cookie: bpCookie }),
      { params: Promise.resolve({ n: String(n) }) }
    );
    expect(pRes.status).toBe(200);

    const rRes = await postResponse(
      makeReq("/api/response", {
        method: "POST",
        cookie: bpCookie,
        body: {
          display_order: n,
          answers: {
            stars_A: n === 0 ? 3 : 5,
            stars_B: n === 0 ? 3 : 2,
            preferred: "A",
            human_guess: "A",
            confidence: 4,
            familiar_with: "none",
          },
          timing: {
            ms_to_first_answer: 1000,
            active_ms: 10000,
            hidden_ms: 0,
            tab_hidden_count: 0,
            answer_changes: 0,
          },
        },
      })
    );
    expect(rRes.status).toBe(200);
  }

  const fRes = await postFinish(
    makeReq("/api/finish", {
      method: "POST",
      cookie: bpCookie,
      body: {
        poet_familiarity: {
          "Jibanananda Das": 4,
          "Michael Madhusudan Dutta": 3,
          "Sukanta Bhattacharya": 3,
          "Satyendranath Dutta": 2,
          "Jatindranath Sengupta": 2,
        },
        decision_reason: params.decisionReason ?? "কবিতার ছন্দ",
        comment: params.banglaComment ?? "ধন্যবাদ",
      },
    })
  );
  expect(fRes.status).toBe(200);
  return raterId;
}

describe("admin API integration (Firestore + Auth emulators)", () => {
  beforeAll(() => {
    process.env.ID_HASH_KEY = TEST_ID_HASH_KEY;
    process.env.SUPERADMIN_EMAIL = SUPERADMIN_EMAIL;
  });

  beforeEach(async () => {
    process.env.ID_HASH_KEY = TEST_ID_HASH_KEY;
    process.env.SUPERADMIN_EMAIL = SUPERADMIN_EMAIL;
    await clearEmulators();
    await seedInitialDocs({
      configFile: getDefaultConfig(),
      dataVersion: getDataVersion(),
      pairs: getPairs(),
      models: getModels(),
      poetNames: getPoetNames(),
      force: true,
    });
    resetDbMetrics();
  });

  it("allows Google login for superadmin & added admin; rejects unknown, unverified, and non-Google logins", async () => {
    // 1. Unknown Google account -> 403 NOT_ADMIN
    const unknownToken = await getGoogleEmulatorIdToken({
      email: "stranger@example.com",
      emailVerified: true,
    });
    const unknownRes = await postAdminSession(
      makeReq("/api/admin/session", { method: "POST", body: { idToken: unknownToken } })
    );
    expect(unknownRes.status).toBe(403);
    expect((await unknownRes.json()).error).toBe("NOT_ADMIN");

    // 2. Superadmin with unverified email -> 403 NOT_ADMIN
    const unverifiedToken = await getGoogleEmulatorIdToken({
      email: SUPERADMIN_EMAIL,
      emailVerified: false,
      sub: "unverified_superadmin",
    });
    const unverifiedRes = await postAdminSession(
      makeReq("/api/admin/session", {
        method: "POST",
        body: { idToken: unverifiedToken },
      })
    );
    expect(unverifiedRes.status).toBe(403);
    expect((await unverifiedRes.json()).error).toBe("NOT_ADMIN");

    // 3. Non-Google provider (password) for SUPERADMIN_EMAIL -> 403 NOT_ADMIN
    const passwordToken = await getPasswordEmulatorIdToken("pw-admin@example.com");
    await adminRef("pw-admin@example.com").set({
      email: "pw-admin@example.com",
      role: "admin",
      added_by: SUPERADMIN_EMAIL,
      added_at: timestampFromMillis(Date.now()),
      uid: null,
      last_login_at: null,
    });
    const pwRes = await postAdminSession(
      makeReq("/api/admin/session", { method: "POST", body: { idToken: passwordToken } })
    );
    expect(pwRes.status).toBe(403);
    expect((await pwRes.json()).error).toBe("NOT_ADMIN");

    // 4. Superadmin Google login -> 200 + __session cookie, HttpOnly, SameSite=Strict
    const superToken = await getGoogleEmulatorIdToken({
      email: SUPERADMIN_EMAIL,
      emailVerified: true,
    });
    const superRes = await postAdminSession(
      makeReq("/api/admin/session", { method: "POST", body: { idToken: superToken } })
    );
    expect(superRes.status).toBe(200);
    const superBody = await superRes.json();
    expect(superBody).toEqual({
      ok: true,
      email: SUPERADMIN_EMAIL,
      role: "superadmin",
    });
    const setCookieHeader = superRes.headers.get("set-cookie") ?? "";
    expect(setCookieHeader).toContain("__session=");
    expect(setCookieHeader.toLowerCase()).toContain("httponly");
    expect(setCookieHeader.toLowerCase()).toContain("samesite=strict");
    expect(setCookieHeader).toContain("Max-Age=28800");
    // Superadmin does not get stored in admins/{email}
    expect((await adminRef(SUPERADMIN_EMAIL).get()).exists).toBe(false);

    const superCookie = extractCookieHeader(superRes, "__session");

    // 5. Superadmin adds an admin, admin logs in, uid & last_login_at populated
    const addRes = await postAdminAdmins(
      makeReq("/api/admin/admins", {
        method: "POST",
        cookie: superCookie,
        body: { email: "  Research.Helper@Example.COM " },
      })
    );
    expect(addRes.status).toBe(201);

    const adminCookie = await signInAsGoogleUser("research.helper@example.com");
    const adminDocSnap = await adminRef("research.helper@example.com").get();
    expect(adminDocSnap.exists).toBe(true);
    expect(adminDocSnap.data()!.uid).toBeTruthy();
    expect(adminDocSnap.data()!.last_login_at).toBeTruthy();

    // Admin can read overview
    const ovRes = await getAdminOverview(
      makeReq("/api/admin/overview", { cookie: adminCookie })
    );
    expect(ovRes.status).toBe(200);
  });

  it("returns 401 without a cookie on every admin route", async () => {
    const checks: Array<Promise<Response>> = [
      getAdminOverview(makeReq("/api/admin/overview")),
      getAdminCoverage(makeReq("/api/admin/coverage")),
      getAdminRaters(makeReq("/api/admin/raters")),
      getAdminRaterDetail(makeReq("/api/admin/raters/R_aaaaaaaaaa"), {
        params: Promise.resolve({ id: "R_aaaaaaaaaa" }),
      }),
      deleteAdminRater(
        makeReq("/api/admin/raters/R_aaaaaaaaaa", {
          method: "DELETE",
          body: { confirm_rater_id: "R_aaaaaaaaaa" },
        }),
        { params: Promise.resolve({ id: "R_aaaaaaaaaa" }) }
      ),
      postAdminBulkExclude(
        makeReq("/api/admin/raters/bulk-exclude", {
          method: "POST",
          body: { raterIds: ["R_aaaaaaaaaa"], excluded: true },
        })
      ),
      postAdminFlagTest(makeReq("/api/admin/raters/R_aaaaaaaaaa/flag-test", { method: "POST" }), {
        params: Promise.resolve({ id: "R_aaaaaaaaaa" }),
      }),
      getAdminResponses(makeReq("/api/admin/responses")),
      getAdminExport(makeReq("/api/admin/export?group=complete&file=raters")),
      getAdminExportStatus(makeReq("/api/admin/export/status")),
      postAdminExpire(makeReq("/api/admin/expire", { method: "POST" })),
      getAdminSettings(makeReq("/api/admin/settings")),
      patchAdminSettings(
        makeReq("/api/admin/settings", { method: "PATCH", body: { study_open: false } })
      ),
      getAdminAdmins(makeReq("/api/admin/admins")),
      postAdminAdmins(
        makeReq("/api/admin/admins", { method: "POST", body: { email: "a@example.com" } })
      ),
      deleteAdminAdmins(
        makeReq("/api/admin/admins", { method: "DELETE", body: { email: "a@example.com" } })
      ),
      getAdminAudit(makeReq("/api/admin/audit")),
    ];

    const results = await Promise.all(checks);
    for (const res of results) {
      expect(res.status).toBe(401);
    }
  });

  it("enforces superadmin-only admin management, protects superadmin, and immediately rejects removed admin", async () => {
    const superCookie = await signInAsGoogleUser(SUPERADMIN_EMAIL);

    // Superadmin cannot be added or removed
    const addSuperRes = await postAdminAdmins(
      makeReq("/api/admin/admins", {
        method: "POST",
        cookie: superCookie,
        body: { email: SUPERADMIN_EMAIL },
      })
    );
    expect(addSuperRes.status).toBe(400);

    const delSuperRes = await deleteAdminAdmins(
      makeReq("/api/admin/admins", {
        method: "DELETE",
        cookie: superCookie,
        body: { email: SUPERADMIN_EMAIL },
      })
    );
    expect(delSuperRes.status).toBe(400);

    // Add normal admin
    const addAdminRes = await postAdminAdmins(
      makeReq("/api/admin/admins", {
        method: "POST",
        cookie: superCookie,
        body: { email: "colleague@example.com" },
      })
    );
    expect(addAdminRes.status).toBe(201);

    const adminCookie = await signInAsGoogleUser("colleague@example.com");

    // Normal admin cannot call /api/admin/admins (GET, POST, DELETE)
    const [gRes, pRes, dRes] = await Promise.all([
      getAdminAdmins(makeReq("/api/admin/admins", { cookie: adminCookie })),
      postAdminAdmins(
        makeReq("/api/admin/admins", {
          method: "POST",
          cookie: adminCookie,
          body: { email: "x@example.com" },
        })
      ),
      deleteAdminAdmins(
        makeReq("/api/admin/admins", {
          method: "DELETE",
          cookie: adminCookie,
          body: { email: "x@example.com" },
        })
      ),
    ]);
    expect(gRes.status).toBe(403);
    expect(pRes.status).toBe(403);
    expect(dRes.status).toBe(403);

    // Superadmin removes colleague
    const removeRes = await deleteAdminAdmins(
      makeReq("/api/admin/admins?email=colleague@example.com", {
        method: "DELETE",
        cookie: superCookie,
      })
    );
    expect(removeRes.status).toBe(200);

    // Removed admin is rejected on the very next request with existing cookie
    // (401 from revoked refresh tokens or 403 from allowlist miss — both reject access).
    const nextRes = await getAdminOverview(
      makeReq("/api/admin/overview", { cookie: adminCookie })
    );
    expect([401, 403]).toContain(nextRes.status);

    // Re-logging in as removed colleague also fails with 403 NOT_ADMIN
    const reloginToken = await getGoogleEmulatorIdToken({
      email: "colleague@example.com",
      emailVerified: true,
    });
    const reloginRes = await postAdminSession(
      makeReq("/api/admin/session", { method: "POST", body: { idToken: reloginToken } })
    );
    expect(reloginRes.status).toBe(403);
    expect((await reloginRes.json()).error).toBe("NOT_ADMIN");

    // Verify user's tokensValidAfterTime was revoked in Auth emulator
    const userRecord = await getAuth(getAdminApp()).getUserByEmail("colleague@example.com");
    expect(userRecord.tokensValidAfterTime).toBeTruthy();
  });

  it("enforces Firestore read budgets (overview = 2 reads, coverage = 1 read) and settings/audit/raters endpoints", async () => {
    const superCookie = await signInAsGoogleUser(SUPERADMIN_EMAIL);

    resetDbMetrics();
    const ovRes = await getAdminOverview(
      makeReq("/api/admin/overview", { cookie: superCookie })
    );
    expect(ovRes.status).toBe(200);
    expect(getDbMetrics().reads).toBe(2);
    const ovBody = await ovRes.json();
    expect(ovBody.data_is_demo).toBe(true);
    expect(ovBody.by_llm_type_preview.note).toMatch(/preview/i);

    resetDbMetrics();
    const covRes = await getAdminCoverage(
      makeReq("/api/admin/coverage", { cookie: superCookie })
    );
    expect(covRes.status).toBe(200);
    expect(getDbMetrics().reads).toBe(1);
    const covBody = await covRes.json();
    expect(covBody.cells).toHaveLength(400);
    expect(covBody.totals.pairs_present).toBe(getPairs().length);

    // Toggle study_open via PATCH /api/admin/settings
    const patchRes = await patchAdminSettings(
      makeReq("/api/admin/settings", {
        method: "PATCH",
        cookie: superCookie,
        body: { study_open: false },
      })
    );
    expect(patchRes.status).toBe(200);
    expect((await patchRes.json()).config.study_open).toBe(false);

    const entryRes = await getEntry(makeReq("/api/entry"));
    expect((await entryRes.json()).state).toBe("closed");

    // Re-open study
    await patchAdminSettings(
      makeReq("/api/admin/settings", {
        method: "PATCH",
        cookie: superCookie,
        body: { study_open: true },
      })
    );

    // Logout clears cookie and logs audit
    const logoutRes = await deleteAdminSession(
      makeReq("/api/admin/session", { method: "DELETE", cookie: superCookie })
    );
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.headers.get("set-cookie")).toContain("Max-Age=0");

    const auditSnap = await adminAuditCollection().get();
    const actions = auditSnap.docs.map((d) => d.data().action);
    expect(actions).toContain("login");
    expect(actions).toContain("set_study_open");
    expect(actions).toContain("logout");
  });

  it("exports complete/partial/all CSVs with BOM, Bangla round-trip, derived fields, expiry release, and excludeTest", async () => {
    const superCookie = await signInAsGoogleUser(SUPERADMIN_EMAIL);

    // 1. Complete rater (normal) with Bangla feedback
    const completeId = await createCompletedRater({
      studentId: "221115001",
      decisionReason: "শব্দের ব্যবহার ও ছন্দ",
      banglaComment: "দারুণ কবিতা",
    });

    // 2. Complete rater flagged as test
    const testRaterId = await createCompletedRater({
      studentId: "221115002",
      decisionReason: "test run",
      banglaComment: "test",
    });
    const flagRes = await postAdminFlagTest(
      makeReq(`/api/admin/raters/${testRaterId}/flag-test`, {
        method: "POST",
        cookie: superCookie,
      }),
      { params: Promise.resolve({ id: testRaterId }) }
    );
    expect(flagRes.status).toBe(200);
    expect((await flagRes.json()).flags).toContain("test");

    // 3. Expired in_progress rater (older than 2 hours) -> export should release to partial
    const expiredConsent = await postConsent(
      makeReq("/api/consent", { method: "POST", body: { ticks: [true, true, true, true] } })
    );
    const expiredCookie = extractCookieHeader(expiredConsent, "bp_session");
    const expiredId = expiredCookie.split("=")[1]!.split(".")[0]!;
    await raterRef(expiredId).update({
      session_started_at: timestampFromMillis(Date.now() - 3 * 3600 * 1000),
    });

    // 4. Active in_progress rater -> must stay in_progress and be excluded from complete & partial
    const activeConsent = await postConsent(
      makeReq("/api/consent", { method: "POST", body: { ticks: [true, true, true, true] } })
    );
    const activeCookie = extractCookieHeader(activeConsent, "bp_session");
    const activeId = activeCookie.split("=")[1]!.split(".")[0]!;

    // Verify detail endpoint hides session_token_hash & id_hash, includes assignments & responses
    const detailRes = await getAdminRaterDetail(
      makeReq(`/api/admin/raters/${completeId}`, { cookie: superCookie }),
      { params: Promise.resolve({ id: completeId }) }
    );
    expect(detailRes.status).toBe(200);
    const detailJson = await detailRes.json();
    expect(detailJson.rater.session_token_hash).toBeUndefined();
    expect(detailJson.rater.id_hash).toBeUndefined();
    expect(detailJson.rater.assignments).toHaveLength(14);
    expect(detailJson.responses).toHaveLength(13);

    // Export complete raters (without excludeTest -> 2 raters)
    const expCompleteRes = await getAdminExport(
      makeReq("/api/admin/export?group=complete&file=raters", { cookie: superCookie })
    );
    expect(expCompleteRes.status).toBe(200);
    expect(expCompleteRes.headers.get("content-disposition")).toContain(
      'filename="raters_complete.csv"'
    );
    const expCompleteBytes = new Uint8Array(await expCompleteRes.arrayBuffer());
    expect(Array.from(expCompleteBytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    const expCompleteText = new TextDecoder("utf-8", { ignoreBOM: true }).decode(
      expCompleteBytes
    );
    expect(expCompleteText.startsWith(UTF8_BOM)).toBe(true);
    expect(expCompleteText.includes("\r\n")).toBe(true);
    expect(expCompleteText).not.toContain("session_token_hash");
    expect(expCompleteText).not.toContain("id_hash");

    const completeRows = parseCsvRows(expCompleteText);
    const cHeaders = completeRows[0]!;
    expect(cHeaders).toContain("university");
    expect(cHeaders).toContain("department");
    expect(completeRows.length).toBe(3); // header + 2 complete raters
    const normalRow = completeRows.find((r) => r[cHeaders.indexOf("rater_id")] === completeId)!;
    expect(normalRow[cHeaders.indexOf("decision_reason")]).toBe("শব্দের ব্যবহার ও ছন্দ");
    expect(normalRow[cHeaders.indexOf("comment")]).toBe("দারুণ কবিতা");

    // After export ran expiry, export/status should show exactly 1 active in_progress rater
    const statusRes = await getAdminExportStatus(
      makeReq("/api/admin/export/status", { cookie: superCookie })
    );
    expect((await statusRes.json()).in_progress_count).toBe(1);

    // Export complete raters with excludeTest=1 -> only 1 rater (completeId)
    const expExclRes = await getAdminExport(
      makeReq("/api/admin/export?group=complete&file=raters&excludeTest=1", {
        cookie: superCookie,
      })
    );
    const exclRows = parseCsvRows(await expExclRes.text());
    expect(exclRows.length).toBe(2);
    expect(exclRows[1]![cHeaders.indexOf("rater_id")]).toBe(completeId);

    // Export partial raters -> only expiredId (not completeId, not activeId)
    const expPartialRes = await getAdminExport(
      makeReq("/api/admin/export?group=partial&file=raters", { cookie: superCookie })
    );
    const partialRows = parseCsvRows(await expPartialRes.text());
    expect(partialRows.length).toBe(2);
    expect(partialRows[1]![cHeaders.indexOf("rater_id")]).toBe(expiredId);

    // Export complete responses with excludeTest=1 -> 13 rows for completeId, check derived cols
    const expRespRes = await getAdminExport(
      makeReq("/api/admin/export?group=complete&file=responses&excludeTest=1", {
        cookie: superCookie,
      })
    );
    const respRows = parseCsvRows(await expRespRes.text());
    const rHeaders = respRows[0]!;
    expect(respRows.length).toBe(14); // header + 13 responses

    const attnRow = respRows
      .slice(1)
      .find((r) => r[rHeaders.indexOf("is_attention_check")] === "true")!;
    expect(attnRow[rHeaders.indexOf("correct")]).toBe("");
    expect(attnRow[rHeaders.indexOf("rating_gap")]).toBe("");

    const studyRow = respRows
      .slice(1)
      .find((r) => r[rHeaders.indexOf("is_attention_check")] === "false")!;
    const aiPos = studyRow[rHeaders.indexOf("ai_position")];
    // stars_A = 5, stars_B = 2, human_guess = "A"
    if (aiPos === "A") {
      expect(studyRow[rHeaders.indexOf("correct")]).toBe("0");
      expect(studyRow[rHeaders.indexOf("rating_gap")]).toBe("3");
    } else {
      expect(studyRow[rHeaders.indexOf("correct")]).toBe("1");
      expect(studyRow[rHeaders.indexOf("rating_gap")]).toBe("-3");
    }
    expect(studyRow[rHeaders.indexOf("tie")]).toBe("0");
    expect(studyRow[rHeaders.indexOf("rater_status")]).toBe("complete");

    // All raters export includes activeId as well (4 raters total)
    const expAllRes = await getAdminExport(
      makeReq("/api/admin/export?group=all&file=raters", { cookie: superCookie })
    );
    const allRows = parseCsvRows(await expAllRes.text());
    expect(allRows.length).toBe(5);
    expect(allRows.some((r) => r[cHeaders.indexOf("rater_id")] === activeId)).toBe(true);

    // Assignments and coverage CSVs + paginated raters/responses/audit
    const [assignRes, covCsvRes, ratersListRes, respListRes, auditListRes] =
      await Promise.all([
        getAdminExport(
          makeReq("/api/admin/export?file=assignments&excludeTest=1", { cookie: superCookie })
        ),
        getAdminExport(makeReq("/api/admin/export?file=coverage", { cookie: superCookie })),
        getAdminRaters(makeReq("/api/admin/raters?status=complete", { cookie: superCookie })),
        getAdminResponses(makeReq("/api/admin/responses?attention=true", { cookie: superCookie })),
        getAdminAudit(makeReq("/api/admin/audit", { cookie: superCookie })),
      ]);

    expect(assignRes.status).toBe(200);
    expect(covCsvRes.status).toBe(200);
    expect((await ratersListRes.json()).items).toHaveLength(2);
    expect((await respListRes.json()).items).toHaveLength(2);
    expect((await auditListRes.json()).items.length).toBeGreaterThanOrEqual(5);

    // Bulk exclude/restore + superadmin-only permanent delete
    const adminCookie = await signInAsGoogleUser("helper-ops@example.com").catch(async () => {
      await postAdminAdmins(
        makeReq("/api/admin/admins", {
          method: "POST",
          cookie: superCookie,
          body: { email: "helper-ops@example.com" },
        })
      );
      return signInAsGoogleUser("helper-ops@example.com");
    });

    // Normal admin can bulk-exclude and bulk-restore
    const bulkExRes = await postAdminBulkExclude(
      makeReq("/api/admin/raters/bulk-exclude", {
        method: "POST",
        cookie: adminCookie,
        body: { raterIds: [completeId], excluded: true },
      })
    );
    expect(bulkExRes.status).toBe(200);
    expect((await raterRef(completeId).get()).data()!.flags).toContain("test");

    const bulkRestoreRes = await postAdminBulkExclude(
      makeReq("/api/admin/raters/bulk-exclude", {
        method: "POST",
        cookie: adminCookie,
        body: { raterIds: [completeId], excluded: false },
      })
    );
    expect(bulkRestoreRes.status).toBe(200);
    expect((await raterRef(completeId).get()).data()!.flags).not.toContain("test");

    // Normal admin cannot delete permanently (403)
    const normalDelRes = await deleteAdminRater(
      makeReq(`/api/admin/raters/${testRaterId}`, {
        method: "DELETE",
        cookie: adminCookie,
        body: { confirm_rater_id: testRaterId },
      }),
      { params: Promise.resolve({ id: testRaterId }) }
    );
    expect(normalDelRes.status).toBe(403);

    // Wrong confirmation ID rejected (400)
    const wrongConfRes = await deleteAdminRater(
      makeReq(`/api/admin/raters/${testRaterId}`, {
        method: "DELETE",
        cookie: superCookie,
        body: { confirm_rater_id: "R_wrong" },
      }),
      { params: Promise.resolve({ id: testRaterId }) }
    );
    expect(wrongConfRes.status).toBe(400);

    // Superadmin permanently deletes testRaterId -> rater + responses deleted, summary rebuilt
    const delRes = await deleteAdminRater(
      makeReq(`/api/admin/raters/${testRaterId}`, {
        method: "DELETE",
        cookie: superCookie,
        body: { confirm_rater_id: testRaterId },
      }),
      { params: Promise.resolve({ id: testRaterId }) }
    );
    expect(delRes.status).toBe(200);
    expect((await delRes.json()).deleted_responses).toBe(13);
    expect((await raterRef(testRaterId).get()).exists).toBe(false);

    const ovAfterDel = await (
      await getAdminOverview(makeReq("/api/admin/overview", { cookie: superCookie }))
    ).json();
    expect(ovAfterDel.counts.complete).toBe(1);
    expect(ovAfterDel.counts.responses_complete).toBe(12);
  });
});
