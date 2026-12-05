/**
 * Performance driver: walks the real browser flow (pages + API calls) against a
 * running `next start` server that uses the Firestore EMULATOR, and reports per
 * participant Firestore reads / writes / transactions (via the emulator-only
 * /api/debug/metrics endpoint), per-step latency p50 / p95, and page weight.
 *
 * Run through `npm run perf` (see package.json). Refuses to run unless
 * FIRESTORE_EMULATOR_HOST is set and the target is localhost.
 *
 *   --raters N        participants (default 20)
 *   --concurrency C   participants started at the same moment per wave (default 1)
 *   --base URL        default http://127.0.0.1:3100
 *   --weight          also measure page weight of /, /consent, /eligibility, /pair/1
 */
import { gzipSync } from "node:zlib";
import {
  getDataVersion,
  getDefaultConfig,
  getModels,
  getPairs,
  getPoetNames,
} from "@/lib/data";
import { seedInitialDocs } from "@/lib/db";

type Metrics = {
  reads: number;
  writes: number;
  transactions: number;
  txAttempts: number;
  txFailures: number;
};

function parseArgs(argv: string[]) {
  const out = { raters: 20, concurrency: 1, base: "http://127.0.0.1:3100", weight: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--raters") out.raters = Number(argv[++i]);
    else if (a === "--concurrency") out.concurrency = Number(argv[++i]);
    else if (a === "--base") out.base = String(argv[++i]);
    else if (a === "--weight") out.weight = true;
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));

if (!process.env.FIRESTORE_EMULATOR_HOST) {
  throw new Error("Refusing to run: FIRESTORE_EMULATOR_HOST is not set (emulator only).");
}
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(args.base)) {
  throw new Error("Refusing to run: --base must be a localhost URL.");
}

const timings = new Map<string, number[]>();
function recordTiming(label: string, ms: number) {
  const arr = timings.get(label) ?? [];
  arr.push(ms);
  timings.set(label, arr);
}

function pct(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, idx)]!;
}

async function metrics(method: "GET" | "DELETE" = "GET"): Promise<Metrics> {
  const res = await fetch(`${args.base}/api/debug/metrics`, { method });
  if (!res.ok) throw new Error(`debug metrics endpoint unavailable (${res.status}); set BP_DEBUG_METRICS=1`);
  return (await res.json()) as Metrics;
}

async function call(
  label: string,
  path: string,
  opts: { method?: string; cookie?: string; body?: unknown; rsc?: boolean } = {}
): Promise<Response> {
  const headers: Record<string, string> = {
    "user-agent":
      "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36",
  };
  if (opts.cookie) headers.cookie = opts.cookie;
  if (opts.body !== undefined) headers["content-type"] = "application/json";
  // opts.rsc marks a client navigation; the server does the same data work for HTML and RSC,
  // so the driver requests HTML (RSC requests need a per-build cache-busting _rsc parameter).
  void opts.rsc;
  const t0 = performance.now();
  const res = await fetch(`${args.base}${path}`, {
    method: opts.method ?? "GET",
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    redirect: "manual",
  });
  await res.arrayBuffer();
  recordTiming(label, performance.now() - t0);
  return res;
}

function expectOk(res: Response, what: string) {
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`${what} -> HTTP ${res.status}`);
  }
}

const poetNames = getPoetNames();

/** One participant, the same requests the browser makes (first page load as HTML, later steps as RSC navigations). */
async function participant(idx: number, runTag: string): Promise<void> {
  expectOk(await call("page /", "/"), "GET /");
  expectOk(await call("page /consent", "/consent", { rsc: true }), "GET /consent");
  const consent = await call("api consent", "/api/consent", {
    method: "POST",
    body: { ticks: [true, true, true, true] },
  });
  expectOk(consent, "POST /api/consent");
  const cookie = consent.headers.get("set-cookie")!.split(";")[0]!;

  expectOk(await call("page /eligibility", "/eligibility", { cookie, rsc: true }), "GET /eligibility");
  expectOk(
    await call("api eligibility", "/api/eligibility", {
      method: "POST",
      cookie,
      body: {
        university: "metropolitan",
        department: "cse",
        student_id: `P${runTag.slice(-6)}${String(idx).padStart(5, "0")}`,
      },
    }),
    "POST /api/eligibility"
  );

  expectOk(await call("page /about-you", "/about-you", { cookie, rsc: true }), "GET /about-you");
  expectOk(
    await call("api background", "/api/background", {
      method: "POST",
      cookie,
      body: {
        age_band: "21-23",
        education_level: "undergraduate",
        lit_background: false,
        lit_description: "",
        bangla_reading: "daily",
        poetry_reading: 3,
        poetry_writing: "never",
        ai_use: "sometimes",
        first_language: "bangla",
        first_language_other: "",
        gender: "no_answer",
        participated_before: "no",
      },
    }),
    "POST /api/background"
  );

  for (let n = 0; n <= 13; n++) {
    // The pair page is rendered once (it carries all remaining pairs); later pairs
    // are shown by the client after each saved answer, without a request.
    if (n === 0) {
      expectOk(await call("page /pair/[n]", `/pair/${n}`, { cookie, rsc: true }), `GET /pair/${n}`);
    }
    expectOk(
      await call("api response", "/api/response", {
        method: "POST",
        cookie,
        body: {
          display_order: n,
          answers: {
            stars_A: 1 + ((idx + n) % 5),
            stars_B: 1 + ((idx + 2 * n) % 5),
            preferred: n % 2 ? "A" : "B",
            human_guess: (idx + n) % 2 ? "A" : "B",
            confidence: 1 + (n % 5),
            familiar_with: "none",
          },
          timing: {
            ms_since_shown: 6000,
            ms_to_first_answer: 1200,
            active_ms: 4500,
            hidden_ms: 0,
            tab_hidden_count: 0,
            answer_changes: 0,
          },
        },
      }),
      `POST /api/response ${n}`
    );
  }

  expectOk(await call("page /final", "/final", { cookie, rsc: true }), "GET /final");
  const fam: Record<string, number> = {};
  poetNames.forEach((p, i) => (fam[p] = 1 + ((idx + i) % 5)));
  expectOk(
    await call("api finish", "/api/finish", {
      method: "POST",
      cookie,
      body: {
        poet_familiarity: fam,
        decision_reason: idx % 2 ? `Rhythm ${idx}` : "",
        comment: "",
      },
    }),
    "POST /api/finish"
  );
  // The thank-you message is shown by the final page itself after a saved finish.
}

async function pageWeight(): Promise<void> {
  // Fresh participant, stopped at /pair/1, to weigh the pages with a session.
  const consent = await call("w", "/api/consent", {
    method: "POST",
    body: { ticks: [true, true, true, true] },
  });
  const cookie = consent.headers.get("set-cookie")!.split(";")[0]!;
  const htmlFor: Record<string, string> = {};

  const fetchHtml = async (path: string, withCookie: boolean) => {
    const res = await fetch(`${args.base}${path}`, {
      headers: withCookie ? { cookie } : {},
      redirect: "manual",
    });
    return res.text();
  };

  htmlFor["/"] = await fetchHtml("/", false);
  htmlFor["/consent"] = await fetchHtml("/consent", false);
  htmlFor["/eligibility"] = await fetchHtml("/eligibility", true);
  await fetch(`${args.base}/api/eligibility`, {
    method: "POST",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify({ university: "sust", department: "eee", student_id: `WEIGHT-${Date.now()}` }),
  });
  await fetch(`${args.base}/api/background`, {
    method: "POST",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify({
      age_band: "21-23", education_level: "undergraduate", lit_background: false,
      bangla_reading: "daily", poetry_reading: 3, poetry_writing: "never", ai_use: "sometimes",
      first_language: "bangla", gender: null, participated_before: "no",
    }),
  });
  await fetch(`${args.base}/api/response`, {
    method: "POST",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify({
      display_order: 0,
      answers: { stars_A: 3, stars_B: 3, preferred: "A", human_guess: "A", confidence: 3, familiar_with: "none" },
      timing: { ms_to_first_answer: 1, active_ms: 1, hidden_ms: 0, tab_hidden_count: 0, answer_changes: 0 },
    }),
  });
  htmlFor["/pair/1"] = await fetchHtml("/pair/1", true);

  const chunkCache = new Map<string, { raw: number; gz: number }>();
  console.log("\nPage weight (HTML and first-load JS; gzip in brackets):");
  for (const [path, html] of Object.entries(htmlFor)) {
    const srcs = Array.from(html.matchAll(/<script[^>]+src="([^"]+)"/g)).map((m) => m[1]!);
    let jsRaw = 0;
    let jsGz = 0;
    for (const src of new Set(srcs)) {
      let entry = chunkCache.get(src);
      if (!entry) {
        const buf = Buffer.from(await (await fetch(`${args.base}${src}`)).arrayBuffer());
        entry = { raw: buf.length, gz: gzipSync(buf).length };
        chunkCache.set(src, entry);
      }
      jsRaw += entry.raw;
      jsGz += entry.gz;
    }
    if (process.env.PERF_LIST_FILES) {
      for (const src of new Set(srcs)) {
        const e = chunkCache.get(src)!;
        console.log(`      ${String(e.raw).padStart(7)} B  ${src}`);
      }
    }
    const htmlBuf = Buffer.from(html);
    console.log(
      `  ${path.padEnd(13)} HTML ${(htmlBuf.length / 1024).toFixed(1)} KB [${(gzipSync(htmlBuf).length / 1024).toFixed(1)}]  JS ${(jsRaw / 1024).toFixed(1)} KB [${(jsGz / 1024).toFixed(1)}] in ${new Set(srcs).size} files`
    );
  }
}

async function main() {
  // Fresh emulator database and seed.
  const host = process.env.FIRESTORE_EMULATOR_HOST!;
  const projectId = process.env.FIREBASE_PROJECT_ID || "demo-bangla-poetry";
  const del = await fetch(
    `http://${host}/emulator/v1/projects/${projectId}/databases/(default)/documents`,
    { method: "DELETE" }
  );
  if (!del.ok) throw new Error(`Failed to clear emulator: ${del.status}`);
  await seedInitialDocs({
    configFile: getDefaultConfig(),
    dataVersion: getDataVersion(),
    pairs: getPairs(),
    models: getModels(),
    poetNames,
    force: true,
  });

  // Warm-up participant (compiles/initialises routes and the Admin client), not counted.
  await participant(0, "warm");
  timings.clear();
  await metrics("DELETE");

  const runTag = String(Date.now());
  const t0 = performance.now();
  let failed = 0;
  const errors: string[] = [];
  for (let start = 1; start <= args.raters; start += args.concurrency) {
    const wave: Promise<void>[] = [];
    for (let i = start; i < start + args.concurrency && i <= args.raters; i++) {
      wave.push(
        participant(i, runTag).catch((err: Error) => {
          failed += 1;
          errors.push(err.message);
        })
      );
    }
    await Promise.all(wave);
  }
  const wallMs = performance.now() - t0;
  const m = await metrics();
  const done = args.raters - failed;

  console.log(
    `\n=== HTTP flow: ${args.raters} participants, concurrency ${args.concurrency}, wall ${(wallMs / 1000).toFixed(1)} s ===`
  );
  console.log(`Participants completed: ${done}, failed: ${failed}${errors.length ? ` (${[...new Set(errors)].slice(0, 3).join(" | ")})` : ""}`);
  console.log(
    `Per participant: reads=${(m.reads / args.raters).toFixed(1)} writes=${(m.writes / args.raters).toFixed(1)} transactions=${(m.transactions / args.raters).toFixed(1)}`
  );
  console.log(
    `Transactions: ${m.transactions}, attempts ${m.txAttempts}, retries ${m.txAttempts - m.transactions}, final failures ${m.txFailures}`
  );
  console.log("Latency per step (ms, localhost + emulator):  p50 / p95 / max  (n)");
  for (const [label, values] of timings) {
    console.log(
      `  ${label.padEnd(18)} ${pct(values, 50).toFixed(0).padStart(5)} / ${pct(values, 95).toFixed(0).padStart(5)} / ${Math.max(...values).toFixed(0).padStart(5)}  (${values.length})`
    );
  }

  if (args.weight) await pageWeight();
  if (failed > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
