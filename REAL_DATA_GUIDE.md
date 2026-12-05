# Real Data Guide

This guide explains, step by step and without assuming programming background, how to replace the demo poems and demo AI outputs in `data/` with your real study dataset and switch the live app from **Demo mode** to **Real study mode**.

---

## 1. The files you must edit

All study content lives in JSON files inside the `data/` folder. Do not change filenames or top-level field names.

### Core dataset files
1. **`data/poems.json`** — Your 40 real Bangla poems (one JSON object per poem).
   - Required fields per entry:
     - `"poem_id"`: Unique ID such as `"P01"` through `"P40"`.
     - `"poet"`: Poet name (e.g. `"Jibanananda Das"`).
     - `"source_id"`: Source code from your corpus (e.g. `"JD_C22"`).
     - `"source_title"`: Bangla poem title.
     - `"theme_label"`: Theme description.
     - `"real_poem"`: Full poem text, with lines separated by `\n`. Must not be empty.
     - `"line_count"`: Whole number (> 0) of lines in the real poem.

2. **`data/models.json`** — Your 10 tested LLMs (one JSON object per model).
   - Required fields per entry:
     - `"model_id"`: Unique ID such as `"LLM_01"` through `"LLM_10"`.
     - `"repo_id"`: Model repository name (e.g. `"google/gemma-4-E2B-it"`).
     - `"llm_type"`: Must be **exactly** `"Bangla-specific"` or `"Multilingual"`.
     - `"family"`, `"params_claimed"`, `"license"`: Descriptive strings.

3. **`data/pairs.json`** — Up to 400 poem–AI pairs (40 poems × 10 models).
   - Each entry links one entry from `poems.json` and one entry from `models.json`:
     - `"pair_id"`: Unique ID such as `"P01_LLM_01"`.
     - `"poem_id"`: Must match a `"poem_id"` in `data/poems.json`.
     - `"poet"`, `"source_id"`, `"source_title"`, `"theme_label"`: Poem metadata matching `poems.json`.
     - `"llm"`: Must match a `"model_id"` in `data/models.json`.
     - `"llm_type"`: Must match `"llm_type"` in `data/models.json` (`"Bangla-specific"` or `"Multilingual"`).
     - `"family"`, `"params_claimed"`, `"license"`: Model metadata.
     - `"real_poem"`: Non-empty text of the real poem (lines separated by `\n`).
     - `"ai_poem"`: Non-empty text of the AI-generated poem (lines separated by `\n`). **Must contain between 4 and 8 non-empty lines.**
     - `"ai_lines"`: Whole number between `4` and `8`.
     - `"ai_words"`: Whole number (>= 0).
     - `"seed"`, `"attempts_used"`: Whole numbers (>= 0) or `""`.
     - `"params_b"`, `"bn_ratio"`, `"ttr"`, `"gen_time_s"`, `"dtype_or_quant"`: Numbers, strings, or `""` if not applicable.
     - `"model_revision"`: Exact model checkpoint/revision string (or `""` if unknown — see Section 2).
     - `"is_mock"`: Must be `false` for real data (see Section 2).

4. **`data/special_items.json`** — The two fixed items shown to every participant:
   - `"PRACTICE_1"` (`"kind": "practice"`): Warm-up pair shown first (not scored). Keep `"broken_side": null`. (Before launch, replace `"poem_a"` with a real poem outside the 5 study poets and `"poem_b"` with an AI poem on the same theme.)
   - `"ATTN_1"` (`"kind": "attention"`): Attention check item shown in the middle of the study. One poem is normal and one side (`"broken_side"`: `"A"` or `"B"`) contains obviously non-poetic/garbled text.
   - Note: `PRACTICE_1` is not written into `responses` (the attention check is written with `is_attention_check: true`), and both must keep non-empty `"poem_a"` and `"poem_b"` texts.

### Study text, config, and dropdowns
5. **`data/consent_en.json`** — Study title, researchers line, sections (`heading` / `body`), 4 consent checkboxes (`ticks`), `thank_you` message, and `contact_email`.
6. **`data/config.json`** — Study-wide settings (`study_open`, `data_is_demo`, `consent_version`, etc.).
7. **`data/form_options.json`** *(optional)* — Dropdown choices for `"universities"` and `"departments"` shown on the eligibility page.

---

## 2. All demo flags and placeholders you must change

Before launching to real participants, check and update all four places below:

1. **`data/pairs.json`**
   - Change `"is_mock": true` to `"is_mock": false` on every pair (all 400 demo entries currently have `true`).
   - Replace `"model_revision": "DEMO"` on every pair with your real model revision/tag (or `""` if you do not have one).

2. **`data/special_items.json`**
   - Replace the demo texts in `"PRACTICE_1"` (`poem_a`, `poem_b`) and `"ATTN_1"` (`poem_a`, keeping `poem_b` broken or updating `"broken_side"` to match `"A"` or `"B"`), update `"note"` if helpful, and set `"is_mock": false` on both items.

3. **`data/consent_en.json`**
   - Replace all bracketed placeholders (`[...]`) across the file:
     - `"researchers"`: replace `[PI name]` and `[supervisor name]`
     - `"sections"` -> `"What you will do"`: review `[15-20]` minutes
     - `"sections"` -> `"Risks and benefits"`: replace `[add any honorarium here]`
     - `"sections"` -> `"Contact"`: replace `[PI name, mobile, email]` and `[REC contact]`
     - `"contact_email"`: replace `[contact email]`
   - Review `"title"`, `"sections"`, `"ticks"`, and `"thank_you"`.
   - Change `"is_draft": true` to `"is_draft": false`.
   - If you change `"version"` in `data/consent_en.json` (currently `"v1-2026-12"`), update `"consent_version"` in `data/config.json` to match.

4. **`data/config.json`**
   - Change `"data_is_demo": true` to `"data_is_demo": false`.
   - Set `"study_open": true` when you are ready for participants to start (or leave `false` until right before opening, then flip it on in the Admin **Settings** page).

> **Important note about `data_is_demo` in the live database:**
> Just editing `data/config.json` on your computer does **not** automatically change `data_is_demo` inside a Firestore database that was already seeded for testing. Running `npm run seed-config` without extra flags skips documents that already exist, while `npm run reset-study-data` wipes all test raters, responses, and duplicate-ID locks and writes the new config and fresh counters (which is normally what you want before opening real data collection — see Step 5 below).

---

## 3. Exact commands to run, in order

Open a terminal inside the project folder and run each command below in order.

### Step 1: Validate JSON format and cross-file links
```bash
npm run validate-data
```
Make sure this finishes with `Validation PASSED.` and fix any `ERROR:` lines first.

### Step 2: Validate production readiness
```bash
npm run validate-data -- --production
```
This extra check fails if any pair or special item still has `"is_mock": true`, or if `data/consent_en.json` still contains `[...]` placeholders. It also prints `WARN:` lines if `"is_draft": true` or `"data_is_demo": true` are still set. Make sure it finishes with `Validation PASSED (production mode).` and no demo warnings.

### Step 3: Dry-run the 150-rater assignment simulation locally
```bash
npm run simulate
```
This runs completely locally in memory (it does **not** touch Firestore) and checks that 150 simulated raters can be assigned cleanly with your real pairs without breaking study balance rules. Look for `Per-rater invariants: PASS` and `Global invariants: PASS`.

### Step 4: (Optional safety step) Back up your existing Firestore database
If your live Firebase project already contains demo data or test runs you want to save before resetting:
```bash
npm run backup
```
This saves raw JSON collections and CSV files into a dated folder under `backups/`.

### Step 5: Push the real configuration and pair coverage to Firestore
Choose **one** of these two options:
- **If Firestore has never been seeded yet (completely empty database):**
  ```bash
  npm run seed-config
  ```
- **If Firestore was already used for demo/testing (most common):**
  ```bash
  npm run reset-study-data -- --confirm YOUR_FIREBASE_PROJECT_ID
  ```
  Replace `YOUR_FIREBASE_PROJECT_ID` with your real project ID (for example `poem-research-db-c15dc`).
  *(Warning: `reset-study-data` deletes all existing `raters`, `responses`, and `id_locks` documents in Firestore and resets `counters/coverage` and `counters/summary` to zero so your real data starts completely clean.)*

### Step 6: Redeploy the web app
Because Next.js reads `poems.json`, `pairs.json`, `models.json`, `special_items.json`, `consent_en.json`, and `form_options.json` from the `data/` folder inside your deployed app, **you must redeploy to Vercel** (for example push your updated files to GitHub if auto-deploy is connected, or run `npx vercel --prod`).

### Step 7: Verify in the Admin panel
Open `https://your-site/admin` and verify:
1. The top bar **no longer** shows the `Demo data` badge.
2. **Overview** shows zero counts (`0` complete, `0` in progress) and **Coverage** shows `0` ratings on your real pairs (and hatched cells only for any genuinely missing poem–LLM pairs).
3. **Settings** shows the expected `data_version` and `study_open` status.

---

## 4. How to handle fewer than 400 pairs

Sometimes a few poem–LLM generations fail or fail screening, leaving fewer than 400 entries in `data/pairs.json` (for example 360 or 385 pairs).

### What the code supports out of the box
- **`validate-data` allows fewer than 400 pairs:** It prints `WARN: pairs.json has <N> pairs (fewer than 400)` as a warning only, not an error.
- **Database seeding (`seed-config` / `reset-study-data`)** creates coverage counters only for the pairs actually present in `data/pairs.json`.
- **Admin Coverage grid** automatically renders any missing `(poem, LLM)` combination as a hatched cell and displays counts of zero-rating and capped pairs below the grid.
- **The assignment engine** draws candidates only from `data/pairs.json`.

### What the assignment code requires (limits to watch)
Looking at `lib/study/assign.ts`, every participant session is hard-constrained by `data/config.json`:
1. Each rater sees **12 distinct poems** (`pairs_page1: 4` + `pairs_page2: 8`, never the same `poem_id` twice in one session).
2. Each rater must receive **6 `"Bangla-specific"`** pairs (2 on Page 1, 4 on Page 2) and **6 `"Multilingual"`** pairs (2 on Page 1, 4 on Page 2).
3. Each rater can receive at most **`max_per_llm: 2`** pairs from any single LLM, so at least **3 `"Bangla-specific"` models** and **3 `"Multilingual"` models** must still have eligible pairs under `cap_per_pair` (`6`).
4. Each pair stops being assigned once its total count reaches `cap_per_pair` (`6`).

Because of rules 1–4:
- Total maximum study ratings is `number_of_pairs × 6`. With fewer than 400 pairs, total participant capacity shrinks proportionally (roughly `pairs.length × 6 / 12` raters maximum in theory, and slightly fewer in practice near the end when remaining un-capped pairs no longer span 12 distinct poems or the required LLM types).
- Near the end of collection, if fewer than 12 distinct eligible poems or too few models remain under the cap, the assignment engine stops cleanly with an internal `ASSIGNMENT_FAILED` error (participants see a closed/unavailable message) rather than breaking balance rules.
- **Always run `npm run simulate` after reducing `pairs.json`** so you can see in advance how many complete raters your exact pair subset supports cleanly.

---

## 5. Common mistakes and exact validator errors

If `npm run validate-data` or `npm run validate-data -- --production` fails, match the message you see against this list:

| Mistake | Exact message printed by `validate-data` | What to fix |
| --- | --- | --- |
| Left `"is_mock": true` on pairs | `ERROR: Production validation failed: <N> pairs still have is_mock: true` | Set `"is_mock": false` on all items in `data/pairs.json`. |
| Left `"is_mock": true` on practice/attention | `ERROR: Production validation failed: <N> special items still have is_mock: true` | Set `"is_mock": false` on all items in `data/special_items.json`. |
| Left `[...]` placeholder in consent info | `ERROR: Production validation failed: consent_en.json still contains placeholders: ...` | Replace every `[...]` value in `data/consent_en.json`. |
| Left `is_draft: true` in consent | `WARN: consent_en.json still has is_draft: true` | Set `"is_draft": false` in `data/consent_en.json`. |
| Left `data_is_demo: true` in config | `WARN: config.json still has data_is_demo: true` | Set `"data_is_demo": false` in `data/config.json`. |
| Fewer than 400 pairs (warning only) | `WARN: pairs.json has <N> pairs (fewer than 400)` | Safe if intentional; run `npm run simulate` to verify capacity. |
| AI poem has fewer than 4 or more than 8 lines | `ERROR: Pair <pair_id> ai_poem has <N> lines (expected 4-8)` | Ensure `"ai_poem"` has 4–8 non-empty lines separated by `\n`. |
| `"ai_lines"` field is outside 4–8 | `ERROR: Pair <pair_id> ai_lines is <N> (expected 4-8)` | Set `"ai_lines"` to the actual line count (4–8). |
| Typo in `"poem_id"` in `pairs.json` | `ERROR: Pair <pair_id> references unknown poem_id <poem_id>` | Match `"poem_id"` exactly to `data/poems.json`. |
| Typo in `"llm"` in `pairs.json` | `ERROR: Pair <pair_id> references unknown model <llm>` | Match `"llm"` exactly to `"model_id"` in `data/models.json`. |
| `"llm_type"` disagrees with `models.json` | `ERROR: Pair <pair_id> has llm_type "<A>" but models.json has "<B>"` | Use exact `"Bangla-specific"` or `"Multilingual"` matching `models.json`. |
| Empty poem text | `ERROR: Empty real_poem in poems.json for <poem_id>` / `ERROR: Pair <pair_id> has empty real_poem` / `ERROR: Pair <pair_id> has empty ai_poem` / `ERROR: Special item <item_id> has empty poem text` | Fill in the missing Bangla poem text. |
| Attention check missing `"broken_side"` | `ERROR: Attention item <item_id> must define broken_side "A" or "B"` | Set `"broken_side"` to `"A"` or `"B"` on `ATTN_1` in `data/special_items.json`. |
| Missing `PRACTICE_1` or `ATTN_1` | `ERROR: special_items.json must include PRACTICE_1 with kind 'practice'` / `ERROR: special_items.json must include ATTN_1 with kind 'attention'` | Keep `"PRACTICE_1"` and `"ATTN_1"` IDs and kinds in `data/special_items.json`. |
| Duplicate IDs | `ERROR: Duplicate poem_id in poems.json: ...` (or `Duplicate model_id`, `Duplicate pair_id`, `Duplicate item_id`) | Ensure every ID in each file is unique. |
| Broken JSON syntax or missing required field | `ERROR: <filename> schema error: ...` (or JSON syntax error) | Check commas, quotes, and field types (`"true"` vs `true`) in that file. |
