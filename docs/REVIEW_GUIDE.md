# Reviewer Guide for Teammates

Thank you for testing the Bangla Poetry Reader Study web app before launch. Please follow the steps below on your phone and/or laptop.

## 1. Take part as a test rater

1. Open the study URL in **Chrome** (Android/desktop) or **Safari** (iPhone/Mac) — avoid opening directly inside Facebook or Messenger in-app browsers.
2. Read the Welcome screen and tap **Start**.
3. On the Consent page:
   - Check that any highlighted `[placeholder]` text is noted for replacement before launch.
   - Tick all four consent boxes and tap **I agree, continue**.
4. On the **Your university** page:
   - Choose your university and department (test **Other** if you want to verify the conditional text box).
   - Enter a synthetic test student ID (for example `TEST-2026-01`, 5–20 letters/digits). Do not use anyone else's real ID.
   - Verify the privacy notice under the student ID field.
5. On **About you**, answer all required questions and tap **Next** (`Preparing your poems...`).
6. Complete **Practice** (`Practice: this pair is not recorded.`), then **Pairs 1 through 13**:
   - Check that Bangla text and conjuncts render cleanly with comfortable line spacing.
   - Try reloading mid-way (for example at Pair 4) to confirm the study resumes on that exact pair.
   - Try tapping the browser Back button after submitting a pair to confirm you cannot reopen or re-submit a completed pair.
7. Complete **Final questions** and tap **Submit**.
8. Confirm the **Thank you** page shows **only** the closing message (`Thank you for taking part. Your answers have been saved. You can close this page now.`) with no scores, links, or reveal.
9. Reopen `/` in the same browser and verify it shows `"You have already taken part in this study. Thank you."`.
10. Open a fresh private/incognito browser and try entering the same test student ID on `/eligibility` to verify it is blocked.

## 2. Mark your test session in Admin

If you have admin access (ask the superadmin to add your exact Google email on `/admin/admins`):

1. Open `/admin/login` and click **Continue with Google**.
2. Go to **Raters**, click your test rater ID (`R_...`), and click **Mark as test** so it is excluded from non-test exports.
3. Check **Overview**, **Coverage**, **Responses**, and **Export** (verify Bangla text opens cleanly in Excel / LibreOffice / Google Sheets).

## 3. What to check & where to send feedback

- **Readability & Bangla script**: Are any Bangla conjuncts clipped, overlapping, or hard to read on a 360 px phone?
- **Wording & clarity**: Any confusing instructions, typos, or unclear labels?
- **Layout & tapping**: Are all star buttons, radio rows, and Next/Submit buttons easy to tap without horizontal scrolling?
- **Send feedback**: Share screenshots, your device/browser (e.g., Android Chrome or iPhone Safari), and the step name with the study administrator (via the team channel / supervisor email).
