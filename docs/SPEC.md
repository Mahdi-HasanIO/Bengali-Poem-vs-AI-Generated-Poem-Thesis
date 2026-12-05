# SPEC v3: Bangla Poetry Reader Study web app (single source of truth)

Read this whole file before writing code, in every sprint. If a sprint prompt and this file disagree, this file wins. Anything unclear goes into `docs/OPEN_QUESTIONS.md`; never invent a study rule.

## 0. Changes since v2 (student-ID check)

- A mandatory **university + department + student ID** step now sits between Consent and About you (sections 8a and 12). The server stores only a keyed hash of the ID (`id_hash`), never the ID.
- New collection `id_locks/{id_hash}` (section 7); new route `POST /api/eligibility` (section 10); new environment variable `ID_HASH_KEY` (section 15); new error codes `ID_ALREADY_USED` and `ELIGIBILITY_REQUIRED`.
- New data file `data/form_options.json` (universities and departments); `consent_en.json` gains `contact_email` and extra confidentiality text; `config.json` gains `id_min_length` and `id_max_length`.
- Background question `field_of_study` is removed (replaced by the department chosen in the eligibility step).
- Rater documents gain `university`, `university_other`, `department`, `department_other`, `id_hash`, `eligibility_at`; flag `blocked_duplicate_id`; summary counter `blocked_duplicate_id`.
- Exports never contain `id_hash`; they contain `university` and `department` columns.

## 0b. Changes for performance (2026-12, see `docs/PERFORMANCE.md`)

Study rules (sections 5 and 6) and all invariants are unchanged.
- `shown_at` is no longer written when a pair is shown. The browser reports `timing.ms_since_shown`; the server derives `shown_at` at submit (section 7, responses).
- `/pair/[n]` renders the current pair and all later pairs as poem texts only; the browser shows the next pair after the answer is stored, without a page render. The thank-you text is shown by the final page after a stored finish.
- `config/study` is served from the Next.js data cache for participant requests (section 2, rule 4).
- Assignment, finish and consent use optimistic commits / batches instead of locking transactions (section 6), so many simultaneous starts do not fail. New error `503 BUSY`.
- `POST /api/response` and `POST /api/finish` accept an idempotency key `submit_id`; a repeat returns the same result and writes nothing.
- New internal rater fields `last_submitted_at`, `last_submit_id`, `last_submit_order`, `finish_submit_id` (never exported).

## 1. The study in one page

A university thesis study (CSE, Metropolitan University, Sylhet). Readers rate pairs of short Bangla poems. In every pair one poem is by a human poet and one is by an AI language model (LLM). Readers are never told which is which.

- 40 real poems, ids `P01`-`P40` (5 poets x 8).
- 10 LLMs, ids `LLM_01`-`LLM_10`, each typed `Bangla-specific` or `Multilingual` (5 each). The type comes from the data, never from the number:
  - Bangla-specific: LLM_04, LLM_05, LLM_06, LLM_07, LLM_10
  - Multilingual: LLM_01, LLM_02, LLM_03, LLM_08, LLM_09
- Each LLM wrote one poem for the theme of each real poem: up to 400 AI poems.
- A **pair** = one real poem + the AI poem one LLM wrote for that poem's theme. `pair_id` = `{poem_id}_{llm}`, e.g. `P05_LLM_07`. Pairs are fixed in the data file; only who sees which pair is decided at run time.
- 100-150 readers (100 minimum complete, 130 target, 150 maximum). Each takes part once: 1 practice pair, 12 study pairs, 1 attention-check pair, then a short final page, then a thank-you.
- Duplicate check: after consent every reader gives university, department and student ID once. The server keeps only a keyed hash of the ID (HMAC). One student ID = one participation (section 8a).

## 2. Architecture (one tier)

One Next.js application (App Router, TypeScript, Node.js runtime) holds the pages AND the server code (Route Handlers under `app/api/`). There is no separate API server.

```
Browser ──HTTPS──> Next.js app on Vercel (pages + /api route handlers) ──Admin SDK──> Cloud Firestore
                         │
                         └── /data/*.json  (poems, pairs, models: server-only files, read 0 times from Firestore)
Admin browser ──Google sign-in (Firebase Auth)──> /api/admin/session ──> HttpOnly session cookie
```

Rules that define the architecture:
1. The browser NEVER talks to Firestore. Only server code uses `firebase-admin`. `firestore.rules` denies all client reads and writes.
2. The only Firebase code in the browser is Firebase Auth on the admin login page (Google sign-in to get an ID token). Rater pages load no Firebase code at all.
3. Poem texts and pair metadata live in JSON files inside the repo (`/data`), imported only by server modules that start with `import "server-only"`. They are never in `public/` and never sent whole to the browser.
4. No in-memory state between requests (serverless). All concurrency safety comes from Firestore transactions or commits with `lastUpdateTime` preconditions. One exception for speed: participant requests read `config/study` through the Next.js data cache (`unstable_cache`, tag `study-config`, 30 s safety TTL); the admin "Study open" switch invalidates it at once, other config writes (seed script) apply within 30 s. Admin pages always read `config/study` directly.
5. Pin exact dependency versions in `package.json`.

## 3. Folder layout

```
app/
  (rater)/page.tsx                 entry: welcome / resume / already done / closed
  (rater)/consent/page.tsx
  (rater)/eligibility/page.tsx     university, department, student ID
  (rater)/about-you/page.tsx       background questions
  (rater)/pair/[n]/page.tsx        n = 0 (practice) ... 13
  (rater)/final/page.tsx
  (rater)/thanks/page.tsx
  admin/login/page.tsx
  admin/(protected)/...            overview, coverage, raters, responses, export, settings, admins, audit
  api/entry, api/consent, api/eligibility, api/background, api/session, api/pair/[n], api/response, api/finish
  api/admin/session (POST login, DELETE logout), api/admin/* (section 10)
lib/
  data/        load + validate JSON (zod), data_version hash, server-only
  db/          firestore client, typed collection helpers, transactions
  study/       assign.ts, release.ts, invariants.ts, scoring.ts (attention), rng.ts
  auth/        rater cookie, student-ID hashing (idhash.ts), admin session verification, guards
  export/      CSV builders
scripts/       validate-data.ts, simulate.ts, backup.ts, seed-config.ts
data/          poems.json, pairs.json, models.json, special_items.json, consent_en.json, config.json, form_options.json
tests/         unit (Vitest), integration (Firestore emulator), e2e (Playwright)
docs/          SPEC.md, PROGRESS.md, OPEN_QUESTIONS.md, DATA_REPLACEMENT.md, DEPLOY.md, REVIEW_GUIDE.md
firestore.rules, firestore.indexes.json, firebase.json (emulators only)
```

## 4. Data files (`/data`)

The current files are DEMO data: real poems are real; AI poems, the practice pair and the attention pair's good poem are generated placeholders marked `is_mock: true`. Field names must never change; the research pipeline (`build_pairs.py`) produces the same names.

- `poems.json` (40): `poem_id, poet, source_id, source_title, theme_label, real_poem, line_count`
- `models.json` (10): `model_id, repo_id, llm_type, family, params_claimed, license`
- `pairs.json` (up to 400): `pair_id, poem_id, poet, source_id, source_title, theme_label, llm, llm_type, family, params_b, params_claimed, license, real_poem, ai_poem, ai_lines, ai_words, bn_ratio, ttr, seed, attempts_used, gen_time_s, model_revision, dtype_or_quant, is_mock`
- `special_items.json`: `PRACTICE_1` (kind `practice`, never recorded) and `ATTN_1` (kind `attention`, `broken_side: "B"`)
- `consent_en.json`: `version, is_draft, title, researchers, contact_email, sections[{heading, body}], ticks[4], thank_you`. Square-bracket text like `[PI name]` is a placeholder.
- `form_options.json`: `universities[{code, label}]` and `departments[{code, label}]`; the last entry of each list has code `other` (the page then shows a required text box).
- `config.json`: defaults written to `config/study` by `scripts/seed-config.ts`.

Replacement procedure (document it in `docs/DATA_REPLACEMENT.md`): drop the real `pairs.json` (and final `special_items.json`, `consent_en.json`) into `/data`, run `npm run validate-data`, commit, deploy. `validate-data` checks: schema, unique ids, every pair's `poem_id` exists, `llm_type` matches `models.json`, poems non-empty, line counts 4-8 for AI poems, warns (does not fail) when fewer than 400 pairs, FAILS when any `is_mock: true` remains and the flag `--production` is passed. `data_version` = first 12 hex chars of SHA-256 of the canonical `pairs.json`; it is stored in `config/study` and in every rater document.

Missing pairs are allowed (real data may have fewer than 400). All code must work with any subset.

## 5. Settings (`config/study`)

| key | default | meaning |
|---|---|---|
| study_open | true | false → entry page says the study is closed |
| data_is_demo | true | true → admin shows a "Demo data" banner |
| consent_version | "v1-2026-12" | stored with each rater |
| data_version | from data | hash of pairs.json |
| pairs_page1 / pairs_page2 | 4 / 8 | coverage picks / random picks |
| page1_per_type | 2 | page 1 = 2 Bangla-specific + 2 Multilingual |
| per_type_total | 6 | each rater: 6 + 6 |
| cap_per_pair | 6 | max ratings (completed + reserved) per pair |
| max_per_llm | 2 | max pairs from one LLM per rater |
| reservation_hours | 2 | unfinished sessions expire after this |
| id_min_length / id_max_length | 5 / 20 | allowed length of the normalised student ID |
| attention_rule | provisional | pass if stars on broken side <= 2 AND preferred is the non-broken side |
| targets | 100 / 130 / 150 | admin progress bar |

"Page 1" and "page 2" are the names of two selection steps, not screens.

## 6. Assignment engine (`lib/study/assign.ts`, pure functions, no I/O)

Runs once per rater when the background form is submitted, as one optimistic commit: the rater and `counters/coverage` are read without locks, the assignment is computed, and the rater update plus the coverage increments are committed in one atomic batch that is accepted only if neither document changed since it was read (`lastUpdateTime` preconditions). Otherwise the read and computation are repeated on fresh data after a jittered back-off (up to 20 s, then `503 BUSY`). Every assignment is therefore computed on exactly the coverage it changes, as with a transaction.

1. Candidates = pairs present in `pairs.json` with `total < cap_per_pair` (counts from `counters/coverage`).
2. Page 1 (4 pairs): shuffle candidates, then stable-sort by `page1` ascending. Take a pair only if its type still needs a page-1 slot (2 per type), its `poem_id` is not yet taken by this rater, and its LLM is used fewer than `max_per_llm` times by this rater.
3. Page 2 (8 pairs): shuffle the remaining candidates uniformly. Take a pair only if its type has fewer than 6 in this rater's set, its `poem_id` is new for this rater, its LLM is under the limit, and it is not already picked.
4. If 12 cannot be filled, retry 2-3 with a new shuffle up to 50 times, then throw `ASSIGNMENT_FAILED`. Never relax a rule.
5. `ai_position`: exactly 6 of the 12 get `A`, 6 get `B`, at random.
6. Shuffle the 12, insert `ATTN_1` at a random position; order 0 = `PRACTICE_1`, orders 1-13 = the 12 study pairs + the attention pair.
7. Counter deltas: each of the 12 `total += 1`; page-1 picks also `page1 += 1`.

Release of expired sessions (`lib/study/release.ts`): a rater with `status = in_progress` and `session_started_at` older than `reservation_hours` becomes `partial`; every unanswered study assignment gets `released_at` and its pair's `total -= 1` (and `page1 -= 1` if page 1). Answered pairs keep their counts. One transaction per expired rater.

Invariants (tests check them for every rater): 12 study pairs with 12 different `poem_id`s; exactly 6 + 6 types; page 1 = 4 (2 + 2), page 2 = 8; no LLM more than 2 times; `ai_position` A exactly 6 times; no pair `total` above the cap; counters equal a recount from all raters' assignments minus released ones.

Randomness: one injectable `rng()`; production uses `crypto.getRandomValues`, tests use a seeded PRNG.

## 7. Firestore schema

Seven collections. Region: choose one near Bangladesh when creating the database (e.g. `asia-south1`); it cannot be changed later.

**`config/study`**: section 5 keys + `updated_at`.

**`counters/coverage`**: `{ pairs: { "<pair_id>": { page1: number, total: number } }, updated_at }` (one document, about 400 small entries).

**`counters/summary`**: `{ in_progress, complete, partial, attention_failed, flagged_participated_before, blocked_duplicate_id, responses_complete, responses_partial, by_llm_type: { "<type>": { n, stars_ai_sum, stars_real_sum, correct } }, by_llm: { "<llm>": n }, by_poet: { "<poet>": n }, updated_at }`. Updated with `FieldValue.increment` at consent, finish, release and a blocked duplicate ID only.

**`raters/{rater_id}`** (`rater_id` = `R_` + 10 lowercase base32 chars)
- entry: `session_token_hash`, `consent_version`, `data_version`, `consent_at`, `device_type` (mobile/tablet/desktop), `browser_family` (Chrome/Safari/Firefox/Edge/Samsung/Other)
- eligibility: `university` (code from `form_options.json`), `university_other`, `department` (code), `department_other`, `id_hash` (HMAC hex; never exported, never shown in any page or API response; section 8a), `eligibility_at`
- background: `age_band`, `education_level`, `lit_background`, `lit_description`, `bangla_reading`, `poetry_reading` (1-5), `poetry_writing`, `ai_use`, `first_language`, `first_language_other`, `gender` (optional), `participated_before`
- state: `status` (`in_progress` / `complete` / `partial`), `session_started_at`, `assigned_at`, `current_position` (next order to show, 0-14), `finished_at`, `flags` (array: `participated_before`, `test`, `blocked_duplicate_id`)
- internal (never exported, never sent to a browser): `last_submitted_at` (server time of the last stored pair answer), `last_submit_id` and `last_submit_order` (idempotency key of that answer), `finish_submit_id` (idempotency key of the stored finish)
- `assignments`: array of 14 maps `{ display_order, type (practice/study/attention), pair_id | item_id, page_type (1/2/null), ai_position (A/B/null), reserved_at, released_at, answered, shown_at }`; `shown_at` is set when the pair is answered (same value as the response's `shown_at`) and stays null for a pair that was never answered
- `agg`: running totals of this rater's study answers `{ n, by_llm_type: {...}, by_llm: {...}, by_poet: {...} }`, merged into `counters/summary` at finish or release
- end: `poet_familiarity` (map of the 5 poet names to 1-5), `decision_reason`, `comment`, `attention_passed`, `thanked_at`

**`responses/{rater_id}_{nn}`** (nn = 01-13; the practice pair writes nothing)
- link: `rater_id`, `pair_id`, `poem_id`, `llm`, `llm_type`, `poet`
- design: `page_type`, `display_order`, `ai_position`, `is_attention_check`
- answers: `stars_A`, `stars_B` (1-5), `preferred` (A/B), `human_guess` (A/B), `confidence` (1-5), `familiar_with` (none/A/B/both)
- timing: `shown_at`, `first_answer_at`, `submitted_at`, `time_on_pair_s`, `time_to_first_answer_s`, `active_time_s`, `tab_hidden_count`, `hidden_time_s`, `answer_changes`
  - `shown_at` = `submitted_at` minus the browser-measured time since the pair first appeared in this tab (`timing.ms_since_shown`, kept across a reload), clamped between the previous stored answer's `submitted_at` (or `assigned_at` for pair 0) and `submitted_at`. Without `ms_since_shown` (old client) it is the lower bound. Page-load and network time are therefore not part of `time_on_pair_s`.
- `correct`, `rating_gap`, `tie` are NOT stored; they are computed at export.

**`admins/{email}`** (email lowercased): `email`, `role` (`admin`), `added_by`, `added_at`, `uid` (set at first login), `last_login_at`. The superadmin is NOT stored here; see section 9.

**`admin_audit/{auto_id}`**: `at`, `email`, `action` (login, logout, export, add_admin, remove_admin, set_study_open, run_expiry), `detail`.

**`id_locks/{id_hash}`**: `rater_id`, `created_at`. The document id is the keyed hash from section 8a. Nothing else is stored: no ID, no university, no name.

Indexes (`firestore.indexes.json`): `raters` on (`status` ASC, `session_started_at` ASC); `responses` on (`rater_id` ASC, `display_order` ASC).

Never stored anywhere: participant names, emails, phone numbers, IP addresses, student IDs (only the keyed hash of an ID is stored). (Admin emails are stored only in `admins` and `admin_audit`; they are team members, not participants.)

### Read and write budget (Firestore free quota: 50,000 reads, 20,000 writes per day)
- Poem texts and pair metadata: 0 reads (JSON).
- Each rater request: at most 1 read of the rater document by id (the cookie carries the id; see section 8); a page render and the API work behind it never read it twice. `config/study` comes from the data cache (section 2). No collection queries on rater requests except the expiry query in `background`.
- Assignment: 1 read of `counters/coverage` in the transaction.
- Admin overview: 2 reads (`config/study`, `counters/summary`). Coverage page: 1 read. Lists are paginated (50 per page). Export reads everything and is used rarely.
- No real-time listeners (`onSnapshot`) anywhere.
- Eligibility step: 1 read of `id_locks/{hash}` (+1 read of the previous owner's rater document only on a conflict) and 2 writes (lock + rater). Release deletes the lock it owns (+1 read).
- Measured per complete rater (full browser flow, `npm run perf`): about 26 reads and 35 writes (before the 2026-12 performance work: 91.5 reads, 49 writes). A burst adds 2 reads per optimistic-commit retry.

## 8. Rater session (no login)

- Cookie `bp_session`, value `<rater_id>.<token>` where token = 32 random bytes hex. Set by `POST /api/consent` only, after all 4 ticks. `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, `Max-Age` 180 days.
- Firestore stores only `session_token_hash` = SHA-256 hex of the token. Every request: read `raters/{rater_id}`, compare hashes with a timing-safe comparison; mismatch = treat as no cookie.
- Entry states:

| situation | page shown |
|---|---|
| no valid cookie | Welcome → Consent |
| `in_progress`, within 2 h | Resume at `current_position` |
| `in_progress`, older than 2 h | release (section 6), then "This session has expired. The answers you gave were saved. Thank you." |
| `complete` | "You have already taken part in this study. Thank you." |
| `partial` | same expired message |
| `study_open = false` | "This study is closed." |

- Every rater page is server-rendered and checks the state; a request for a page that is not the rater's current step is redirected to the current step. This makes the browser back button harmless.
- The welcome page tells readers to finish in one browser, to open the link in Chrome or Safari (not inside Facebook or Messenger), and to keep their student ID ready.
- Step order: consent, eligibility, about-you, pair/0 ... pair/13, final, thanks. A rater without `eligibility_at` is redirected to `/eligibility` from any later page.

### 8a. Duplicate check by student ID (mandatory)

- Eligibility step (after consent, before About you): three required fields. University (select from `form_options.json`; `other` requires text `university_other`, max 80 characters). Department (select; `other` requires text `department_other`, max 80). Student ID (text; letters, digits, space, hyphen and slash only; length between `id_min_length` and `id_max_length` after normalisation).
- Normalisation: ID = trim, uppercase, remove spaces, hyphens and slashes. University key = the option code; for `other` it is `other:` + `university_other` lowercased, trimmed, with repeated spaces collapsed.
- `id_hash = HMAC_SHA256(ID_HASH_KEY, universityKey + "|" + normalisedId)` as lowercase hex. The raw ID exists only in memory inside the request handler: never log it, never store it, never return it, never put it in an error message or a log of request bodies.
- Claim in one Firestore transaction on `id_locks/{id_hash}`:
  - lock missing: create `{rater_id, created_at}`, save `id_hash`, university, department and `eligibility_at` on the rater. OK.
  - lock exists and its `rater_id` is this rater: OK (idempotent).
  - lock exists for another rater: read that rater. If it is `complete`, or `in_progress` and younger than `reservation_hours`: reject with `409 ID_ALREADY_USED`. If it is `partial`, or `in_progress` and older than `reservation_hours`: take over the lock (overwrite `rater_id`); the old rater is released later by the normal expiry.
  - On rejection: add flag `blocked_duplicate_id` to this rater and increment `counters/summary.blocked_duplicate_id`. The rater stays `in_progress` without `eligibility_at` and expires like any abandoned session.
- Release (section 6) deletes `id_locks/{id_hash}` only if the lock's `rater_id` equals the rater being released.
- `ID_HASH_KEY` is generated once and never changed during data collection (a new key makes old locks stop matching). After data collection ends: run `scripts/finalize-study.ts` (deletes the `id_locks` collection and removes `id_hash` from all rater documents), then delete the key everywhere. From then on no stored value can be linked to a student ID.
- A made-up ID cannot be detected; the check is length and characters only. State this limitation in the paper.

## 9. Admin access (Google sign-in with an allowlist)

- **Superadmin**: exactly one, set by the server environment variable `SUPERADMIN_EMAIL`. Cannot be removed from the UI.
- **Admins**: emails the superadmin adds on the Admins page (stored in `admins/{email}`). Only the superadmin can add or remove admins.
- Login: `/admin/login` shows one button, "Continue with Google". The page uses Firebase Auth (Google provider, popup, falling back to redirect) only to obtain an ID token, then `POST /api/admin/session` with it.
- `POST /api/admin/session` (server): `verifyIdToken`; require `email_verified === true` and a Google sign-in provider; lowercase the email; allow it only if it equals `SUPERADMIN_EMAIL` or `admins/{email}` exists. Then `createSessionCookie` (8 hours) and set it as cookie `__session` (`HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/`). Record `uid` and `last_login_at` and write an audit entry. Otherwise return 403 with "This Google account does not have admin access." and sign the client out of Firebase.
- Every admin page and `/api/admin/*` call: `verifySessionCookie(cookie, true)`, then re-check the allowlist (1 read), so a removed admin loses access at the next request. On removal also call `revokeRefreshTokens(uid)`.
- `DELETE /api/admin/session` clears the cookie (logout).
- Admin pages are not linked from rater pages and send `X-Robots-Tag: noindex` (plus `robots.txt` disallow `/admin`).
- Roles: `superadmin` can do everything; `admin` can do everything except manage admins.

## 10. Route handlers

Rater (all JSON, all validate input with zod):

| route | does |
|---|---|
| `GET /api/entry` | state per section 8 |
| `POST /api/consent` | 4 ticks true → create rater, set cookie, summary `in_progress +1` |
| `POST /api/eligibility` | validates university, department and student ID; computes the keyed hash; claims `id_locks/{hash}` in one transaction (section 8a); saves university and department on the rater; `409 ID_ALREADY_USED` on conflict |
| `POST /api/background` | requires `eligibility_at` (else `409 ELIGIBILITY_REQUIRED`); validate, save, flag `participated_before` if "yes", run expiry query (release expired raters, max 20 per call), then the assignment transaction (idempotent if already assigned) |
| `GET /api/session` | 14 items as `{display_order, type}` only |
| `GET /api/pair/[n]` | only if n == current_position; returns `{display_order, type, poem_a, poem_b}`; sides from `ai_position`; no write (the UI does not call it; page `/pair/[n]` renders on the server) |
| `POST /api/response` | optional `submit_id` (idempotency key) and `timing.ms_since_shown`; a repeat with the same `submit_id` returns the same result and writes nothing; otherwise n == current_position and not answered; validates the six answers; practice (n = 0) writes no response; otherwise writes `responses/{rater_id}_{nn}`, marks the assignment answered, updates `agg`, advances `current_position` (one transaction) |
| `POST /api/finish` | optional `submit_id`; a repeat with the same key returns the same result; requires 1-13 answered; saves familiarity grid and optional texts; computes `attention_passed`; sets `complete`; merges `agg` into `counters/summary` (one optimistic commit) |

Page `/pair/[n]` (server-rendered, n == current_position) sends the current pair and every later unanswered pair of this rater as `{displayOrder, poemA, poemB}` only (sides already ordered from `ai_position`). The browser shows the next pair only after `POST /api/response` returned 200 and keeps the URL at `/pair/<current>`; a reload or the back button goes through the server's step check. After a stored finish the final page shows the thank-you text itself and sets the URL to `/thanks`.

`503 BUSY` (any write route): the database stayed too busy for the retry budget; the request is safe to repeat. The About-you page repeats it up to 4 times before asking the reader to press Next again.

Responses to rater requests never contain `id_hash`, the student ID, `ai_position`, `llm`, `llm_type`, `pair_id`, `poet`, `theme_label` or `is_mock`.

Admin (`/api/admin/...`, all guarded): `overview`, `coverage`, `raters?cursor=`, `raters/[id]`, `responses?cursor=&filters`, `export?group=complete|partial|all&file=responses|raters&excludeTest=1`, `expire` (POST, run release now), `settings` (GET, PATCH `study_open`), `admins` (GET, POST add, DELETE remove; superadmin only), `audit?cursor=`.

## 11. Export (three groups)

| group | files | raters | use |
|---|---|---|---|
| Complete | `responses_complete.csv`, `raters_complete.csv` | status = complete | main analysis |
| Partial | `responses_partial.csv`, `raters_partial.csv` | status = partial | sensitivity analysis |
| Archive | `responses_all.csv`, `raters_all.csv` | everyone | raw backup, never edited |

- Before export the server runs the expiry release. Raters still `in_progress` are not in Complete or Partial; the export page shows how many there are.
- Attention-check failures stay in Complete; `rater_attention_passed` marks them.
- Every responses file: all stored response fields + `correct` (human_guess equals the real poem's side; empty for the attention row), `rating_gap` (AI stars minus real stars), `tie` (1 if equal), `rater_status`, `rater_attention_passed`.
- `raters_*.csv`: all rater fields except `session_token_hash`, `id_hash` and `assignments` (it includes `university`, `university_other`, `department`, `department_other`); `poet_familiarity` flattened into five `fam_<poet>` columns; `flags` joined with `;`.
- Also `assignments_all.csv` (one row per rater x order) and `coverage.csv`.
- UTF-8 with BOM, CRLF line endings, RFC 4180 quoting. Option to exclude raters flagged `test`. Each export writes an audit entry. Exports are always generated fresh.

## 12. Rater experience

Language: all interface text in plain, professional English. Poems are in Bangla (`lang="bn"`). No Banglish anywhere.

Order: Welcome → Consent → University and ID → About you → Practice pair → 13 pairs (12 study + 1 attention, shuffled) → Final questions → Thank you.

**The ending is only a short thank-you.** No reveal of which poem was AI, no scores, no results, no links: "Thank you for taking part. Your answers have been saved. You can close this page now."

Eligibility page (`/eligibility`), three required questions, one per card:
1. Your university: Leading University (`leading`), Metropolitan University (`metropolitan`), Shahjalal University of Science and Technology (SUST) (`sust`), Other (`other`; then required text "Name of your university").
2. Your department: Computer Science and Engineering (CSE) (`cse`), Electrical and Electronic Engineering (EEE) (`eee`), English (`english`), Other (`other`; then required text "Name of your department"). The labels come from `form_options.json`.
3. Your student ID (text). Hint under the field: "Your ID is used only to stop the same person taking part twice. The server turns it into a code with a secret key and never saves the ID itself. The key is deleted when data collection ends."
Error for a used ID: "This student ID has already been used for this study. If you think this is a mistake, please contact the researchers at [contact email]." (`contact_email` from `consent_en.json`). Button "Next"; while the server checks it shows "Checking..." and is disabled. The two "Other" text fields show the hint "Please do not write your name, phone number or email here."

Pair page, the six required questions in this order:
1. How good is Poem A? (1-5 stars; 1 = very weak, 3 = average, 5 = very good)
2. How good is Poem B? (same)
3. Overall, which poem did you like more? (Poem A / Poem B)
4. Which poem do you think was written by a human? (Poem A / Poem B)
5. How sure are you? (linear scale 1-5; 1 = not sure at all, 5 = completely sure)
6. Did you know either poem before today? (No / Poem A / Poem B / Both)

No default answers. Submit is disabled until all six are answered. The practice pair shows a note "Practice: this pair is not recorded." The attention pair looks exactly like the others.

Background questions (all required unless marked):

| field | question | options (stored code) |
|---|---|---|
| age_band | Your age | 18-20, 21-23, 24-26, 27 or older (`18-20`, `21-23`, `24-26`, `27+`) |
| education_level | Your current level of study | Undergraduate, Postgraduate, Other (`undergraduate`, `postgraduate`, `other`) |
| lit_background | Do you study or teach Bangla literature, or write poetry professionally? | Yes / No; if Yes, required short text `lit_description` |
| bangla_reading | How often do you read anything in Bangla? | Never, Sometimes, A few times a week, Every day (`never`, `sometimes`, `weekly`, `daily`) |
| poetry_reading | How often do you read poetry? | linear scale 1 (never) to 5 (very often) |
| poetry_writing | Do you write poems? | Never, Sometimes, Often (`never`, `sometimes`, `often`) |
| ai_use | Do you use ChatGPT or similar AI chatbots? | Never, Sometimes, Often |
| first_language | Your first language | Bangla, Other (`bangla`, `other`; Other → short text `first_language_other`) |
| gender (optional) | Gender (optional) | Man, Woman, Other, Prefer not to say (`man`, `woman`, `other`, `no_answer`) |
| participated_before | Have you taken part in this study before? | Yes, No, Not sure (`yes`, `no`, `not_sure`) |

Free-text fields show the hint "Please do not write your name, phone number or email here."

Final page: "How well do you know these poets?" grid, rows = Jibanananda Das, Michael Madhusudan Dutta, Sukanta Bhattacharya, Satyendranath Dutta, Jatindranath Sengupta; columns 1-5 (1 = never heard of them, 5 = know their work well); required. Optional: "What helped you decide which poem a human wrote? (rhythm, imagery, word choice or anything else)". Optional: "Any other comments".

## 13. Visual design: a clean form, like Google Forms, with no AI slop

Layout and feel similar to Google Forms, but with NO Google logo, name, icons or other Google trademarks.

- Page background: a light neutral tint (`#F4F5F7`). One content column, max-width 720 px, centred, 16 px side padding on phones.
- Header card on the first page of each step: white card, 10 px solid accent strip on top, study title, one or two lines of description, "* Required".
- Every question is its own white card: 8 px radius, 1 px border `#DADCE0`, 24 px padding, 12 px gap between cards. Question text 16 px; required mark `*` in red.
- Poems: each in its own card titled "Poem A" / "Poem B", Bangla text 18-19 px, line-height 1.9, `white-space: pre-line`.
- Controls: native radio buttons and checkboxes styled with the accent colour; stars as 5 large tappable buttons (`aria-label="3 stars"`); linear scales as numbered radios with end labels.
- Bottom bar: primary button (filled accent, "Next" or "Submit"), and a thin progress bar with "Pair 5 of 13".
- Accent colour: one muted colour, `#3C5A80` (change in one CSS variable). Text `#202124`, secondary `#5F6368`.
- Fonts via `next/font` (self-hosted at build time, no runtime CDN): Roboto for UI, Noto Sans Bengali for poems.
- Dark mode not required.

Forbidden ("AI slop"): gradients, glassmorphism, glowing shadows, emoji, decorative icons or illustrations, hero sections, marketing copy, "✨", animated counters, confetti, typewriter effects, cards inside cards, more than one accent colour, lorem ipsum, placeholder images, exclamation marks in UI copy, words like "journey", "seamless", "unlock", "dive in". Copy is short, plain and specific.

Exceptions (Sprint 5):
1. **Admin chart palette (admin pages only)**: Charts on admin pages may use a restrained categorical palette of at most 6 muted colours (`#3C5A80`, `#C26A1B`, `#2B7A78`, `#7A4E82`, `#A63A50`, `#5F6368`), all WCAG AA against white cards and chosen for colour-blind readability, always paired with direct labels or a legend so colour is never the only cue. Participant pages keep the single accent colour (`#3C5A80`).
2. **Motion**: Subtle, purposeful Google-Forms-style interaction feedback and loading skeletons are allowed using `--motion-fast: 150ms`, `--motion-base: 200ms`, `--motion-slow: 300ms` (`cubic-bezier(0.4, 0, 0.2, 1)`), and skeleton shimmers at most `1.2s`. All motion turns off completely under `prefers-reduced-motion: reduce`, never delays navigation or saving, and never uses forbidden effects.

Accessibility: real labels for every input, visible focus ring, tap targets at least 44 px, contrast WCAG AA, works at 360 px width without horizontal scroll.

## 14. Testing

- Unit (Vitest): assignment engine 1,000 seeded runs all invariants; missing-pairs case (remove 30); release logic; attention scoring; CSV builders (BOM, quoting, derived columns).
- Integration (Firebase Emulator Suite, `firebase emulators:exec`): full rater API flow; two concurrent `background` calls never take the same last page-1 pair; transaction rollback; expiry; responses never leak secret fields; admin guard rejects missing, expired and non-allowlisted sessions; superadmin-only routes.
- `scripts/simulate.ts --raters 150 --dropout 0.08 --seed 1` against the emulator: prints page-1 coverage at 100/130/150, ratings per pair min/mean/max, invariant results, max total <= 6, reads and writes per rater, transactions, retries, final failures and route time p50/p95. `--concurrency N` starts N participants at the same moment; `--think-ms T` adds a human-like pause of 0-T ms before each step.
- `npm run perf` (emulator only): the built app with the real browser flow; reads/writes per participant, step latency, page weight (`docs/PERFORMANCE.md`).
- E2E (Playwright, emulator): one full participant run on a 360 px viewport, resume after reload, back button cannot reopen a submitted pair, already-participated message after finishing.
- ID check: unit tests for normalisation and hashing; integration tests: duplicate ID blocked, takeover after a partial or expired session, two concurrent claims of one ID (exactly one wins), release deletes only its own lock, the raw test ID never appears in any Firestore document (scan the emulator after a full run) or in any API response or log line.
- The production Firestore is never used by tests or simulation.

## 15. Environment variables

Server only: `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `SUPERADMIN_EMAIL`, `ID_HASH_KEY` (64 hex characters = 32 random bytes; create with `openssl rand -hex 32`; keep a copy in a password manager; never change it during collection). Public (Firebase web config for Auth on the admin login page only): `NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`, `NEXT_PUBLIC_FIREBASE_PROJECT_ID`. Never prefix a server secret with `NEXT_PUBLIC_`. `.env.local` is in `.gitignore`; provide `.env.example`.

## 16. Working rules for every sprint

- Read `docs/SPEC.md`, `docs/PROGRESS.md`, `docs/OPEN_QUESTIONS.md` first; run all existing tests; fix regressions before new work.
- End every sprint by updating `docs/PROGRESS.md` (what was built, how to run and test it, numbers observed, known gaps) and `docs/OPEN_QUESTIONS.md`.
- Do not start the next sprint's work.

## 17. Admin summary and motion (Sprint 5)

### Summary counters (`counters/summary`) and rebuild
- `counters/summary` keeps its existing fields and adds distribution counters updated in the same single write at finish and at release (no extra write operations):
  - `answers.<field>.<option>` for every single-choice eligibility/background question (`university`, `department`, `age_band`, `education_level`, `lit_background`, `bangla_reading`, `poetry_writing`, `ai_use`, `first_language`, `gender`, `participated_before`), counted for **complete** raters only.
  - Scale distributions `poetry_reading` (`"1"`–`"5"`) and `poet_familiarity.<poet>` (`"1"`–`"5"`), counted for **complete** raters only.
  - `free_text_counts` (`decision_reason`, `comment`) and the 5 most recent non-empty answers (`recent_decision_reasons`, `recent_comments`), counted for **complete** raters only.
  - Pair-level distributions extended in `rater.agg` (updated inside `submitPairResponse` in the same single rater write) and merged into `counters/summary` at finish or release: `stars_ai_dist` (1–5), `stars_real_dist` (1–5), `confidence_dist` (1–5), `preferred_ai` (count), and `familiar_with` (`none`, `A`, `B`, `both`).
- `scripts/rebuild-summary.ts` recomputes `counters/summary` from all `raters` and `responses` documents (runs freely against the emulator; production requires `--production` plus a matching typed/confirmed project ID).

### Admin Overview (`/admin`)
Rebuilt like the Google Forms "Responses" workspace:
- **Header (always visible)**: large `"N responses"` (`complete` raters) with small `in_progress` and `partial` counts (plus attention-failed / flagged / blocked counts), an `"Accepting responses"` switch (`study_open`, reusing the in-page `ConfirmDialog`), a `"Download"` link to `/admin/export` (no `"Delete all responses"` button anywhere in the UI), the `100 / 130 / 150` target progress bar, and the demo-data badge.
- **Read budget**: opening `/admin` still costs 2 Firestore reads (`config/study` and `counters/summary`). All Summary charts read from `counters/summary` only.
- **Summary tab**: one card per question in questionnaire order showing question text, `"n responses"`, and an inline SVG chart (no chart library):
  - Pie charts (with legend showing colour swatch, option label, count, and integer percentages summing to 100 via largest-remainder rounding) for single-choice questions, switching to horizontal bar charts if a question has more than 6 options.
  - Vertical bar charts for 1–5 scale questions (`poetry_reading`, star ratings, `confidence`, and a 5-card grid for `poet_familiarity`) with x-axis values, y-axis respondent counts, and end labels.
  - `"Preview, not results"` study cards: side-by-side AI vs Real star rating bar charts sharing the same y-axis scale, correct human-guess share by LLM type with `n`, share who preferred the AI poem, and attention-check pass rate.
  - Free-text cards (`decision_reason`, `comment`): up to 5 most recent answers as plain quotes and a `"See all"` button switching to the Question tab for that question.
  - Cards with zero data display `"No responses yet."`
- **Question tab**: dropdown of every study question; shows its summary chart on top and paginated individual answers below (20 per page, newest first, including free-text answers and `"other"` / `lit_description` texts). Rater-level questions query `raters` with `status == "complete"` and cursor pagination; never exposes `id_hash` or `session_token_hash`.
- **Individual tab**: steps through complete raters one at a time (`"3 of 118"`, `"Previous"` / `"Next"`, reading one rater and its responses per step), displaying background answers, final answers, a compact 13-response table, and `"Mark as test"` (`POST /api/admin/raters/[id]/flag-test`).

### Motion and loading (participant pages and admin)
- CSS custom properties: `--motion-fast: 150ms`, `--motion-base: 200ms`, `--motion-slow: 300ms`, `--motion-easing: cubic-bezier(0.4, 0, 0.2, 1)`.
- Subtle pointer ripple (`--motion-base`) on buttons, radio/checkbox rows, star buttons, and tabs without layout shift.
- Accent bottom-border focus expansion (`--motion-fast`) from centre outward on text inputs, textareas, and selects while keeping the visible focus ring.
- Light hover border/shadow lift (`--motion-fast`) on clickable cards without layout movement.
- Progress bar width transitions (`--motion-slow`).
- Pair page poem/question cards render immediately with no per-card entrance animation; transitioning to a new pair fades the pair content container in over `150ms` (`--motion-fast`) and scrolls to top without smooth scrolling.
- Primary submit buttons show pressed feedback and an inline `"Saving..."` label (or `"Checking..."` on eligibility) with a `16px` accent thin-ring spinner while disabled until saved; navigation starts immediately on response without waiting for any animation, and errors appear inline.
- Route transitions use `loading.tsx` skeletons matching each layout (grey blocks, shimmer `<= 1.2s`, static under reduced motion); admin overview shows chart-shaped skeletons while loading.
- Admin bar charts grow from baseline once on mount (`--motion-slow`); pie slices appear without sweeping animation; hover/tap/focus on any bar or slice displays a tooltip with label, count, and percentage.
- `@media (prefers-reduced-motion: reduce)` sets all transition and animation durations to `0s` and disables ripples and shimmers completely.
