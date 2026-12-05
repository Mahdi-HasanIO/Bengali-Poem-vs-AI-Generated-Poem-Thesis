import "server-only";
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
  getDbMetrics,
  ratersCollection,
  resetDbMetrics,
  seedInitialDocs,
  studyConfigRef,
  summaryRef,
} from "@/lib/db";
import { checkGlobalInvariants, checkInvariants } from "@/lib/study/invariants";
import { createSeededRng } from "@/lib/study/rng";
import type { StudyAssignmentItem } from "@/lib/study/assign";
import { POST as postConsent } from "@/app/api/consent/route";
import { POST as postEligibility } from "@/app/api/eligibility/route";
import { POST as postBackground } from "@/app/api/background/route";
import { GET as getSession } from "@/app/api/session/route";
import { GET as getPair } from "@/app/api/pair/[n]/route";
import { POST as postResponse } from "@/app/api/response/route";
import { POST as postFinish } from "@/app/api/finish/route";

const SIM_ID_HASH_KEY =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

function parseArgs(argv: string[]) {
  let raters = 150;
  let dropout = 0.08;
  let duplicateRate = 0.05;
  let seed = 1;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--raters" && argv[i + 1]) {
      raters = Number(argv[++i]);
    } else if (arg === "--dropout" && argv[i + 1]) {
      dropout = Number(argv[++i]);
    } else if (arg === "--duplicate-rate" && argv[i + 1]) {
      duplicateRate = Number(argv[++i]);
    } else if (arg === "--seed" && argv[i + 1]) {
      seed = Number(argv[++i]);
    }
  }
  return { raters, dropout, duplicateRate, seed };
}

async function clearEmulatorDatabase() {
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  if (!host) throw new Error("FIRESTORE_EMULATOR_HOST must be set.");
  const projectId = process.env.FIREBASE_PROJECT_ID || "demo-bangla-poetry";
  const url = `http://${host}/emulator/v1/projects/${projectId}/databases/(default)/documents`;
  const res = await fetch(url, { method: "DELETE" });
  if (!res.ok) {
    throw new Error(`Failed to clear Firestore emulator: ${res.status} ${await res.text()}`);
  }
}

function makeRequest(
  path: string,
  options: { method?: string; cookie?: string; body?: unknown } = {}
): NextRequest {
  const headers = new Headers();
  if (options.cookie) headers.set("cookie", options.cookie);
  if (options.body !== undefined) headers.set("content-type", "application/json");
  headers.set(
    "user-agent",
    "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36"
  );
  return new NextRequest(`http://localhost:3000${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
}

function extractBpCookie(res: Response): string {
  const setCookie = res.headers.get("set-cookie");
  if (!setCookie) throw new Error("Missing Set-Cookie header from /api/consent");
  return setCookie.split(";")[0]!;
}

async function snapshotCoverageStats(totalPairsCount: number) {
  const snap = await coverageRef().get();
  const pairs = snap.data()?.pairs ?? {};
  let page1Covered = 0;
  let minTotal = Infinity;
  let maxTotal = 0;
  let sumTotal = 0;

  for (const entry of Object.values(pairs)) {
    if (entry.page1 >= 1) page1Covered += 1;
    if (entry.total < minTotal) minTotal = entry.total;
    if (entry.total > maxTotal) maxTotal = entry.total;
    sumTotal += entry.total;
  }

  return {
    page1Covered,
    page1Pct: ((page1Covered / totalPairsCount) * 100).toFixed(1),
    minTotal: minTotal === Infinity ? 0 : minTotal,
    meanTotal: (sumTotal / totalPairsCount).toFixed(2),
    maxTotal,
  };
}

async function main() {
  if (!process.env.FIRESTORE_EMULATOR_HOST) {
    console.error("Refusing to run simulate: FIRESTORE_EMULATOR_HOST is not set.");
    process.exit(1);
  }
  if (!process.env.ID_HASH_KEY) {
    process.env.ID_HASH_KEY = SIM_ID_HASH_KEY;
  }

  const { raters: totalRaters, dropout, duplicateRate, seed } = parseArgs(
    process.argv.slice(2)
  );
  const rng = createSeededRng(seed);

  await clearEmulatorDatabase();
  const pairs = getPairs();
  const pairsById = getPairsByIdMap();
  const poetNames = getPoetNames();
  const defaultConfig = getDefaultConfig();

  await seedInitialDocs({
    configFile: defaultConfig,
    dataVersion: getDataVersion(),
    pairs,
    models: getModels(),
    poetNames,
    force: true,
  });

  getDb();
  const configSnap = await studyConfigRef().get();
  const studyConfig = configSnap.data()!;

  resetDbMetrics();

  const checkpoints = new Set([100, 130, 150]);
  const checkpointReports: Record<number, Awaited<ReturnType<typeof snapshotCoverageStats>>> = {};
  const usedIds: Array<{ university: string; student_id: string }> = [];
  let completedCount = 0;
  let droppedCount = 0;
  let blockedCount = 0;

  for (let idx = 1; idx <= totalRaters; idx++) {
    // 1. Consent
    const consentRes = await postConsent(
      makeRequest("/api/consent", {
        method: "POST",
        body: { ticks: [true, true, true, true] },
      })
    );
    if (consentRes.status !== 201) {
      throw new Error(`Consent failed at rater ${idx}: ${consentRes.status}`);
    }
    const cookie = extractBpCookie(consentRes);

    // 2. Eligibility (with duplicate-rate retries against already-used synthetic IDs)
    const tryDuplicate = usedIds.length > 0 && rng() < duplicateRate;
    if (tryDuplicate) {
      const target = usedIds[Math.floor(rng() * usedIds.length)]!;
      const dupRes = await postEligibility(
        makeRequest("/api/eligibility", {
          method: "POST",
          cookie,
          body: {
            university: target.university,
            department: "cse",
            student_id: target.student_id,
          },
        })
      );
      if (dupRes.status !== 409) {
        throw new Error(`Expected 409 ID_ALREADY_USED at rater ${idx}, got ${dupRes.status}`);
      }
      blockedCount += 1;
      if (checkpoints.has(idx)) {
        checkpointReports[idx] = await snapshotCoverageStats(pairs.length);
      }
      continue;
    }

    const syntheticId = `SIM-${String(idx).padStart(5, "0")}`;
    const eligRes = await postEligibility(
      makeRequest("/api/eligibility", {
        method: "POST",
        cookie,
        body: {
          university: "metropolitan",
          department: "cse",
          student_id: syntheticId,
        },
      })
    );
    if (eligRes.status !== 200) {
      throw new Error(`Eligibility failed at rater ${idx}: ${eligRes.status}`);
    }
    usedIds.push({ university: "metropolitan", student_id: syntheticId });

    // 3. Background
    const bgRes = await postBackground(
      makeRequest("/api/background", {
        method: "POST",
        cookie,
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
    if (bgRes.status !== 200) {
      throw new Error(`Background failed at rater ${idx}: ${bgRes.status}`);
    }

    // 4. Session
    const sessRes = await getSession(makeRequest("/api/session", { cookie }));
    if (sessRes.status !== 200) {
      throw new Error(`Session failed at rater ${idx}: ${sessRes.status}`);
    }

    const willDropOut = rng() < dropout;
    const stopAfter = willDropOut ? Math.floor(rng() * 14) : 14;
    if (willDropOut) droppedCount += 1;

    for (let n = 0; n < stopAfter; n++) {
      const pairRes = await getPair(makeRequest(`/api/pair/${n}`, { cookie }), {
        params: Promise.resolve({ n: String(n) }),
      });
      if (pairRes.status !== 200) {
        throw new Error(`GET /api/pair/${n} failed at rater ${idx}: ${pairRes.status}`);
      }

      const starsA = 1 + Math.floor(rng() * 5);
      const starsB = 1 + Math.floor(rng() * 5);
      const preferred = rng() < 0.5 ? "A" : "B";
      const humanGuess = rng() < 0.5 ? "A" : "B";
      const respRes = await postResponse(
        makeRequest("/api/response", {
          method: "POST",
          cookie,
          body: {
            display_order: n,
            answers: {
              stars_A: starsA,
              stars_B: starsB,
              preferred,
              human_guess: humanGuess,
              confidence: 1 + Math.floor(rng() * 5),
              familiar_with: "none",
            },
            timing: {
              ms_to_first_answer: 1200,
              active_ms: 4500,
              hidden_ms: 0,
              tab_hidden_count: 0,
              answer_changes: 1,
            },
          },
        })
      );
      if (respRes.status !== 200) {
        throw new Error(`POST /api/response failed at rater ${idx} n=${n}: ${respRes.status}`);
      }
    }

    if (!willDropOut) {
      const fam: Record<string, number> = {};
      for (const poet of poetNames) {
        fam[poet] = 1 + Math.floor(rng() * 5);
      }
      const finishRes = await postFinish(
        makeRequest("/api/finish", {
          method: "POST",
          cookie,
          body: {
            poet_familiarity: fam,
            decision_reason: "Rhythm and imagery",
            comment: "",
          },
        })
      );
      if (finishRes.status !== 200) {
        throw new Error(`POST /api/finish failed at rater ${idx}: ${finishRes.status}`);
      }
      completedCount += 1;
    }

    if (checkpoints.has(idx)) {
      checkpointReports[idx] = await snapshotCoverageStats(pairs.length);
    }
  }

  const metricsBeforeAudit = getDbMetrics();

  const allRatersSnap = await ratersCollection().get();
  const coverageSnap = await coverageRef().get();
  const summarySnap = await summaryRef().get();
  const coverageMap = coverageSnap.data()?.pairs ?? {};

  let perRaterInvariantFailures = 0;
  const assignedRaters: Array<{ assignments: StudyAssignmentItem[] }> = [];

  for (const doc of allRatersSnap.docs) {
    const r = doc.data();
    if (r.assignments.length === 0) continue;
    const pureItems: StudyAssignmentItem[] = r.assignments.map((a) => ({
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
    assignedRaters.push({ assignments: pureItems });
    const inv = checkInvariants(pureItems, pairsById, studyConfig);
    if (!inv.ok) {
      perRaterInvariantFailures += 1;
      console.error(`Rater ${doc.id} failed invariants:`, inv.errors);
    }
  }

  const globalInv = checkGlobalInvariants(assignedRaters, coverageMap, studyConfig);
  const finalStats = await snapshotCoverageStats(pairs.length);
  const summaryBlocked = summarySnap.data()?.blocked_duplicate_id ?? 0;

  console.log("\n=== Simulation Report ===");
  console.log(
    `Raters simulated: ${totalRaters} (complete: ${completedCount}, dropout: ${droppedCount}, blocked_duplicate_id: ${blockedCount} [${((blockedCount / totalRaters) * 100).toFixed(1)}%], summary_blocked: ${summaryBlocked}, dropoutRate: ${dropout}, duplicateRate: ${duplicateRate}, seed: ${seed})`
  );
  for (const cp of [100, 130, 150]) {
    if (checkpointReports[cp]) {
      const c = checkpointReports[cp]!;
      console.log(`Page-1 coverage at ${cp} raters: ${c.page1Covered}/${pairs.length} (${c.page1Pct}%)`);
    }
  }
  console.log(
    `Ratings per pair (total): min=${finalStats.minTotal}, mean=${finalStats.meanTotal}, max=${finalStats.maxTotal} (cap=${studyConfig.cap_per_pair})`
  );
  console.log(`Per-rater invariants: ${perRaterInvariantFailures === 0 ? "PASS" : `FAIL (${perRaterInvariantFailures})`}`);
  console.log(`Global invariants: ${globalInv.ok ? "PASS" : `FAIL (${globalInv.errors.join("; ")})`}`);
  console.log(
    `Firestore reads/writes per rater: reads=${(metricsBeforeAudit.reads / totalRaters).toFixed(1)}, writes=${(metricsBeforeAudit.writes / totalRaters).toFixed(1)} (total reads=${metricsBeforeAudit.reads}, total writes=${metricsBeforeAudit.writes})`
  );

  if (
    perRaterInvariantFailures > 0 ||
    !globalInv.ok ||
    finalStats.maxTotal > studyConfig.cap_per_pair ||
    summaryBlocked !== blockedCount
  ) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Simulation failed:", err);
  process.exit(1);
});
