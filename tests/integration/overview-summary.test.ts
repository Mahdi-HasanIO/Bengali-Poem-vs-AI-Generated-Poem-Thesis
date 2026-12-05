import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import {
  computeSummaryFromFirestore,
  getDbMetrics,
  ratersCollection,
  rebuildSummaryFromFirestore,
  resetDbMetrics,
  summaryRef,
} from "@/lib/db";
import { POST as postAdminSession } from "@/app/api/admin/session/route";
import { GET as getAdminOverview } from "@/app/api/admin/overview/route";
import { GET as getAdminQuestion } from "@/app/api/admin/question/route";
import { GET as getAdminIndividual } from "@/app/api/admin/individual/route";
import { runSimulation } from "../../scripts/simulate";

const TEST_ID_HASH_KEY =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const SUPERADMIN_EMAIL = "superadmin@example.com";

function getProjectId(): string {
  return process.env.FIREBASE_PROJECT_ID || "demo-bangla-poetry";
}

async function clearAuthEmulator() {
  const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  if (!authHost) throw new Error("FIREBASE_AUTH_EMULATOR_HOST not set");
  const res = await fetch(
    `http://${authHost}/emulator/v1/projects/${getProjectId()}/accounts`,
    { method: "DELETE" }
  );
  if (!res.ok) throw new Error(`Failed to clear Auth emulator: ${res.status}`);
}

async function signInAsSuperadmin(): Promise<string> {
  const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST!;
  const idpToken = JSON.stringify({
    sub: `google_sub_${SUPERADMIN_EMAIL}`,
    email: SUPERADMIN_EMAIL,
    email_verified: true,
    name: "superadmin",
  });
  const tokenRes = await fetch(
    `http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=fake-api-key`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        requestUri: "http://localhost",
        postBody: `id_token=${encodeURIComponent(idpToken)}&providerId=google.com`,
        returnSecureToken: true,
      }),
    }
  );
  const { idToken } = (await tokenRes.json()) as { idToken: string };
  const sessRes = await postAdminSession(
    new NextRequest("http://localhost:3000/api/admin/session", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ idToken }),
    })
  );
  expect(sessRes.status).toBe(200);
  return sessRes.headers.get("set-cookie")!.split(";")[0]!;
}

function makeAdminReq(path: string, cookie: string): NextRequest {
  return new NextRequest(`http://localhost:3000${path}`, {
    method: "GET",
    headers: { cookie },
  });
}

describe("Sprint 5 overview summary, rebuild parity, and pagination (Firestore emulator)", () => {
  beforeAll(() => {
    process.env.ID_HASH_KEY = TEST_ID_HASH_KEY;
    process.env.SUPERADMIN_EMAIL = SUPERADMIN_EMAIL;
  });

  beforeEach(async () => {
    process.env.ID_HASH_KEY = TEST_ID_HASH_KEY;
    process.env.SUPERADMIN_EMAIL = SUPERADMIN_EMAIL;
    await clearAuthEmulator();
  });

  it("matches full collection recount after 150-rater simulation, opens in 2 reads, matches rebuild-summary, and paginates Question & Individual cleanly", async () => {
    const simResult = await runSimulation({
      raters: 150,
      dropout: 0.08,
      duplicateRate: 0.05,
      seed: 1,
      quiet: true,
    });
    expect(simResult.ok).toBe(true);

    const adminCookie = await signInAsSuperadmin();

    // 1. Overview read budget must be exactly 2 reads (config/study + counters/summary)
    resetDbMetrics();
    const ovRes = await getAdminOverview(makeAdminReq("/api/admin/overview", adminCookie));
    expect(ovRes.status).toBe(200);
    expect(getDbMetrics().reads).toBe(2);
    const ovBody = await ovRes.json();

    // 2. Every Summary number equals a full recount from raters and responses collections
    const recount = await computeSummaryFromFirestore();

    expect(ovBody.counts).toEqual({
      in_progress: recount.in_progress,
      complete: recount.complete,
      partial: recount.partial,
      attention_failed: recount.attention_failed,
      flagged_participated_before: recount.flagged_participated_before,
      blocked_duplicate_id: recount.blocked_duplicate_id,
      responses_complete: recount.responses_complete,
      responses_partial: recount.responses_partial,
    });
    expect(ovBody.by_llm).toEqual(recount.by_llm);
    expect(ovBody.by_poet).toEqual(recount.by_poet);
    expect(ovBody.summary_distributions).toEqual({
      answers: recount.answers,
      poetry_reading: recount.poetry_reading,
      poet_familiarity: recount.poet_familiarity,
      stars_ai_dist: recount.stars_ai_dist,
      stars_real_dist: recount.stars_real_dist,
      confidence_dist: recount.confidence_dist,
      preferred_ai: recount.preferred_ai,
      familiar_with: recount.familiar_with,
      free_text_counts: recount.free_text_counts,
      recent_decision_reasons: recount.recent_decision_reasons,
      recent_comments: recount.recent_comments,
    });

    for (const llmType of ["Bangla-specific", "Multilingual"] as const) {
      const expStats = recount.by_llm_type[llmType];
      expect(ovBody.by_llm_type_preview[llmType].n).toBe(expStats.n);
      expect(ovBody.by_llm_type_preview[llmType].mean_stars_ai).toBeCloseTo(
        expStats.stars_ai_sum / expStats.n,
        6
      );
      expect(ovBody.by_llm_type_preview[llmType].mean_stars_real).toBeCloseTo(
        expStats.stars_real_sum / expStats.n,
        6
      );
      expect(ovBody.by_llm_type_preview[llmType].share_human_guess_correct).toBeCloseTo(
        expStats.correct / expStats.n,
        6
      );
    }

    // 3. rebuild-summary produces exact parity with incremental counters/summary
    const beforeRebuild = (await summaryRef().get()).data()!;
    const afterRebuild = await rebuildSummaryFromFirestore();
    const { updated_at: _bTs, ...beforeData } = beforeRebuild;
    const { updated_at: _aTs, ...afterData } = afterRebuild;
    void _bTs;
    void _aTs;
    expect(afterData).toEqual(beforeData);

    // 4. Question tab pagination returns every complete rater exactly once (20 per page)
    const completeSnap = await ratersCollection().where("status", "==", "complete").get();
    const expectedCompleteIds = new Set(completeSnap.docs.map((d) => d.id));
    expect(expectedCompleteIds.size).toBe(recount.complete);

    const seenIds: string[] = [];
    let cursor: string | null = null;
    while (true) {
      const qs = new URLSearchParams({ q: "university" });
      if (cursor) qs.set("cursor", cursor);
      const qRes = await getAdminQuestion(
        makeAdminReq(`/api/admin/question?${qs.toString()}`, adminCookie)
      );
      expect(qRes.status).toBe(200);
      const qBody = await qRes.json();
      expect(JSON.stringify(qBody)).not.toContain("id_hash");
      expect(JSON.stringify(qBody)).not.toContain("session_token_hash");
      expect(qBody.items.length).toBeLessThanOrEqual(20);
      for (const item of qBody.items) {
        seenIds.push(item.rater_id);
      }
      if (!qBody.has_more || !qBody.next_cursor) break;
      cursor = qBody.next_cursor;
    }

    expect(seenIds.length).toBe(expectedCompleteIds.size);
    expect(new Set(seenIds)).toEqual(expectedCompleteIds);

    // 5. Individual tab stepping (first -> next -> prev) reads 1 rater + its responses per step
    const step1Res = await getAdminIndividual(makeAdminReq("/api/admin/individual", adminCookie));
    expect(step1Res.status).toBe(200);
    const step1 = await step1Res.json();
    expect(step1.rater).toBeTruthy();
    expect(step1.rater.id_hash).toBeUndefined();
    expect(step1.rater.session_token_hash).toBeUndefined();
    expect(step1.responses).toHaveLength(13);

    const step2Res = await getAdminIndividual(
      makeAdminReq(`/api/admin/individual?cursor=${step1.rater.rater_id}&dir=next`, adminCookie)
    );
    expect(step2Res.status).toBe(200);
    const step2 = await step2Res.json();
    expect(step2.rater.rater_id).not.toBe(step1.rater.rater_id);
    expect(step2.responses).toHaveLength(13);

    const stepBackRes = await getAdminIndividual(
      makeAdminReq(`/api/admin/individual?cursor=${step2.rater.rater_id}&dir=prev`, adminCookie)
    );
    expect(stepBackRes.status).toBe(200);
    const stepBack = await stepBackRes.json();
    expect(stepBack.rater.rater_id).toBe(step1.rater.rater_id);
  }, 120000);
});
