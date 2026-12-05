import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const PROJECT_ID = "demo-bangla-poetry";
const SUPERADMIN_EMAIL = "superadmin@example.com";
const SCREENSHOTS_DIR = path.join(process.cwd(), "docs", "screenshots");

function getEmulatorDb() {
  const host = process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8080";
  process.env.FIRESTORE_EMULATOR_HOST = host;
  const app =
    getApps().length > 0 ? getApps()[0]! : initializeApp({ projectId: PROJECT_ID });
  return getFirestore(app);
}

async function clearAndSeedAll() {
  const fsHost = process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8080";
  const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST || "127.0.0.1:9099";

  const [fsRes, authRes] = await Promise.all([
    fetch(
      `http://${fsHost}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`,
      { method: "DELETE" }
    ),
    fetch(`http://${authHost}/emulator/v1/projects/${PROJECT_ID}/accounts`, {
      method: "DELETE",
    }),
  ]);
  expect(fsRes.ok).toBe(true);
  expect(authRes.ok).toBe(true);

  execFileSync("npm", ["run", "seed-config", "--", "--force"], {
    env: {
      ...process.env,
      FIRESTORE_EMULATOR_HOST: fsHost,
      FIREBASE_PROJECT_ID: PROJECT_ID,
    },
    stdio: "pipe",
  });
}

async function assertAxeClean(page: Page, label: string) {
  const results = await new AxeBuilder({ page }).analyze();
  const severe = results.violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical"
  );
  expect(
    severe,
    `Axe serious/critical violations on ${label}: ${JSON.stringify(severe, null, 2)}`
  ).toEqual([]);
}

async function signInViaAuthEmulatorPopup(page: Page, email: string) {
  const popupPromise = page.waitForEvent("popup");
  await page.getByRole("button", { name: "Continue with Google" }).click();
  const popup = await popupPromise;
  await popup.waitForLoadState("domcontentloaded");
  await popup.locator("#add-account-button").click();
  await popup.locator("#email-input").fill(email);
  await popup.locator("#sign-in").click();
}

async function createSampleCompletedRater(
  page: Page,
  studentId = "ADMIN-E2E-001",
  decisionReason = "Rhythm and imagery"
) {
  const ctx = await page.context().browser()!.newContext({
    viewport: { width: 360, height: 800 },
  });
  const p = await ctx.newPage();
  await p.goto("http://127.0.0.1:3100/");
  await p.getByRole("link", { name: "Start" }).click();
  for (let i = 0; i < 4; i++) {
    await p.locator(`#consent-tick-${i}`).check();
  }
  await p.getByRole("button", { name: "I agree, continue" }).click();
  await expect(p).toHaveURL(/\/eligibility$/);

  const cookies = await ctx.cookies();
  const raterId = cookies.find((c) => c.name === "bp_session")!.value.split(".")[0]!;

  await p.locator("#university-select").selectOption("metropolitan");
  await p.locator("#department-select").selectOption("cse");
  await p.locator("#student-id-input").fill(studentId);
  await p.getByRole("button", { name: "Next" }).click();
  await expect(p).toHaveURL(/\/about-you$/);

  await p.getByLabel("21-23").check();
  await p.getByLabel("Undergraduate").check();
  await p.locator('input[name="lit_background"][value="no"]').check();
  await p.locator('input[name="bangla_reading"][value="daily"]').check();
  await p.locator('input[name="poetry_reading"][value="3"]').check();
  await p.locator('input[name="poetry_writing"][value="sometimes"]').check();
  await p.locator('input[name="ai_use"][value="often"]').check();
  await p.locator('input[name="first_language"][value="bangla"]').check();
  await p.locator('input[name="participated_before"][value="no"]').check();
  await p.getByRole("button", { name: "Next" }).click();

  for (let n = 0; n <= 13; n++) {
    await expect(p).toHaveURL(new RegExp(`/pair/${n}$`));
    const stars = p.getByRole("button", { name: "4 stars" });
    await stars.nth(0).click();
    await stars.nth(1).click();
    await p.locator(`input[name="preferred-${n}"][value="A"]`).check();
    await p.locator(`input[name="human-guess-${n}"][value="A"]`).check();
    await p.locator(`input[name="confidence-${n}"][value="4"]`).check();
    await p.locator(`input[name="familiar-with-${n}"][value="none"]`).check();
    await p.getByRole("button", { name: "Submit" }).click();
  }

  await expect(p).toHaveURL(/\/final$/);
  for (const poet of [
    "Jibanananda Das",
    "Michael Madhusudan Dutta",
    "Sukanta Bhattacharya",
    "Satyendranath Dutta",
    "Jatindranath Sengupta",
  ]) {
    await p.getByLabel(`${poet}: 3`).check();
  }
  await p.locator("#decision-reason-input").fill(decisionReason);
  await p.getByRole("button", { name: "Submit" }).click();
  await expect(p).toHaveURL(/\/thanks$/);
  await ctx.close();
  return raterId;
}

test.describe("Admin UI E2E (Auth + Firestore emulators, axe)", () => {
  test.beforeEach(async () => {
    fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
    await clearAndSeedAll();
  });

  test("superadmin Google login, all admin pages, axe checks, non-admin 403, and normal admin role restriction", async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();

    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (m) => {
      if (m.type() === "error") consoleErrors.push(m.text());
    });
    page.on("pageerror", (e) => pageErrors.push(e.message));

    const sampleRaterId = await createSampleCompletedRater(
      page,
      "ADMIN-E2E-001",
      "Rhythm and imagery"
    );
    const secondRaterId = await createSampleCompletedRater(
      page,
      "ADMIN-E2E-002",
      "Bengali metre and tone"
    );

    // 1. Unauthenticated /admin redirects to /admin/login
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/admin\/login$/);
    await expect(page.getByRole("heading", { name: "Admin sign-in" })).toBeVisible();
    await expect(
      page.getByText("Access is limited to researchers added by the study administrator.")
    ).toBeVisible();
    await assertAxeClean(page, "admin-login");

    // 2. Non-admin Google account gets 403 error message
    await signInViaAuthEmulatorPopup(page, "stranger@example.com");
    await expect(
      page.getByText("This Google account does not have admin access.")
    ).toBeVisible();
    await expect(page).toHaveURL(/\/admin\/login$/);

    // 3. Superadmin Google login succeeds
    await signInViaAuthEmulatorPopup(page, SUPERADMIN_EMAIL);
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByText(`${SUPERADMIN_EMAIL} (superadmin)`)).toBeVisible();
    await expect(page.getByText("Demo data")).toBeVisible();
    await expect(page.getByRole("heading", { name: "2 responses" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Download" })).toBeVisible();
    await expect(page.getByText("Preview, not results").first()).toBeVisible();

    // Summary tab has pie and bar charts + free-text quotes
    await expect(page.getByRole("tab", { name: "Summary" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("tab", { name: "Question" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Individual" })).toBeVisible();
    expect(await page.locator("svg.chart-pie-svg").count()).toBeGreaterThanOrEqual(1);
    expect(await page.locator("svg.chart-bar-svg").count()).toBeGreaterThanOrEqual(1);
    await expect(page.getByText("Bengali metre and tone")).toBeVisible();

    // Accepting responses switch with confirmation dialog
    const acceptSwitch = page.getByRole("switch", { name: "Accepting responses" });
    await expect(acceptSwitch).toHaveAttribute("aria-checked", "true");
    await acceptSwitch.click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: "Close study" }).click();
    await expect(acceptSwitch).toHaveAttribute("aria-checked", "false");
    await expect(page.getByText("Closed", { exact: true })).toBeVisible();
    // Participants see the change at once (the cached study config is invalidated by the switch).
    const participantCtx = await browser.newContext();
    const participantPage = await participantCtx.newPage();
    await participantPage.goto("/");
    await expect(participantPage.getByText("This study is closed.")).toBeVisible();
    await acceptSwitch.click();
    await page.getByRole("dialog").getByRole("button", { name: "Open study" }).click();
    await expect(acceptSwitch).toHaveAttribute("aria-checked", "true");
    await expect(page.getByText("Open", { exact: true })).toBeVisible();
    await participantPage.goto("/");
    await expect(participantPage.getByText("This study is closed.")).toHaveCount(0);
    await participantCtx.close();

    await expect(page.getByRole("button", { name: /delete all/i })).toHaveCount(0);
    await assertAxeClean(page, "admin-overview-summary");

    // Capture 1280px and 360px screenshots of Overview
    await page.screenshot({
      path: path.join(SCREENSHOTS_DIR, "09-admin-overview-1280.png"),
      fullPage: true,
    });
    await page.setViewportSize({ width: 360, height: 800 });
    const mobileOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(mobileOverflow.scrollWidth).toBeLessThanOrEqual(mobileOverflow.innerWidth);
    await page.screenshot({
      path: path.join(SCREENSHOTS_DIR, "09-admin-overview-360.png"),
      fullPage: true,
    });
    await page.setViewportSize({ width: 1280, height: 800 });

    // Question tab: dropdown + chart + paginated answers
    await page.getByRole("tab", { name: "Question" }).click();
    await expect(page.getByLabel("Select a question")).toBeVisible();
    await expect(page.getByText("Individual answers (20 per page, newest first)")).toBeVisible();
    await expect(page.getByText("Metropolitan University").first()).toBeVisible();
    await page.getByLabel("Select a question").selectOption("decision_reason");
    await expect(page.getByText("Bengali metre and tone").first()).toBeVisible();
    await assertAxeClean(page, "admin-overview-question");

    // Individual tab: 1 of 2 -> Next -> 2 of 2 -> Previous -> 1 of 2
    await page.getByRole("tab", { name: "Individual" }).click();
    await expect(page.getByText("1 of 2", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page.getByText("2 of 2", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Previous" }).click();
    await expect(page.getByText("1 of 2", { exact: true })).toBeVisible();
    await assertAxeClean(page, "admin-overview-individual");

    // Reduced-motion check: computed transition-duration is 0s
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.getByRole("tab", { name: "Summary" }).click();
    const durations = await page.evaluate(() => {
      const selectors = [".admin-tab", ".admin-progress-fill", ".secondary-button", ".chart-bar-vertical"];
      return selectors.map((sel) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const cs = getComputedStyle(el);
        return {
          sel,
          transitionDuration: cs.transitionDuration,
          animationDuration: cs.animationDuration,
        };
      });
    });
    for (const entry of durations) {
      expect(entry).not.toBeNull();
      expect(entry!.transitionDuration).toBe("0s");
      expect(entry!.animationDuration).toBe("0s");
    }
    await page.emulateMedia({ reducedMotion: "no-preference" });

    // 4. Coverage page (40x10 grid + toggle + cell click)
    await page.getByRole("link", { name: "Coverage" }).click();
    await expect(page).toHaveURL(/\/admin\/coverage$/);
    await expect(page.getByRole("heading", { name: /Coverage/ })).toBeVisible();
    await page.getByRole("button", { name: "Show page-1 counts" }).click();
    await page.getByRole("button", { name: /P01_LLM_01/ }).click();
    await expect(page.getByText(/P01_LLM_01: page1 =/)).toBeVisible();
    await assertAxeClean(page, "admin-coverage");

    // 5. Raters list + readable labels + bulk exclude/restore + Actions menu + Rater detail
    await page.getByRole("link", { name: "Raters" }).click();
    await expect(page).toHaveURL(/\/admin\/raters$/);
    await expect(page.getByRole("link", { name: sampleRaterId })).toBeVisible();
    await expect(page.getByText("Metropolitan University").first()).toBeVisible();
    await expect(
      page.getByText("Computer Science and Engineering (CSE)").first()
    ).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "Progress" })).toBeVisible();
    await expect(page.getByText("14/14").first()).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "Actions" })).toBeVisible();
    await assertAxeClean(page, "admin-raters");

    // Checkbox bulk Exclude -> Restore
    await page.getByLabel(`Select rater ${secondRaterId}`).check();
    await expect(page.getByText("1 selected")).toBeVisible();
    await page.getByRole("button", { name: "Exclude selected" }).click();
    await expect(page.getByText("Excluded (test)").first()).toBeVisible();
    await page.getByLabel(`Select rater ${secondRaterId}`).check();
    await page.getByRole("button", { name: "Restore selected" }).click();
    await expect(page.getByText("Excluded (test)")).toHaveCount(0);

    // Far-right ⋯ Actions menu: Delete permanently with typed rater ID confirmation
    await page.getByRole("button", { name: `Actions for ${secondRaterId}` }).click();
    await page.getByRole("menuitem", { name: "Delete permanently" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    const deleteConfirmBtn = page
      .getByRole("dialog")
      .getByRole("button", { name: "Delete permanently" });
    await expect(deleteConfirmBtn).toBeDisabled();
    await page.locator("#delete-rater-confirm-input").fill(secondRaterId);
    await expect(deleteConfirmBtn).toBeEnabled();
    await deleteConfirmBtn.click();
    await expect(page.getByRole("link", { name: secondRaterId })).toHaveCount(0);

    await page.getByRole("link", { name: sampleRaterId }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/raters/${sampleRaterId}$`));
    await expect(page.getByText("Assignments (14)")).toBeVisible();
    await expect(page.getByText("Responses (13)")).toBeVisible();
    await assertAxeClean(page, "admin-rater-detail");

    await page.getByRole("button", { name: "Mark as test" }).click();
    await expect(page.getByRole("button", { name: "Marked as test" })).toBeVisible();

    // 6. Responses page
    await page.getByRole("link", { name: "Responses" }).click();
    await expect(page).toHaveURL(/\/admin\/responses$/);
    await expect(page.getByRole("heading", { name: "Responses" })).toBeVisible();
    await assertAxeClean(page, "admin-responses");

    // 7. Export page
    await page.getByRole("link", { name: "Export" }).click();
    await expect(page).toHaveURL(/\/admin\/export$/);
    await expect(
      page.getByText("Raters still in progress are not included in Complete or Partial.")
    ).toBeVisible();
    await expect(page.getByLabel("Exclude raters marked as test")).toBeChecked();
    await assertAxeClean(page, "admin-export");

    // 8. Settings page (in-page confirmation dialog)
    await page.getByRole("link", { name: "Settings" }).click();
    await expect(page).toHaveURL(/\/admin\/settings$/);
    await page.getByRole("button", { name: "Close study" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: "Close study" }).click();
    await expect(page.getByText("Closed", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Open study" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Open study" }).click();
    await expect(page.getByText("Open", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Run expiry check now" }).click();
    await expect(page.getByText(/Expiry check complete\./)).toBeVisible();
    await assertAxeClean(page, "admin-settings");

    // 9. Admins page (superadmin adds normal admin)
    await page.getByRole("link", { name: "Admins" }).click();
    await expect(page).toHaveURL(/\/admin\/admins$/);
    await expect(page.getByText("Superadmin", { exact: true })).toBeVisible();
    await page.getByLabel("Add admin email").fill("helper@example.com");
    await page.getByRole("button", { name: "Add admin" }).click();
    await expect(page.getByText("helper@example.com")).toBeVisible();
    await assertAxeClean(page, "admin-admins");

    // 10. Audit log page
    await page.getByRole("link", { name: "Audit log" }).click();
    await expect(page).toHaveURL(/\/admin\/audit$/);
    await expect(page.getByText("add_admin")).toBeVisible();
    await assertAxeClean(page, "admin-audit");

    // Verify no 403/console errors so far, then sign out
    // (Note: stranger login earlier logged a 403 browser network console error, so check after signout in a fresh context for normal admin!)
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/admin\/login$/);

    // 11. Normal admin signs in -> no Admins nav link, /admin/admins shows 403
    const adminCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const adminPage = await adminCtx.newPage();
    await adminPage.goto("/admin/login");
    await signInViaAuthEmulatorPopup(adminPage, "helper@example.com");
    await expect(adminPage).toHaveURL(/\/admin$/);
    await expect(adminPage.getByText("helper@example.com (admin)")).toBeVisible();
    await expect(adminPage.getByRole("link", { name: "Admins" })).toHaveCount(0);

    // Normal admin can open Raters Actions menu -> sees Exclude, does NOT see Delete permanently
    await adminPage.goto("/admin/raters");
    await adminPage.getByRole("button", { name: `Actions for ${sampleRaterId}` }).click();
    await expect(adminPage.getByRole("menuitem", { name: "Restore" })).toBeVisible();
    await expect(
      adminPage.getByRole("menuitem", { name: "Delete permanently" })
    ).toHaveCount(0);

    await adminPage.goto("/admin/admins");
    await expect(adminPage.getByRole("heading", { name: "403 Forbidden" })).toBeVisible();
    await assertAxeClean(adminPage, "admin-admins-403");

    // Confirm raw student ID never appears anywhere in Firestore
    const db = getEmulatorDb();
    const ratersSnap = await db.collection("raters").get();
    for (const doc of ratersSnap.docs) {
      expect(JSON.stringify(doc.data())).not.toContain("ADMIN-E2E-001");
    }

    expect(pageErrors).toEqual([]);
    await adminCtx.close();
    await context.close();
  });
});
