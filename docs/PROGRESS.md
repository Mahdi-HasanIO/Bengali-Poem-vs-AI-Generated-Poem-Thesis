# Progress

## Cleanup: before

- Workspace is not a git repository (`git status` -> `fatal: not a git repository`), so no "before cleanup" commit was needed.
- `npm run build`: passed (exit 0, 22 routes built).
- `npm test`: passed (27/27 across 7 unit test files).
- `npm run test:int`: passed (13/13 across 2 integration test files).

## Cleanup plan

Unnecessary items to move into `_unused_for_now/` (keeping original relative paths):
- `public/file.svg`, `public/globe.svg`, `public/next.svg`, `public/vercel.svg`, `public/window.svg`: unused Next.js starter template SVGs (zero references in codebase).
- `Starter files v2 (docs and demo data)/`: obsolete v2 starter packet superseded by `docs/SPEC.md` and `data/`.
- `Starter files v3 (docs and demo data)/`: initial starter packet superseded by `docs/SPEC.md` and `data/`.
- `firestore-debug.log`: generated Firebase emulator log file.
- `test-results/`: generated Playwright test output folder.
- `poem-research-db-c15dc-firebase-adminsdk-fbsvc-91f000d4b2.json`: raw service-account credential JSON file in project root (values already live in `.env.local`; moving into ignored `_unused_for_now/` keeps it out of root/accidental commits while preserving it).

Items kept in place and noted under Unsure:
- `.agents/` and `skills-lock.json`: workspace agent skills configuration/lockfile (not imported by app code, kept so IDE/agent workflows stay intact).

## Cleanup: after

- Moved 10 unused items (`public/file.svg`, `public/globe.svg`, `public/next.svg`, `public/vercel.svg`, `public/window.svg`, `Starter files v2 (docs and demo data)/`, `Starter files v3 (docs and demo data)/`, `firestore-debug.log`, `test-results/`, and `poem-research-db-c15dc-firebase-adminsdk-fbsvc-91f000d4b2.json`) into `_unused_for_now/` keeping original relative paths, documented them in `_unused_for_now/MOVED_FILES.md` and `_unused_for_now/UNUSED_DEPENDENCIES.md` (0 dependencies removed), and added `_unused_for_now` to `.gitignore`, `tsconfig.json`, `eslint.config.mjs`, `vitest.config.mts`, and `playwright.config.ts`.
- Created `REAL_DATA_GUIDE.md` at the project root for non-programmers, and recorded the standalone `data_is_demo` update gap in `docs/OPEN_QUESTIONS.md`.
- `npm run lint`: passed (0 errors/warnings).
- `npm run build` (with `_unused_for_now/` present): passed (exit 0, 22 routes built).
- `npm run build` (with `_unused_for_now/` temporarily moved outside repo): passed (exit 0, 22 routes built).
- `npm test`: passed (27/27 across 7 unit test files).
- `npm run test:int`: passed (13/13 across 2 integration test files).
- `npm run test:e2e`: passed (3/3 Playwright tests).

## Sprint 4 done (admin interface, deployment checklist, final local checks)

Baseline check before Sprint 4 code changes: `npm run build`, `npm run lint`, `npm test` (27/27), `npm run test:int` (13/13), and `npm run test:e2e` (2/2) all green.

### Files created or modified

1. **Admin UI & styling (`app/admin/...`, `components/admin/...`, `app/globals.css`)**
   - `app/globals.css`: added admin layout (max-width 1200 px, top bar, left navigation, plain tables, stat cards, progress bar markers, single-hue `#3C5A80` sequential coverage scale, hatched missing cells, in-page confirmation dialog).
   - `app/admin/login/page.tsx` & `AdminLoginClient.tsx`: study title card, `"Admin sign-in"`, `"Continue with Google"` button, 403 error message, and access restriction note; passes runtime Auth emulator host when `FIREBASE_AUTH_EMULATOR_HOST` is set.
   - `app/admin/(protected)/layout.tsx`, `components/admin/AdminShell.tsx`, `components/admin/ConfirmDialog.tsx`: server-guarded layout (`requireAdminSession`), top bar (`Open`/`Closed`, `Demo data` badge, email/role, `Sign out`), and left nav (hiding `Admins` from non-superadmin users).
   - `app/admin/(protected)/page.tsx` + `OverviewClient.tsx`: 6 count cards, target progress bar (`100`/`130`/`150` markers), `"Preview, not results"` by-type table.
   - `app/admin/(protected)/coverage/page.tsx` + `CoverageClient.tsx`: 40 x 10 grid grouped by poet with LLM type labels, total vs page-1 toggle, hatched missing pairs, tap/hover detail bar, zero/cap counts, and per-LLM / per-poet bars.
   - `app/admin/(protected)/raters/page.tsx` + `RatersClient.tsx`, `[id]/page.tsx` + `RaterDetailClient.tsx`: paginated table with status filter and university/department columns, detail view with readable background labels, 14 assignments table, responses table, and `"Mark as test"` button.
   - `app/admin/(protected)/responses/page.tsx` + `ResponsesClient.tsx`: horizontally scrollable paginated table with `llm_type`, `page_type`, and `attention` filters.
   - `app/admin/(protected)/export/page.tsx` + `ExportClient.tsx`: in-progress rater count banner, `"Exclude raters marked as test"` (checked by default), Complete/Partial/Archive cards plus assignments and coverage downloads.
   - `app/admin/(protected)/settings/page.tsx` + `SettingsClient.tsx`: read-only settings table, `"Study open"` toggle with in-page `ConfirmDialog`, and `"Run expiry check now"` button.
   - `app/admin/(protected)/admins/page.tsx` + `AdminsClient.tsx`: superadmin-only (renders 403 card for normal admins), superadmin row without Remove, add-admin form with exact-Google-email note, and remove with in-page `ConfirmDialog`.
   - `app/admin/(protected)/audit/page.tsx` + `AuditClient.tsx`: paginated audit log table.

2. **Lifecycle scripts & documentation**
   - `scripts/reset-study-data.ts`: guarded by exact project ID confirmation (`--confirm <id>` or interactive prompt); deletes `raters`, `responses`, `id_locks`, and re-seeds config & counters.
   - `scripts/finalize-study.ts`: guarded by exact project ID confirmation; deletes `id_locks` and removes `id_hash` from all rater documents.
   - `package.json`: updated `test:e2e` to launch `firestore,auth` emulators; added `reset-study-data` and `finalize-study` scripts.
   - `docs/DEPLOY.md`: 9-step Firebase + Vercel deployment, reset, daily backup, and post-collection finalization checklist.
   - `docs/REVIEW_GUIDE.md`: teammate testing & feedback guide.

3. **E2E tests & final verification (`tests/e2e/admin.spec.ts`, `playwright.config.ts`)**
   - Added Auth-emulator + Firestore-emulator Playwright E2E test covering `/admin` redirect, non-admin 403, superadmin Google sign-in, all 8 admin pages, in-page confirmations, `"Mark as test"`, normal admin role restriction (`/admin/admins` 403 & no nav link), and `@axe-core/playwright` zero serious/critical violations on every admin page.

### Recorded final check results (local & Firebase emulators)
- `npm run build`: clean (0 errors).
- `npm run lint`: clean (0 errors, 0 warnings).
- `npm test`: **27/27** unit tests passing across 7 files.
- `npm run test:int`: **13/13** integration tests passing across 2 files (`rater-flow.test.ts` + `admin-flow.test.ts`).
- `npm run test:e2e`: **3/3** Playwright E2E tests passing (`admin.spec.ts` + `rater.spec.ts`), zero serious/critical axe violations across all rater & admin pages.
- **150-rater simulation & consistency check** (`--raters 150 --dropout 0.08 --seed 1`):
  - `complete: 126`, `dropout: 15`, `blocked_duplicate_id: 9`, `in_progress: 24` (15 dropouts + 9 blocked).
  - Page-1 coverage: `376/400 (94.0%)` at 100, `400/400 (100.0%)` at 130, `400/400 (100.0%)` at 150; `total` per pair `min=1, mean=4.23, max=6`, `pairs_at_zero=0`, `pairs_at_cap=95`, `coverageSumTotal=1692` (`141 * 12`), `coverageSumPage1=564` (`141 * 4`).
  - Exports matched overview: `raters_complete=126`, `responses_complete=1638` (`126 * 13`), `raters_partial=0`, `raters_all=150`, `responses_all=1723`, `assignments_all=1974` (`141 * 14`), `coverage_all=400`.
  - Full scan of all 7 Firestore collections and all 8 CSV exports found **0** raw student IDs (`SIM-*`), `id_hash`, or `session_token_hash` values.
  - `finalize-study` deleted `142` `id_locks` and stripped `id_hash` from `151` raters; `reset-study-data` cleared `151` raters and `1723` responses and re-seeded counters cleanly.
- **Lighthouse accessibility audits** (production `next start` against emulator):
  - `/`: **100**
  - `/pair/1` (active test session): **100**
  - `/admin` (authenticated admin session): **100**

### Remaining external steps (manual / live deployment)
- Run `npx firebase login && npx firebase deploy --only firestore --project poem-research-db-c15dc` and enable Firebase Authentication Google provider (plus add the Vercel domain to Authorized domains).
- Deploy the repo to Vercel with production env vars from `docs/SPEC.md` section 15, verify smoke test on Android Chrome & iPhone Safari, replace demo `/data` files (`npm run validate-data -- --production`), and run `npm run reset-study-data` before launch.

## Sprint 3 done (participant interface: clean form style, English, Bangla poems)

Baseline check before Sprint 3 code changes: `npm run build`, `npm run lint`, `npm test` (27/27), and `npm run test:int` (13/13) all green.

### Files created or modified and exported functions

1. **Dependencies, fonts, design tokens & headers**
   - `package.json`: pinned `@axe-core/playwright@4.14.1` in `devDependencies`; added `test:e2e` script (`firebase emulators:exec --project demo-bangla-poetry --only firestore "FIREBASE_PROJECT_ID=demo-bangla-poetry npm run seed-config && npx playwright test"`).
   - `app/layout.tsx`: loads `Roboto` (`--font-roboto`) and `Noto_Sans_Bengali` (`--font-bengali`) via `next/font/google` (self-hosted at build time, no runtime CDN, no Firebase client code).
   - `app/globals.css`: implements SPEC section 13 CSS tokens (`--color-bg: #f4f5f7`, `--color-surface: #ffffff`, `--color-border: #dadce0`, `--color-accent: #3c5a80`, `--color-text: #202124`, `--color-text-secondary: #5f6368`, `--color-error: #d93025`, `--color-draft-bg: #fef7c0`), 720px single-column form layout, >=44px tap targets, visible focus rings, responsive `<960px` stacked / `>=960px` side-by-side poem grid, and responsive `<560px` grid-question layout.
   - `next.config.ts`: added `Cache-Control: no-store, no-cache, must-revalidate` headers on all rater pages (`/`, `/consent`, `/eligibility`, `/about-you`, `/pair/:path*`, `/final`, `/thanks`).

2. **Server-side rater guard (`lib/auth/rater-guard.ts`)**
   - `getCanonicalRaterPath(rater)`, `resolveWelcomeState()`, `requireRaterStep(expectedStep, pairOrder?)`, `loadRaterPairForPage(displayOrder)`.
   - Enforces step order, `study_open`, session expiry release, and `eligibility_at` guard on every SSR page; never sends `id_hash`, `ai_position`, `llm`, `llm_type`, `pair_id`, `poet`, `theme_label`, `is_mock`, or `session_token_hash` to client components or HTML.

3. **Reusable form components (`components/form/`)**
   - `FormCard`, `HeaderCard`, `MessageCard`, `QuestionCard`, `RadioGroup`, `CheckboxGroup`, `StarRating`, `LinearScale`, `GridQuestion`, `TextAnswer`, `PrimaryButton`, `ProgressBar`, `PoemCard` (with `lang="bn"`).

4. **Participant pages (`app/(rater)/...`)**
   - `app/(rater)/page.tsx` (Welcome / Resume / Expired / Already Complete / Study Closed)
   - `app/(rater)/consent/page.tsx` + `ConsentForm.tsx` (`[...]` placeholders highlighted in pale yellow `#FEF7C0` when `is_draft: true`, 4 required ticks)
   - `app/(rater)/eligibility/page.tsx` + `EligibilityForm.tsx` (university, department, student ID with privacy hint, `409 ID_ALREADY_USED` error under ID field preserving selects, `"Checking..."` disabled state, clears typed ID after submit)
   - `app/(rater)/about-you/page.tsx` + `AboutYouForm.tsx` (all 10 SPEC section 12 questions, conditional text fields with privacy hints, `"Preparing your poems..."` disabled state)
   - `app/(rater)/pair/[n]/page.tsx` + `PairForm.tsx` (`n = 0..13`, practice note for `0`, `"Pair n of 13"` + progress bar, 6 required questions, client `performance.now()` + `visibilitychange` timing and answer-change tracking, `router.replace` navigation, inline retry card on transient errors, reload on `WRONG_POSITION`/`ALREADY_ANSWERED`, scroll to top on each pair)
   - `app/(rater)/final/page.tsx` + `FinalForm.tsx` (5x5 poet familiarity grid + 2 optional text fields with privacy hints)
   - `app/(rater)/thanks/page.tsx` (thank-you message card only, zero links/buttons/reveal)

5. **Playwright E2E, accessibility, leak check & visual review**
   - `playwright.config.ts` and `tests/e2e/rater.spec.ts`.
   - Captured 360px and 1280px screenshots across all pages and pairs `0..10` in `docs/screenshots/`, visually inspected against SPEC section 13 and Bangla conjunct rendering (catching and fixing mobile `GridQuestion` column clipping and 2-row `StarRating` wrapping at 360px).

### Commands to run and verify
- `npm run build`
- `npm run lint`
- `npm test` (27/27 unit tests)
- `npm run test:int` (13/13 Firestore + Auth emulator integration tests)
- `npm run test:e2e` (2/2 Playwright E2E tests against Firestore emulator with `@axe-core/playwright`, leak checks, 360px/768px/1280px overflow checks, and screenshot capture)

### Known gaps (deferred to Sprint 4 by design)
- Styled Admin UI pages (`overview`, `coverage`, `raters`, `responses`, `export`, `settings`, `admins`, `audit`) and `REVIEW_GUIDE.md` are Sprint 4.
- `scripts/finalize-study.ts` (post-collection deletion of `id_locks` and `id_hash`) remains to be added in Sprint 4 / launch prep.

## Sprint 2 done (admin backend: Google sign-in, superadmin, admin API, export, backup)

Baseline check before Sprint 2 code changes: `npm run build`, `npm test` (19/19 across 5 files), and `npm run test:int` (8/8 in `rater-flow.test.ts`) all green.

### Files created or modified and exported functions

1. **Dependencies & emulator / Next.js configuration**
   - `package.json`: pinned `firebase@13.4.0`; updated `test:int` to `firebase emulators:exec --project demo-bangla-poetry --only firestore,auth "npx vitest run --no-file-parallelism tests/integration"`; wired `backup`, `restore-to-emulator`, and `add-test-admin` scripts.
   - `firebase.json`: added Auth emulator (`port: 9099`).
   - `.gitignore`: added `/backups/`.
   - `.env.example`: documented optional local `FIREBASE_AUTH_EMULATOR_HOST` and `NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST`.
   - `next.config.ts`: added `X-Robots-Tag: noindex, nofollow` headers on `/admin/:path*` and `/api/admin/:path*`.
   - `app/robots.ts`: disallows `/admin` and `/api/admin`.
   - `firestore.indexes.json`: added composite indexes for paginated admin `raters` and `responses` queries.

2. **Admin auth & email validation (`lib/auth/email.ts`, `lib/auth/admin.ts`, `lib/api/admin-response.ts`)**
   - `lib/auth/email.ts`: `normalizeAndValidateEmail(raw)` (trimmed, lowercased, valid email, max 254 chars) and `EmailValidationError`.
   - `lib/auth/admin.ts`: `getSuperadminEmail()`, `checkAdminAllowlist(email)`, `loginWithIdToken(idToken)` (verifies ID token with `checkRevoked=true`, enforces `email_verified === true` and `google.com` provider, issues 8-hour `__session` cookie, updates `uid` and `last_login_at` on `admins/{email}` for normal admins — superadmin has no `admins/{email}` doc per SPEC section 7 — and writes `login` audit), `requireAdminSession`, `requireAdmin`, `logoutAdminSession`, `addAllowlistedAdmin`, `removeAllowlistedAdmin` (deletes `admins/{email}`, calls `revokeRefreshTokens(uid)`, audits `remove_admin`; superadmin cannot be added or removed).
   - `lib/api/admin-response.ts`: `adminError`, `handleAdminRouteError`.

3. **Admin Firestore operations (`lib/db/admin-operations.ts`, re-exported via `lib/db/index.ts`)**
   - `writeAdminAudit`, `getAdminDoc`, `listAdmins`, `updateAdminLogin`, `createAdminDoc`, `deleteAdminDoc`, `releaseAllExpiredRaters`, `listRatersPage`, `getRaterDetail`, `flagRaterTest`, `listResponsesPage`, `listAuditPage`, `setStudyOpen`, `countInProgressRaters`, `fetchRatersForExport`, `fetchAllResponsesForExport`.

4. **CSV export module (`lib/export/csv.ts`)**
   - `escapeCsvField`, `formatCsvRow`, `buildCsv`, `createCsvStream` (UTF-8 BOM `\uFEFF`, CRLF `\r\n`, RFC 4180 quoting).
   - `poetFamiliarityColumn`, `filterRatersForExport`, `getExportFilename`, `getRatersCsvHeaders`, `buildRatersCsvRows`, `RESPONSES_CSV_HEADERS`, `computeResponseDerivedFields` (`correct`, `rating_gap`, `tie`), `buildResponsesCsvRows`, `ASSIGNMENTS_CSV_HEADERS`, `buildAssignmentsCsvRows`, `COVERAGE_CSV_HEADERS`, `buildCoverageCsvRows`.

5. **Admin API routes (`app/api/admin/...`) & minimal unstyled pages**
   - `app/api/admin/session/route.ts` (`POST`, `DELETE`)
   - `app/api/admin/overview/route.ts` (`GET`: 2 Firestore reads — `config/study` + `counters/summary`)
   - `app/api/admin/coverage/route.ts` (`GET`: 1 Firestore read — `counters/coverage`)
   - `app/api/admin/raters/route.ts` (`GET`: 50/page cursor + `status` filter)
   - `app/api/admin/raters/[id]/route.ts` (`GET`: omits `session_token_hash` and `id_hash`; includes assignments with `pair_id`/`llm`/`ai_position` and responses)
   - `app/api/admin/raters/[id]/flag-test/route.ts` (`POST`: adds `test` flag)
   - `app/api/admin/responses/route.ts` (`GET`: 50/page cursor + `llm_type`, `page_type`, `attention` filters)
   - `app/api/admin/export/route.ts` (`GET`: runs full expiry release first, streams CSV, writes `export` audit)
   - `app/api/admin/export/status/route.ts` (`GET`: returns `in_progress_count`)
   - `app/api/admin/expire/route.ts` (`POST`: releases all expired raters, audits `run_expiry`)
   - `app/api/admin/settings/route.ts` (`GET`, `PATCH` `study_open` only)
   - `app/api/admin/admins/route.ts` (`GET`, `POST`, `DELETE`, `superadminOnly: true`)
   - `app/api/admin/audit/route.ts` (`GET`: 50/page cursor, newest first)
   - `app/admin/login/page.tsx`: ONLY file importing `firebase/app` and `firebase/auth` ("Continue with Google" popup + redirect fallback).
   - `app/admin/(protected)/layout.tsx` & `app/admin/(protected)/page.tsx`: server-side `requireAdminSession` redirect to `/admin/login`.

6. **Scripts & deployment docs**
   - `scripts/backup.ts`: reads all 7 collections (including `id_locks` in JSON only), writes `backups/YYYY-MM-DD/backup-YYYY-MM-DD.json` + the 6 CSV files, prints counts.
   - `scripts/restore-to-emulator.ts`: emulator-only restore from backup JSON.
   - `scripts/add-test-admin.ts`: emulator-only Auth user + `admins/{email}` creator.
   - `docs/DEPLOY.md`: documented daily backup schedule and emulator restore verification.

7. **Tests (`tests/`)**
   - `tests/unit/admin-email.test.ts` (3 tests) and `tests/unit/csv.test.ts` (5 tests).
   - `tests/integration/admin-flow.test.ts` (5 emulator integration tests covering Auth emulator Google/non-Google/unverified logins, 401 unauthenticated checks across all routes, superadmin-only protection & immediate removal rejection, read-budget assertions overview=2 / coverage=1, and CSV export round-trip with Bangla, derived fields, expiry release, and `excludeTest`).

### Commands to run and verify
- `npm run build`
- `npm run lint`
- `npm test` (27 unit tests across 7 files)
- `npm run test:int` (13 integration tests across 2 files against Firestore + Auth emulators)
- `npm run backup` (production via `.env.local`, or inside `firebase emulators:exec`)
- `npx firebase emulators:exec --only firestore "npm run restore-to-emulator -- --file backups/YYYY-MM-DD/backup-YYYY-MM-DD.json"`
- `npx firebase emulators:exec --project demo-bangla-poetry --only firestore,auth "npm run add-test-admin -- --email admin@example.com"`

### Observed verification numbers (150-rater simulation + HTTP/backup check)
- Simulation (`--raters 150 --dropout 0.08 --seed 1`): 150 raters (`complete: 126`, `dropout: 15`, `blocked_duplicate_id: 9`); page-1 coverage `376/400 (94.0%)` at 100, `397/400 (99.3%)` at 130, `397/400 (99.3%)` at 150; `total` per pair `min=1, mean=4.23, max=6`; per-rater and global invariants PASS.
- Backup & restore counts: `config: 1, counters: 2, raters: 150, responses: 1723, admins: 1, id_locks: 141`; 6 CSV files generated and all 7 collections restored cleanly into the Firestore emulator.
- Export row counts matched `overview` counts (`raters_complete.csv`: 126, `responses_complete.csv`: 1638 = 12 * 126 study + 126 attention, `raters_partial.csv`: 0, `raters_all.csv`: 150).

### Known gaps (deferred to later sprints by design)
- `scripts/finalize-study.ts` (post-collection deletion of `id_locks` and `id_hash`) is deferred until deployment/collection closeout.
- Styled Rater UI pages (`consent`, `eligibility`, `about-you`, `pair/[n]`, `final`, `thanks`) and Playwright E2E tests are Sprint 3.
- Styled Admin UI pages (`overview`, `coverage`, `raters`, `responses`, `export`, `settings`, `admins`, `audit`) and `REVIEW_GUIDE.md` are Sprint 4.

## Sprint 1b done (student-ID check)

Baseline check before code changes: `npm run build`, `npm test` (12/12), and `npm run test:int` (5/5) all green.

### Files created or modified and exported functions

1. **Data layer & validation**
   - `lib/data/schemas.ts`: added `FormOptionSchema`, `FormOptionsSchema`, `FormOptions`; extended `ConsentSchema` (`contact_email`) and `StudyConfigFileSchema` (`id_min_length`, `id_max_length`).
   - `lib/data/loader.ts`: added `getFormOptions()`; updated `validateDataDirectory` for `form_options.json` (non-empty, unique codes, last entry `other`), `id_min_length`/`id_max_length` bounds, and `--production` failure when `consent_en.json` still contains `[...]` placeholders.
   - `scripts/validate-data.ts`: logs `universities` and `departments` counts and placeholder errors in `--production`.

2. **ID hashing (`lib/auth/idhash.ts`, `import "server-only"`)**
   - `IdHashConfigError`, `IdValidationError`
   - `getIdHashKey()`: validates 64-hex-char `ID_HASH_KEY` (fails closed).
   - `normaliseStudentId(raw, bounds?)`: validates allowed characters/length and normalises (`trim`, uppercase, strip spaces/hyphens/slashes).
   - `universityKey(code, other?)`: returns option code or `other:<lowercased collapsed university_other>`.
   - `computeIdHash(keyHex, univKey, rawId, bounds?)`: `HMAC_SHA256(key, universityKey + "|" + normalisedId)` lowercase hex.

3. **Firestore layer (`lib/db/`)**
   - `lib/db/types.ts`: added `IdLockDoc`, `id_min_length`/`id_max_length` on `StudyConfigDoc`, `blocked_duplicate_id` on `SummaryDoc`, eligibility fields (`university`, `university_other`, `department`, `department_other`, `id_hash`, `eligibility_at`) on `RaterDoc`; removed `field_of_study`.
   - `lib/db/collections.ts`: added `idLocksCollection()`, `idLockRef(idHash)`.
   - `lib/db/operations.ts`: added `claimEligibility(params)` (single-transaction lock claim, `ID_ALREADY_USED` blocking with `blocked_duplicate_id` flag + summary increment, partial/expired lock takeover); enforced `eligibility_at` (`ELIGIBILITY_REQUIRED`) and removed `field_of_study` in `assignRaterBackground`; updated `releaseSingleRater` to delete `id_locks/{id_hash}` only when owned by the released rater; added `blocked_duplicate_id: 0` in `seedInitialDocs` and cleared `id_locks` on `--force` (emulator only).
   - `.env.example`: added `ID_HASH_KEY`.

4. **Release logic (`lib/study/release.ts`)**
   - Updated `ReleasableRater` and `planRelease` to carry `id_hash`.

5. **Rater routes & serializer**
   - `lib/api/rater-response.ts`: added `ID_ALREADY_USED` and `ELIGIBILITY_REQUIRED`, added `id_hash` and `student_id` to `FORBIDDEN_RATER_KEYS`, handled `IdHashConfigError` with 500 generic message and `IdValidationError` with 400 `INVALID_INPUT`, added `serializeEligibilityResponse()`, added `"eligibility"` step to `serializeEntryResponse()`.
   - `app/api/eligibility/route.ts`: `POST` handler validating university/department/student ID and executing `claimEligibility`.
   - `app/api/consent/route.ts`: fails closed if `ID_HASH_KEY` is missing or malformed.
   - `app/api/entry/route.ts`: returns `step: "eligibility"` when `eligibility_at` is null.
   - `app/api/background/route.ts`: removed `field_of_study`.

6. **Tests & simulation**
   - `tests/unit/idhash.test.ts`: 7 tests covering normalisation, university key, `other` spacing/case, determinism, key validation, and error safety.
   - `tests/unit/release.test.ts`, `tests/unit/data.test.ts`: updated for `id_hash`, `form_options.json`, `contact_email`, `id_min_length`/`id_max_length`, and `--production` placeholder checks.
   - `tests/integration/rater-flow.test.ts`: 8 emulator integration tests including full flow with eligibility, duplicate block (`409 ID_ALREADY_USED`), `ELIGIBILITY_REQUIRED`, missing `ID_HASH_KEY` fail-closed 500, partial & 3h-expired takeover, concurrent ID claims, release lock ownership preservation, and full Firestore + log scan for raw student IDs.
   - `scripts/simulate.ts`: added unique synthetic student IDs, `--duplicate-rate 0.05`, and blocked duplicate reporting.

### Observed simulation numbers (`--raters 150 --duplicate-rate 0.05`)
- Raters simulated: 150 (126 complete, 15 dropout, 9 `blocked_duplicate_id` [6.0%], `summary_blocked = 9`)
- Page-1 coverage: 376/400 (94.0%) at 100 raters; 398/400 (99.5%) at 130 raters; 398/400 (99.5%) at 150 raters
- Ratings per pair (`total`): `min = 1`, `mean = 4.23`, `max = 6` (`cap = 6`)
- Per-rater invariants: PASS
- Global invariants: PASS
- Firestore reads/writes per rater: `reads = 61.9`, `writes = 43.9` (total `reads = 9285`, `writes = 6583`)

### Known gaps (deferred to later sprints by design)
- `scripts/finalize-study.ts` (post-collection cleanup of `id_locks` and `id_hash`) and admin/export routes are Sprint 2.
- Rater UI pages (`consent`, `eligibility`, `about-you`, `pair/[n]`, `final`, `thanks`) and Playwright E2E tests are Sprint 3.
- Admin UI and deployment guide are Sprint 4.

## Sprint 1 done

### Environment note
- The Firebase Firestore Emulator requires **Java 11+** (tested with OpenJDK 21).

### Files created and exported functions

1. **Project setup & Firestore config**
   - `package.json`: exact pinned dependency and devDependency versions; scripts `dev`, `build`, `start`, `lint`, `test`, `test:int`, `validate-data`, `seed-config`, `simulate`, `backup`.
   - `firebase.json`: Firestore emulator only (`127.0.0.1:8080`, referencing `firestore.rules` and `firestore.indexes.json`).
   - `firestore.rules`: denies all client reads and writes (`allow read, write: if false;`).
   - `firestore.indexes.json`: composite indexes for `raters (status ASC, session_started_at ASC)` and `responses (rater_id ASC, display_order ASC)`.
   - `.env.example`, `.gitignore` (`.env.local` and emulator debug logs ignored).
   - `next.config.ts`, `vitest.config.mts`.

2. **Data layer (`lib/data/`)** (all start with `import "server-only"`)
   - `lib/data/schemas.ts`: `LlmTypeSchema`, `PoemSchema`, `ModelSchema`, `PairSchema`, `SpecialItemSchema`, `ConsentSchema`, `StudyConfigFileSchema`, plus inferred TypeScript types.
   - `lib/data/loader.ts`: `getPoems()`, `getPairs()`, `getPairById(id)`, `getPairsByIdMap()`, `getModels()`, `getSpecialItem(id)`, `getConsent()`, `getDefaultConfig()`, `getDataVersion()`, `getPoetNames()`, `computeDataVersion(pairs)`, `validateDataDirectory(dataDir, options)`.
   - `lib/data/index.ts`: barrel re-exports.
   - `docs/DATA_REPLACEMENT.md`: step-by-step guide to replacing demo `/data` files with real study files.

3. **Study logic (`lib/study/`)** (pure functions, injectable `rng()`)
   - `lib/study/rng.ts`: `createSeededRng(seed)`, `cryptoRng()`, `shuffle(items, rng)`, `randId(length, alphabet, rng)`, `generateRaterId(rng)`, `generateSessionToken()`.
   - `lib/study/assign.ts`: `buildAssignment({ pairs, coverage, config, rng, now })`, `AssignmentFailedError`.
   - `lib/study/release.ts`: `createEmptyAgg()`, `isRaterExpired(rater, nowMs, reservationHours)`, `planRelease(rater, nowMs, config)`.
   - `lib/study/invariants.ts`: `checkInvariants(items, pairsById, config)`, `checkGlobalInvariants(raters, coverage, config)`.
   - `lib/study/scoring.ts`: `attentionPassed(response, brokenSide)`.

4. **Firestore layer (`lib/db/`)** (all start with `import "server-only"`)
   - `lib/db/metrics.ts`: `recordRead(count)`, `recordWrite(count)`, `getDbMetrics()`, `resetDbMetrics()`.
   - `lib/db/firestore.ts`: `getAdminApp()`, `getDb()`, `timestampFromMillis(ms)`, `nowTimestamp()`, `timestampToIso(ts)`.
   - `lib/db/types.ts`: typed document models (`StudyConfigDoc`, `CoverageDoc`, `SummaryDoc`, `RaterDoc`, `RaterAssignmentDoc`, `ResponseDoc`, `AdminDoc`, `AdminAuditDoc`, etc.).
   - `lib/db/collections.ts`: `studyConfigRef()`, `coverageRef()`, `summaryRef()`, `ratersCollection()`, `raterRef(raterId)`, `responsesCollection()`, `responseRef(responseId)`, `adminsCollection()`, `adminRef(email)`, `adminAuditCollection()`.
   - `lib/db/operations.ts`: `StudyError`, `getStudyConfig()`, `getCoverage()`, `getSummary()`, `getRater(raterId)`, `getResponsesForRater(raterId)`, `createRaterWithConsent(params)`, `releaseSingleRater(raterId, nowMs, reservationHours)`, `releaseExpiredRaters(nowMs, reservationHours, limit)`, `assignRaterBackground(params)`, `stampPairShown(params)`, `submitPairResponse(params)`, `finishRater(params)`, `seedInitialDocs(params)`.
   - `lib/db/index.ts`: barrel re-exports.

5. **Rater session auth & response serializer (`lib/auth/`, `lib/api/`)**
   - `lib/auth/rater.ts`: `RATER_COOKIE_NAME`, `hashSessionToken(token)`, `verifySessionToken(token, expectedHash)`, `parseSessionCookieValue(rawValue)`, `readRaterCredentials(request)`, `readRater(request)`, `setRaterCookie(response, raterId, token)`, `parseUserAgent(userAgent)`.
   - `lib/api/rater-response.ts`: `serializeRaterJson(payload, status)`, `apiError(status, code, message)`, `handleRouteError(err)`, `serializeEntryResponse`, `serializeConsentResponse`, `serializeBackgroundResponse`, `serializeSessionResponse`, `serializePairResponse`, `serializeSubmitResponse`, `serializeFinishResponse`.

6. **Rater API route handlers (`app/api/...`)**
   - `app/api/entry/route.ts` (`GET`)
   - `app/api/consent/route.ts` (`POST`)
   - `app/api/background/route.ts` (`POST`)
   - `app/api/session/route.ts` (`GET`)
   - `app/api/pair/[n]/route.ts` (`GET`)
   - `app/api/response/route.ts` (`POST`)
   - `app/api/finish/route.ts` (`POST`)

7. **Placeholder home page**
   - `app/(rater)/page.tsx`: renders `"UI comes in sprint 3"`.

8. **Scripts (`scripts/`)**
   - `scripts/validate-data.ts`
   - `scripts/seed-config.ts`
   - `scripts/simulate.ts`

9. **Tests (`tests/`)**
   - `tests/unit/assign.test.ts`, `tests/unit/release.test.ts`, `tests/unit/scoring.test.ts`, `tests/unit/data.test.ts`
   - `tests/integration/rater-flow.test.ts`

### Commands to run and verify
- `npm run validate-data` (and `npm run validate-data -- --production`, which fails on demo `is_mock: true`)
- `npm run build`
- `npm run lint`
- `npm test` (Vitest unit suite)
- `npm run test:int` (Firestore emulator integration suite via `firebase emulators:exec`)
- `npx firebase emulators:exec --only firestore "npm run seed-config"` (or with `--force`)
- `npx firebase emulators:exec --only firestore "npm run simulate -- --raters 150 --dropout 0.08 --seed 1"`

### Observed simulation numbers (`--raters 150 --dropout 0.08 --seed 1`)
- Raters simulated: 150 (136 complete, 14 dropout)
- Page-1 coverage at 100 raters: 400/400 (100.0%)
- Page-1 coverage at 130 raters: 400/400 (100.0%)
- Page-1 coverage at 150 raters: 400/400 (100.0%)
- Ratings per pair (`total`): `min = 1`, `mean = 4.50`, `max = 6` (`cap = 6`)
- Per-rater invariants: PASS (0 failures)
- Global invariants: PASS
- Firestore reads/writes per rater: `reads = 62.9`, `writes = 44.7` (total `reads = 9438`, `writes = 6707`)

### Known gaps (deferred to later sprints by design)
- Admin auth, admin routes, CSV export, and `scripts/backup.ts` are Sprint 2.
- Rater UI pages (`consent`, `about-you`, `pair/[n]`, `final`, `thanks`) and Playwright E2E tests are Sprint 3.
- Admin UI and production deployment guide (`DEPLOY.md`, `REVIEW_GUIDE.md`) are Sprint 4.
