import fs from "node:fs";
import path from "node:path";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { execFileSync } from "node:child_process";

const PROJECT_ID = "demo-bangla-poetry";
const SCREENSHOTS_DIR = path.join(process.cwd(), "docs", "screenshots");
const FORBIDDEN_LEAK_TERMS = [
  "ai_position",
  "llm",
  "pair_id",
  "LLM_",
  "theme_label",
  "is_mock",
  "id_hash",
];

function getEmulatorDb() {
  const host = process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8080";
  process.env.FIRESTORE_EMULATOR_HOST = host;
  const app =
    getApps().length > 0 ? getApps()[0]! : initializeApp({ projectId: PROJECT_ID });
  return getFirestore(app);
}

async function clearAndSeedEmulator() {
  const host = process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8080";
  const res = await fetch(
    `http://${host}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`,
    { method: "DELETE" }
  );
  expect(res.ok).toBe(true);

  execFileSync("npm", ["run", "seed-config", "--", "--force"], {
    env: {
      ...process.env,
      FIRESTORE_EMULATOR_HOST: host,
      FIREBASE_PROJECT_ID: PROJECT_ID,
    },
    stdio: "pipe",
  });
}

async function assertNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth);
}

async function assertAxeClean(page: Page, label: string) {
  // Measure contrast on the settled page, not halfway through the 150 ms fade-in
  // of a newly shown pair (SPEC section 17, motion).
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== "running")
  );
  const results = await new AxeBuilder({ page }).analyze();
  const severe = results.violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical"
  );
  expect(
    severe,
    `Axe serious/critical violations on ${label}: ${JSON.stringify(severe, null, 2)}`
  ).toEqual([]);
}

function attachLeakAndErrorMonitors(page: Page, secretStudentId: string) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const leakedBodies: string[] = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });
  page.on("response", async (res) => {
    const ct = res.headers()["content-type"] ?? "";
    if (
      ct.includes("application/json") ||
      ct.includes("text/html") ||
      ct.includes("text/x-component")
    ) {
      const body = await res.text().catch(() => "");
      for (const term of FORBIDDEN_LEAK_TERMS) {
        if (body.includes(term)) {
          leakedBodies.push(`Term "${term}" found in ${res.url()}`);
        }
      }
      if (secretStudentId && body.includes(secretStudentId)) {
        leakedBodies.push(`Student ID leaked in ${res.url()}`);
      }
    }
  });

  return {
    async assertPageClean(label: string) {
      const html = await page.content();
      for (const term of FORBIDDEN_LEAK_TERMS) {
        expect(html.includes(term), `Forbidden term "${term}" in HTML on ${label}`).toBe(
          false
        );
      }
      if (secretStudentId) {
        expect(
          html.includes(secretStudentId),
          `Raw student ID leaked in HTML on ${label}`
        ).toBe(false);
      }
      expect(leakedBodies, `Network leak on ${label}`).toEqual([]);
      expect(consoleErrors, `Console errors on ${label}`).toEqual([]);
      expect(pageErrors, `Page errors on ${label}`).toEqual([]);
    },
  };
}

async function completeConsentAndEligibility(
  page: Page,
  studentId: string
): Promise<string> {
  await page.goto("/");
  await page.getByRole("link", { name: "Start" }).click();
  await expect(page).toHaveURL(/\/consent$/);

  for (let i = 0; i < 4; i++) {
    await page.locator(`#consent-tick-${i}`).check();
  }
  await page.getByRole("button", { name: "I agree, continue" }).click();
  await expect(page).toHaveURL(/\/eligibility$/);

  const cookies = await page.context().cookies();
  const bpCookie = cookies.find((c) => c.name === "bp_session");
  expect(bpCookie).toBeTruthy();
  const raterId = bpCookie!.value.split(".")[0]!;

  await page.locator("#university-select").selectOption("metropolitan");
  await page.locator("#department-select").selectOption("cse");
  await page.locator("#student-id-input").fill(studentId);
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page).toHaveURL(/\/about-you$/);
  return raterId;
}

async function fillAndSubmitAboutYou(page: Page) {
  await page.getByLabel("21-23").check();
  await page.getByLabel("Undergraduate").check();
  await page.locator('input[name="lit_background"][value="no"]').check();
  await page.locator('input[name="bangla_reading"][value="daily"]').check();
  await page.locator('input[name="poetry_reading"][value="3"]').check();
  await page.locator('input[name="poetry_writing"][value="sometimes"]').check();
  await page.locator('input[name="ai_use"][value="often"]').check();
  await page.locator('input[name="first_language"][value="bangla"]').check();
  await page.getByLabel("Prefer not to say").check();
  await page.locator('input[name="participated_before"][value="no"]').check();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page).toHaveURL(/\/pair\/0$/);
}

async function answerPairAndSubmit(page: Page, n: number) {
  const starButtons = page.getByRole("button", { name: "4 stars" });
  await starButtons.nth(0).click();
  await starButtons.nth(1).click();
  await page.locator(`input[name="preferred-${n}"][value="A"]`).check();
  await page.locator(`input[name="human-guess-${n}"][value="A"]`).check();
  await page.locator(`input[name="confidence-${n}"][value="4"]`).check();
  await page.locator(`input[name="familiar-with-${n}"][value="none"]`).check();
  await page.getByRole("button", { name: "Submit" }).click();
}

async function captureDesktopAndMobile(
  browser: Browser,
  cookies: Awaited<ReturnType<BrowserContext["cookies"]>>,
  urlPath: string,
  name: string,
  mobilePage: Page
) {
  await mobilePage.setViewportSize({ width: 360, height: 800 });
  await mobilePage.screenshot({
    path: path.join(SCREENSHOTS_DIR, `${name}-360.png`),
    fullPage: true,
  });

  const desktopCtx = await browser.newContext({
    viewport: { width: 1280, height: 800 },
  });
  await desktopCtx.addCookies(cookies);
  const desktopPage = await desktopCtx.newPage();
  await desktopPage.goto(`http://127.0.0.1:3100${urlPath}`);
  await desktopPage.waitForLoadState("networkidle");
  await assertNoHorizontalOverflow(desktopPage);
  await desktopPage.screenshot({
    path: path.join(SCREENSHOTS_DIR, `${name}-1280.png`),
    fullPage: true,
  });
  await desktopPage.setViewportSize({ width: 768, height: 1024 });
  await assertNoHorizontalOverflow(desktopPage);
  await desktopCtx.close();
}

test.describe("Participant UI E2E (360px mobile, leaks, axe, screenshots)", () => {
  test.beforeEach(async () => {
    fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
    await clearAndSeedEmulator();
  });

  test("full 360px flow, step guards, reload resume, back prevention, leak check, axe, and screenshots", async ({
    browser,
  }) => {
    const studentId = "MU-CSE-987654";
    const context = await browser.newContext({
      viewport: { width: 360, height: 800 },
    });
    const page = await context.newPage();
    const monitor = attachLeakAndErrorMonitors(page, studentId);

    // 1. Welcome
    await page.goto("/");
    await expect(page.getByText("Please complete the study in one browser.")).toBeVisible();
    await assertNoHorizontalOverflow(page);
    await assertAxeClean(page, "welcome");
    await monitor.assertPageClean("welcome");
    await captureDesktopAndMobile(browser, [], "/", "01-welcome", page);

    // 2. Consent
    await page.getByRole("link", { name: "Start" }).click();
    await expect(page).toHaveURL(/\/consent$/);
    const agreeBtn = page.getByRole("button", { name: "I agree, continue" });
    await expect(agreeBtn).toBeDisabled();
    // Draft placeholder highlight visible
    await expect(page.locator("mark.draft-placeholder").first()).toBeVisible();
    await assertNoHorizontalOverflow(page);
    await assertAxeClean(page, "consent");
    await monitor.assertPageClean("consent");
    await captureDesktopAndMobile(browser, [], "/consent", "02-consent", page);

    for (let i = 0; i < 4; i++) {
      await page.locator(`#consent-tick-${i}`).check();
    }
    await expect(agreeBtn).toBeEnabled();
    await agreeBtn.click();
    await expect(page).toHaveURL(/\/eligibility$/);

    const cookies = await context.cookies();
    const raterId = cookies.find((c) => c.name === "bp_session")!.value.split(".")[0]!;

    // 3. Skipping /eligibility by typing /about-you redirects back to /eligibility
    await page.goto("/about-you");
    await expect(page).toHaveURL(/\/eligibility$/);

    await assertNoHorizontalOverflow(page);
    await assertAxeClean(page, "eligibility");
    await monitor.assertPageClean("eligibility");
    await captureDesktopAndMobile(
      browser,
      cookies,
      "/eligibility",
      "03-eligibility",
      page
    );

    await page.locator("#university-select").selectOption("metropolitan");
    await page.locator("#department-select").selectOption("cse");
    await page.locator("#student-id-input").fill(studentId);
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page).toHaveURL(/\/about-you$/);

    // 4. About you
    await assertNoHorizontalOverflow(page);
    await assertAxeClean(page, "about-you");
    await monitor.assertPageClean("about-you");
    await captureDesktopAndMobile(
      browser,
      cookies,
      "/about-you",
      "04-about-you",
      page
    );

    await fillAndSubmitAboutYou(page);

    // 5. Pair 0 (Practice)
    await expect(page).toHaveURL(/\/pair\/0$/);
    await expect(page.getByText("Practice: this pair is not recorded.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Submit" })).toBeDisabled();
    await assertNoHorizontalOverflow(page);
    await assertAxeClean(page, "pair-0");
    await monitor.assertPageClean("pair-0");
    await captureDesktopAndMobile(browser, cookies, "/pair/0", "05-pair-0", page);

    // Verify star meaning text updates on click
    await page.getByRole("button", { name: "4 stars" }).first().click();
    await expect(page.getByText("4 Good")).toBeVisible();

    await answerPairAndSubmit(page, 0);
    await expect(page).toHaveURL(/\/pair\/1$/);

    // Verify practice pair wrote 0 responses
    const db = getEmulatorDb();
    const afterPractice = await db
      .collection("responses")
      .where("rater_id", "==", raterId)
      .get();
    expect(afterPractice.size).toBe(0);

    // Pairs 1..13, testing reload mid-way, back prevention, and screenshots for poems 1..10
    for (let n = 1; n <= 13; n++) {
      await expect(page).toHaveURL(new RegExp(`/pair/${n}$`));
      await expect(page.getByRole("heading", { name: `Pair ${n} of 13` })).toBeVisible();

      if (n === 1) {
        await assertNoHorizontalOverflow(page);
        await assertAxeClean(page, "pair-1");
        await captureDesktopAndMobile(browser, cookies, "/pair/1", "06-pair-1", page);
      } else if (n <= 10) {
        await captureDesktopAndMobile(
          browser,
          cookies,
          `/pair/${n}`,
          `06-pair-${n}`,
          page
        );
      }

      if (n === 4) {
        await page.reload();
        await expect(page).toHaveURL(/\/pair\/4$/);
      }

      await monitor.assertPageClean(`pair-${n}`);
      await answerPairAndSubmit(page, n);

      if (n === 1) {
        await expect(page).toHaveURL(/\/pair\/2$/);
        await page.goBack();
        await expect(page).toHaveURL(/\/pair\/2$/);
      }
    }

    // 6. Final
    await expect(page).toHaveURL(/\/final$/);
    await assertNoHorizontalOverflow(page);
    await assertAxeClean(page, "final");
    await monitor.assertPageClean("final");
    await captureDesktopAndMobile(browser, cookies, "/final", "07-final", page);

    const poets = [
      "Jibanananda Das",
      "Michael Madhusudan Dutta",
      "Sukanta Bhattacharya",
      "Satyendranath Dutta",
      "Jatindranath Sengupta",
    ];
    for (const poet of poets) {
      await page.getByLabel(`${poet}: 3`).check();
    }
    await page.locator("#decision-reason-input").fill("Rhythm and imagery");
    await page.getByRole("button", { name: "Submit" }).click();

    // 7. Thanks
    await expect(page).toHaveURL(/\/thanks$/);
    await expect(
      page.getByText(
        "Thank you for taking part. Your answers have been saved. You can close this page now."
      )
    ).toBeVisible();
    await expect(page.locator("a, button")).toHaveCount(0);
    await assertNoHorizontalOverflow(page);
    await assertAxeClean(page, "thanks");
    await monitor.assertPageClean("thanks");
    await captureDesktopAndMobile(browser, cookies, "/thanks", "08-thanks", page);

    // 13 responses exist in Firestore
    const finalResps = await db
      .collection("responses")
      .where("rater_id", "==", raterId)
      .get();
    expect(finalResps.size).toBe(13);

    // Reopening `/` after completion shows already-taken-part message
    await page.goto("/");
    await expect(
      page.getByText("You have already taken part in this study. Thank you.")
    ).toBeVisible();
    await assertAxeClean(page, "already-complete");

    // Reusing finished rater's student ID in a fresh browser shows used-ID message
    const dupCtx = await browser.newContext({ viewport: { width: 360, height: 800 } });
    const dupPage = await dupCtx.newPage();
    await dupPage.goto("/");
    await dupPage.getByRole("link", { name: "Start" }).click();
    for (let i = 0; i < 4; i++) {
      await dupPage.locator(`#consent-tick-${i}`).check();
    }
    await dupPage.getByRole("button", { name: "I agree, continue" }).click();
    await expect(dupPage).toHaveURL(/\/eligibility$/);
    await dupPage.locator("#university-select").selectOption("metropolitan");
    await dupPage.locator("#department-select").selectOption("cse");
    await dupPage.locator("#student-id-input").fill(studentId);
    await dupPage.getByRole("button", { name: "Next" }).click();
    await expect(
      dupPage.getByText(/This student ID has already been used for this study/i)
    ).toBeVisible();
    await expect(dupPage.locator("#university-select")).toHaveValue("metropolitan");
    await expect(dupPage.locator("#department-select")).toHaveValue("cse");

    await dupCtx.close();
    await context.close();
  });

  test("shows expired message after 3h session timeout and allows ID takeover in a new browser", async ({
    browser,
  }) => {
    const db = getEmulatorDb();
    const studentId = "MU-CSE-555111";

    // Rater 1 claims eligibility and enters /about-you
    const ctx1 = await browser.newContext({ viewport: { width: 360, height: 800 } });
    const page1 = await ctx1.newPage();
    const rater1Id = await completeConsentAndEligibility(page1, studentId);

    // Move session_started_at back 3 hours in emulator
    await db
      .collection("raters")
      .doc(rater1Id)
      .update({
        session_started_at: Timestamp.fromMillis(Date.now() - 3 * 3600 * 1000),
      });

    // Reloading shows expired message
    await page1.goto("/");
    await expect(
      page1.getByText(
        "This session has expired. The answers you gave were saved. Thank you."
      )
    ).toBeVisible();
    await assertAxeClean(page1, "expired");

    // Rater 2 in a fresh browser can take over the same student ID
    const ctx2 = await browser.newContext({ viewport: { width: 360, height: 800 } });
    const page2 = await ctx2.newPage();
    await completeConsentAndEligibility(page2, studentId);
    await expect(page2).toHaveURL(/\/about-you$/);

    await ctx1.close();
    await ctx2.close();
  });
});
