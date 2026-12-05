# Deployment & Operations Checklist

Follow these steps in order to deploy and operate the Bangla Poetry Reader Study on Firebase (Spark free plan) and Vercel.

## 1. Firebase project & Cloud Firestore
1. Create a Firebase project on the free **Spark** plan.
2. Open **Build → Firestore Database → Create database**, select **Standard edition** and a region near Bangladesh (for example, `asia-south1`), and start in **production mode**.
3. Log in with the Firebase CLI and deploy `firestore.rules` (`allow read, write: if false;`) and `firestore.indexes.json`:
   ```bash
   npx firebase login
   npx firebase deploy --only firestore --project <your-firebase-project-id>
   ```

## 2. Firebase Authentication
1. Open **Build → Authentication → Get started → Sign-in method**.
2. Enable the **Google** provider and set a project support email.
3. Under **Authentication → Settings → Authorized domains**, add your Vercel production domain (for example `bengali-poem-vs-ai-generated-poem-t.vercel.app`, and any preview domain if testing previews) to avoid `auth/unauthorized-domain`.

## 3. Service account key
1. Open **Project settings → Service accounts → Generate new private key**.
2. Keep the downloaded JSON out of git (never commit it).
3. Put its three values into Vercel environment variables (both **Production** and **Preview**):
   - `FIREBASE_PROJECT_ID`
   - `FIREBASE_CLIENT_EMAIL`
   - `FIREBASE_PRIVATE_KEY` (keep `\n` line breaks intact)

## 4. Vercel deployment & environment variables
1. Import the private GitHub repository in Vercel.
2. Configure all environment variables from `docs/SPEC.md` section 15 (Production & Preview):
   - Server-only: `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `SUPERADMIN_EMAIL`, `ID_HASH_KEY`
   - Generate `ID_HASH_KEY` yourself with `openssl rand -hex 32` (64 hex characters). Store a copy in a password manager; **never paste it into a chat or prompt** and never change it during data collection.
   - Public (for `/admin/login` Google sign-in only): `NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`, `NEXT_PUBLIC_FIREBASE_PROJECT_ID`.
   - Leave `FIRESTORE_EMULATOR_HOST`, `FIREBASE_AUTH_EMULATOR_HOST`, `NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST` and `BP_DEBUG_METRICS` **unset**.
3. Function region: `vercel.json` sets `"regions": ["bom1"]` (Mumbai, next to Firestore `asia-south1`; Vercel's default is `iad1`, Washington). Hobby allows one region, Pro up to five. Alternatively set it in Project → Settings → Functions → Function Regions. After deploying, the `x-vercel-id` response header should contain `bom1`.
4. Deploy to Vercel.

## 5. Seed initial Firestore documents (once)
With `.env.local` pointing to the production project (`FIRESTORE_EMULATOR_HOST` unset), run:
```bash
npm run seed-config
```
This writes `config/study`, `counters/coverage`, and `counters/summary` if missing.

## 6. Smoke test on the deployed site
1. Complete one full participant run on a phone (or mobile browser) from `/` through `/thanks` and confirm `/thanks` shows only the thank-you message.
2. Sign in to `/admin/login` as `SUPERADMIN_EMAIL`, inspect Overview, Coverage, Raters (mark your smoke-test rater with **Mark as test**), and download an export CSV.

## 7. Before real data collection
1. Replace demo files in `/data` following `docs/DATA_REPLACEMENT.md` (`pairs.json`, `special_items.json`, `consent_en.json`, `config.json` with `data_is_demo: false`, `is_draft: false`, `is_mock: false`).
2. Run `npm run validate-data -- --production` and confirm zero errors, then commit and deploy to Vercel.
3. Clear all test raters, responses, and `id_locks` and re-seed counters using the guarded reset script (it requires typing `<your-firebase-project-id>`):
   ```bash
   npm run reset-study-data
   ```

## 8. Daily backups during data collection
Run a full backup **at least once per day** while collecting responses (`FIRESTORE_EMULATOR_HOST` unset in `.env.local`):
```bash
npm run backup
```
This reads all seven Firestore collections (`config`, `counters`, `raters`, `responses`, `admins`, `admin_audit`, `id_locks`) and writes into `backups/YYYY-MM-DD/` (git-ignored):
- `backup-YYYY-MM-DD.json` (includes `id_locks`; never written to CSV)
- `responses_complete.csv` & `raters_complete.csv`
- `responses_partial.csv` & `raters_partial.csv`
- `responses_all.csv` & `raters_all.csv`

Verify a backup by restoring into the Firebase Emulator without touching production:
```bash
npx firebase emulators:exec --only firestore \
  "npx tsx --conditions=react-server scripts/restore-to-emulator.ts --file backups/YYYY-MM-DD/backup-YYYY-MM-DD.json"
```
Monitor Firestore daily quota (50,000 reads / 20,000 writes on Spark) in Firebase Console. Never change `ID_HASH_KEY` during collection.

## 9. After data collection ends
1. Take a final backup (`npm run backup`) and download final exports from `/admin/export`.
2. Close the study in `/admin/settings`.
3. Run the guarded finalization script (requires typing `<your-firebase-project-id>`), which deletes the `id_locks` collection and deletes `id_hash` from every rater document:
   ```bash
   npm run finalize-study
   ```
4. Delete `ID_HASH_KEY` from Vercel environment variables and from every `.env.local` file.
5. Record the finalization date in `docs/PROGRESS.md`.
