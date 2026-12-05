# Performance: Firestore reads and writes, speed, burst safety

Work done against `PERFORMANCE_BRIEF.md` (2026-12-05). Every number below comes from the Firestore **emulator** on one laptop. The production database was never used.

## How the numbers were measured

| tool | what it measures |
|---|---|
| `npm run perf` (`scripts/perf-run.sh` + `scripts/perf-http.ts`) | Starts the built app (`next start`, port 3100) against the emulator and walks the **real browser flow**: the page loads and the API calls the browser makes. It reports per participant reads, writes and transactions from the debug counters, per-step latency (p50/p95/max) and page weight. `PERF_ARGS="--raters 30 --weight"`, `--concurrency N` for a burst. |
| `npm run simulate -- --raters 150 --dropout 0.08 --seed 1` | Calls the route handlers in-process, as in earlier sprints. New options: `--concurrency N` (N participants start at the same moment), `--think-ms T` (human-like pause of 0–T ms before each form step). It now also prints transactions, retries, final failures and route time p50/p95. |
| `npm run perf:coldstart` | Fresh `next start` five times; times the first and second request that reads Firestore. |
| `lib/db/metrics.ts` | Debug counters: reads, writes, transactions (and optimistic commits), attempts (attempts − transactions = retries), final failures. |
| `GET /api/debug/metrics` | Exposes the counters to `perf-http`. It answers 404 unless `FIRESTORE_EMULATOR_HOST` is set **and** `BP_DEBUG_METRICS=1`, so it never exists in production. |

Speed comparisons were run **back-to-back** on the same machine. An unchanged copy of the starting code was rebuilt in a scratch folder and run right before the changed code, because a first baseline run was about 1.5–2× slower across all routes, including untouched ones.

"Latency" means time from request to full response on localhost, including the emulator. That is server time with near-zero network. Real network delay is extra (see "What the emulator cannot show").

## Baseline (before any change)

Full browser flow, 30 participants one after another (`npm run perf`):

| per participant | reads | writes | transactions |
|---|---|---|---|
| baseline | **91.5** | **49.0** | **32.0** |

Where the reads went: every page and every API call read `config/study` (≈ 32); every pair page read the rater, then read it **again** inside the `stampPairShown` transaction and wrote `shown_at` (14 × 3 reads + 14 writes); every answer = 1 config read + 1 rater read + 2 writes.

The SPEC said "about 52". The simulator showed 62.7 reads / 43.9 writes because it calls only the API, not the pages. The real browser flow was 91.5 / 49.

Route time, baseline (A/B run, ms, p50 / p95):

| step | baseline |
|---|---|
| page `/` | 9 / 12 |
| page `/consent` | 9 / 16 |
| POST `/api/consent` | 12 / 17 |
| page `/eligibility` | 12 / 16 |
| POST `/api/eligibility` | 19 / 27 |
| page `/about-you` | 13 / 17 |
| POST `/api/background` | 32 / 42 |
| page `/pair/n` (each pair) | 22 / 31 |
| POST `/api/response` (each pair) | 17 / 23 |
| page `/final` | 13 / 19 |
| POST `/api/finish` | 25 / 37 |
| page `/thanks` | 10 / 13 |

Page weight, baseline (HTML / first-load JS, gzip in brackets): `/` 13.9 KB [3.6] / 572.0 KB [178.0]; `/consent` 20.7 [5.1] / 569.3 [176.5]; `/eligibility` 15.5 [4.0] / 572.4 [177.3]; `/pair/1` 25.6 [5.0] / 572.3 [177.5].

Burst, baseline: see change 4.

## Changes, one at a time (each: all tests green before the next)

### 1. No database write when a pair is shown (`shown_at` derived)

- Before: the pair page read the rater, then ran a transaction that read it again and wrote `assignments[n].shown_at`.
- After: the pair page uses the rater document it already read (`resolvePairForView`, pure check, same rules). The browser records when the pair first appeared, in `sessionStorage`, so a reload keeps it. It sends `timing.ms_since_shown` with the answer. The server sets `shown_at = submitted_at − ms_since_shown`, clamped between the previous answer's server time (`last_submitted_at`, or `assigned_at` for pair 0) and `submitted_at`. A browser cannot claim more time than has passed since its previous answer. Older clients without the field get the lower bound. A `shown_at` stamped by the old version is kept.
- How the timing fields change: `shown_at` and `time_on_pair_s` now measure from when the pair appeared in the browser, not from when the server rendered it. Page load and network time (typically 0.1–1 s) are no longer included, and a long break before the pair appeared is cut off at the previous submit. `first_answer_at`, `time_to_first_answer_s`, `active_time_s` and the rest are unchanged. `assignments[n].shown_at` is now filled when the pair is answered, so it stays empty for a pair that was shown but never answered.

| | reads | writes | transactions | page `/pair/n` p50 / p95 |
|---|---|---|---|---|
| before | 91.5 | 49.0 | 32.0 | 19 / 27 ms |
| after | 77.5 | 35.0 | 18.0 | 12 / 17 ms |

### 2. All remaining pairs in one page render; "Next" needs one request

- `/pair/n` now renders the current pair **and every later pair** of this rater as poem texts only, with A/B already in display order. A client component (`PairSequence`) shows them one at a time. After `POST /api/response` returns 200 (answer stored), the next pair appears at once, without a page render, and the URL is updated with `history.replaceState`. A reload or the back button still goes through the server's step check (`/pair/current`). The answer is still saved **before** the next pair is shown; nothing is optimistic.
- Leak check: each item is `{displayOrder, poemA, poemB}`. No `pair_id`, `llm`, `llm_type`, `poet`, `theme`, `ai_position`, `is_mock`, and now not even the item type (practice is order 0). This is strictly less than before, when the page sent `type` and `/api/session` listed all 14 types. Future poem texts become visible earlier, but they carry no hint of which poem is AI. Every rater sees each real poem at most once.

| | reads | writes | requests per "Next" | `/pair` HTML |
|---|---|---|---|---|
| before | 77.5 | 35.0 | 2 (POST + page render) | 25.8 KB [5.2] |
| after | 51.5 | 35.0 | 1 (POST) | 37.7 KB [7.9], once |

### 2b. Thank-you shown by the final page itself

After `POST /api/finish` returns 200, the final page shows the same thank-you text (one shared constant) and sets the URL to `/thanks`. A reload renders the server page as before. Reads 51.5 → **49.5**; one request fewer.

### 3. `config/study` cached across requests (with immediate invalidation)

- `getStudyConfig()` for participant paths now uses `unstable_cache`, which is the Next.js data cache, shared across instances on Vercel, plus `React.cache` for per-request deduplication. The 30 s safety TTL bounds changes made outside the app (the seed script).
- The admin "Accepting responses" switch calls `revalidateTag("study-config", { expire: 0 })`, so participants see a closed study at once. A new Playwright assertion checks this: close → a participant's `/` says "This study is closed."; open → it does not.
- Admin pages and admin routes use `getStudyConfigFresh()`, a direct read, so they always show the stored value.
- Outside a Next.js server (scripts, integration tests) the function reads Firestore directly.

| | reads | writes |
|---|---|---|
| before | 49.5 | 35.0 |
| after | **25.5** | 35.0 |

### 4. Burst safety: optimistic commits instead of locking transactions on hot documents

The baseline failed under a burst. Every assignment ran a locking transaction that read and wrote the single `counters/coverage` document, so simultaneous starts aborted after the SDK's 5 attempts (gRPC `ABORTED`, code 10). `finish` read `counters/summary` inside a transaction (for the "5 most recent" free-text lists) and queued behind every other summary write.

- **Assignment** (`assignRaterBackground`) reads the rater and coverage without locks (`getAll`, one round trip) and computes the assignment with the unchanged pure engine. It commits **one atomic batch** with `lastUpdateTime` preconditions on both documents. If anyone changed coverage (or the rater) in between, the commit is rejected and the attempt is repeated on fresh data after a jittered exponential back-off (15 ms base, 400 ms cap, 20 s budget). Each assignment is therefore computed on exactly the coverage it is committed against: `cap_per_pair`, page-1 order, 6 + 6, max 2 per LLM and every other rule hold just as with a transaction. Coverage increments use `FieldPath`s, so only the 12 pairs change.
- **Finish** works the same way. Rater update with a precondition (exactly one finish wins). The summary update carries a precondition only when the recent free-text lists were read; otherwise it is a blind merge of increments. The attention response is read without a lock (it no longer changes).
- **Consent** wrote only, so its transaction became an atomic batch (no locks).
- If the budget runs out, the server answers `503 BUSY` with a plain message. The About-you page repeats the (idempotent) request up to 4 times with a 1–3 s pause before showing "Many people are starting at the same moment. Please press Next again in a few seconds."

Burst results (`simulate`, 200 participants; `perf`, real server):

| scenario | before | after |
|---|---|---|
| 200 start at the same moment, human pauses 0–15 s per step (`--concurrency 200 --think-ms 15000`) | **175 / 200 failed** at `background`; p50 18.2 s, p95 20.4 s; 724 retries | **0 failed**; `background` p50 41 ms, p95 89 ms; 13 retries |
| 50 at a time, no pauses (`--concurrency 50`, 4 waves) | 85 / 200 failed; `background` p95 20.3 s; `finish` p95 18.2 s | 0 failed; `background` p95 6.9 s; `finish` p95 0.82 s |
| real server, 50 at the same instant, no pauses (`perf --concurrency 50`) | 1 / 50 failed; `background` p50 11.2 s, p95 18.1 s; `finish` p95 3.1 s | 0 / 50 failed; `background` p50 3.8 s, p95 5.3 s; `finish` p95 0.58 s |
| 200 at the very same instant, no pauses at all (`--concurrency 200`) | 199 / 200 failed | 68 assigned within the 20 s budget, 132 got `503 BUSY` (the browser then retries 4 times) |

Invariants (per rater and global, counters = recount, max total ≤ 6) passed in every run, including the failed baseline ones.

The last row is a worst case no real link produces. Everyone would have to finish consent, ID and About-you in the same second. On the emulator one document accepts about 3–4 conditional commits per second under that load: it is single-threaded and also serves all the losers' reads. Production Firestore serves non-transactional reads without locks, so its throughput should be higher, but this could **not** be verified here (see below).

Cost: no extra reads or writes in normal use (25.5 / 35.0 sequential). Under a burst each retry costs 2 reads (the HTTP burst above: 39.3 reads per participant).

New integration tests: 20 simultaneous `background` calls on nearly full pairs; every call ends in an assignment or a clean `ASSIGNMENT_FAILED`, coverage equals before + recount, no pair above the cap, every rater passes the invariants.

### 5. Every write route idempotent (a repeated submit returns the same result)

- Each pair view (and the final page) creates a random `submit_id`, which the browser sends with the answer and reuses on "Try again". The server stores it on the rater in the same update (`last_submit_id`, `last_submit_order`, `finish_submit_id`), so no extra read or write. A repeat with the same id returns the original result (`200`, same `next_position` or `complete`) and writes nothing. A different id for an already answered pair still gets `409 ALREADY_ANSWERED` (second tab), as before.
- Already idempotent before: background (assigned once), eligibility (same lock owner), consent with a cookie.
- Reads / writes unchanged (25.5 / 35.0). Integration test: each of 14 answers sent twice (the second with different stars), plus a second tab, plus finish twice: exactly 13 responses, the first answers kept, `agg.n` = 12, summary `complete` +1, `responses_complete` +12, `in_progress` −1.
- A retry that comes back after its answer was stored returns success. If the person changed an answer between the lost reply and the retry, the first stored answer is kept, because that is the answer they submitted first.

### 6. Cold start of the Firestore Admin client: tried, nothing kept

- First request needing Firestore on a fresh `next start` (gRPC, current setting): 0.28–0.30 s; the next request 5 ms (`npm run perf:coldstart`, 5 runs).
- `preferRest: true` could not be measured: with the emulator the REST transport insists on real Google credentials and fails ("Could not load the default credentials"). Not measured, so not kept.
- The client is already created lazily on first use and reused across requests (`globalThis`).

### 7. Bundle: direct imports instead of the `components/form` barrel

Server pages imported from `@/components/form`, which pulled every client form component into each page (the welcome page shipped the grid table and inputs).

| first-load JS gzip | before | after |
|---|---|---|
| `/` | 178.0 KB | 176.8 KB |
| `/consent` | 176.6 KB | 175.2 KB |
| `/eligibility` | 177.4 KB | 176.2 KB |
| `/pair/1` | 177.8 KB | 177.2 KB |

The remaining ≈ 506 KB raw (≈ 160 KB gzip) is React DOM plus the Next.js client runtime, shared by every page. The app's own code is ≈ 40 KB raw. Already fine and unchanged: no third-party scripts, no Firebase code on rater pages (only `/admin/login`), fonts through `next/font` (self-hosted), `/_next/static` cached as immutable by Next.js.

## Summary: before → after (same machine, back-to-back)

| per participant (real browser flow) | before | after |
|---|---|---|
| Firestore reads | **91.5** | **25.5** (−72 %) |
| Firestore writes | **49.0** | **35.0** (−29 %) |
| transactions / optimistic commits | 32.0 | 18.0 |

At 150 participants: about 13,700 → 3,800 reads and 7,350 → 5,250 writes (free quota 50,000 / 20,000 a day).

Where the 25.5 reads go: eligibility page 1, eligibility 2 (rater + ID lock), About-you page 1, background 3 (expiry query + rater + coverage), first pair page 1, 14 answers 14, final page 1, finish 2–3 (rater + attention answer, + summary when free text is given). Where the 35 writes go: consent 2, eligibility 2, background 2, practice 1, 13 answers 26, finish 2.

| step (ms, p50 / p95, localhost + emulator) | before | after |
|---|---|---|
| page `/` | 9 / 12 | 7 / 9 |
| page `/consent` | 9 / 16 | 7 / 11 |
| POST `/api/consent` | 12 / 17 | 8 / 13 |
| page `/eligibility` | 12 / 16 | 9 / 13 |
| POST `/api/eligibility` | 19 / 27 | 17 / 24 |
| page `/about-you` | 13 / 17 | 10 / 22 |
| POST `/api/background` | 32 / 42 | 26 / 34 |
| **"Next" between pairs** | POST 17 / 23 **+** page 22 / 31 (2 requests) | POST 14 / 20 (1 request) |
| page `/final` | 13 / 19 | 10 / 14 |
| POST `/api/finish` | 25 / 37 | 19 / 25 |
| thank-you | page 10 / 13 | 0 (no request) |

Sequential database round trips per "Next" (they matter more than these local numbers once the network is real):

- before: 2 browser round trips and about 7 Firestore round trips (config, transaction read, commit; then config, rater, transaction read, commit);
- after: 1 browser round trip and 2 Firestore round trips (transaction read, commit).

With the function in `iad1` (Washington, the Vercel default) and Firestore in `asia-south1` (Mumbai), each Firestore round trip costs roughly 200 ms or more. In `bom1` (Mumbai) it should be a few ms. Neither figure could be measured here.

## Tried and dropped

- **`preferRest`**: not measurable against the emulator (above).
- **Computing `agg` once at finish from the 13 responses**: would add 12–13 reads at finish and save **no** write. The per-answer rater update is still needed for the answered flag and `current_position`, and `agg` rides on that same write for free. Not done.
- **Sharding `counters/coverage`** (per poet or per LLM): an assignment touches 12 pairs from 12 different poems, which is nearly always all 5 poets and at least 6 of 10 LLMs, so concurrent assignments would still collide. Per-pair documents would avoid that but cost +12 reads and +12 writes per participant and 400 reads for the coverage page. Not done; optimistic commits fixed the measured failures without extra cost.
- **Sharding `counters/summary` / deriving `in_progress`**: after change 4, consent and finish showed no failures in any burst. Summary writes are lock-free increments, except the finish-with-free-text case, which is conditional and retried. Deriving `in_progress` would make the admin overview 3 reads instead of 2. Not needed, not done.
- **Optimistic navigation** (show the next pair before the answer is stored): the next pair already appears one request after "Submit", and making it lossless would need a persistent client queue that is lost if the tab closes before it flushes. Not done.
- **Running the expiry query in parallel with the assignment**: saves one round trip but changes SPEC's order "release expired, then assign". Not done.
- **Storing the attention result at answer time** to save one read at finish: a new rater field and export change for 1 read. Not done.
- **Re-render work on the pair page** (`rerender-*`, `rendering-*`): no measurable problem found (six radio/star groups, two poem cards). No change made without a measurement.

## What the emulator cannot show (check on the deployed site)

- Real network latency: phone ↔ Vercel and Vercel function ↔ Firestore. The local numbers are server time only.
- Production Firestore commit throughput and contention behaviour on one hot document. The emulator is single-threaded Java and is likely slower; how many simultaneous assignments per second production accepts is not proven.
- Real quotas and billing (the counters model the documented billing: 1 read per document returned, 1 per empty query).
- Vercel cold starts, Fluid-compute instance reuse, and the Vercel data cache (`unstable_cache` / `revalidateTag`) latency and cross-instance invalidation.
- `preferRest` on Vercel.

## Checks to do once on the deployed site

1. **Function region**: `vercel.json` now sets `"regions": ["bom1"]` (Mumbai, the same city as Firestore `asia-south1`). Vercel docs: functions run in `iad1` (Washington, D.C.) by default. Hobby can choose **one** region, Pro up to 5. It can also be set in Project → Settings → Functions → Function Regions. `bom1` is Vercel's only South-Asia region. Next.js `preferredRegion` is deprecated in this Next version, so it is not used. After deploying, open any page and check that the `x-vercel-id` response header contains `bom1`. I could not verify which Vercel plan this project uses.
2. Confirm the Firestore database location is `asia-south1` (Firebase console → Firestore → Settings).
3. Run one full participant on a phone, then check Firestore → Usage: about 26 reads and 35 writes for that participant.
4. In admin, switch "Accepting responses" off: a participant's `/` must say "This study is closed." at once; switch it back on.
5. Make sure `BP_DEBUG_METRICS` is **not** set in Vercel; `GET /api/debug/metrics` must return 404.
6. Optional burst test: only on a separate throw-away Firebase project that you create and name (never the production database). Point a Preview deployment at it, then start 30–50 participants together and watch `/api/background` durations in Vercel logs.
