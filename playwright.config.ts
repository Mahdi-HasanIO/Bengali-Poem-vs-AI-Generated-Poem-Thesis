import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  testIgnore: ["**/_unused_for_now/**"],
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  expect: {
    timeout: 15_000,
  },
  use: {
    baseURL: "http://127.0.0.1:3100",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npx next start -p 3100",
    url: "http://127.0.0.1:3100/robots.txt",
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      FIRESTORE_EMULATOR_HOST: process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8080",
      FIREBASE_AUTH_EMULATOR_HOST: process.env.FIREBASE_AUTH_EMULATOR_HOST || "127.0.0.1:9099",
      NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST:
        process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST || "127.0.0.1:9099",
      FIREBASE_PROJECT_ID: "demo-bangla-poetry",
      ID_HASH_KEY:
        process.env.ID_HASH_KEY ||
        "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
      SUPERADMIN_EMAIL: process.env.SUPERADMIN_EMAIL || "superadmin@example.com",
    },
  },
});
