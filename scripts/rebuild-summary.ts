import "server-only";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { rebuildSummaryFromFirestore } from "@/lib/db";

function loadEnvLocalIfPresent() {
  const envLocalPath = path.join(process.cwd(), ".env.local");
  if (fs.existsSync(envLocalPath) && typeof process.loadEnvFile === "function") {
    process.loadEnvFile(envLocalPath);
  }
}

function getTargetProjectId(): string {
  if (process.env.FIRESTORE_EMULATOR_HOST) {
    return process.env.FIREBASE_PROJECT_ID || "demo-bangla-poetry";
  }
  const projectId = process.env.FIREBASE_PROJECT_ID;
  if (!projectId) {
    throw new Error("FIREBASE_PROJECT_ID is not set.");
  }
  return projectId;
}

function parseFlags(argv: string[]): { production: boolean; confirm: string | null } {
  let production = false;
  let confirm: string | null = null;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--production") {
      production = true;
    } else if (argv[i] === "--confirm" && argv[i + 1]) {
      confirm = argv[i + 1]!;
    }
  }
  return { production, confirm };
}

async function confirmProductionProjectId(
  expectedProjectId: string,
  providedFlag: string | null
) {
  if (providedFlag !== null) {
    if (providedFlag !== expectedProjectId) {
      throw new Error(
        `Confirmation mismatch: expected "${expectedProjectId}", got "${providedFlag}".`
      );
    }
    return;
  }

  if (!process.stdin.isTTY) {
    throw new Error(
      `Non-interactive production run requires --production --confirm ${expectedProjectId}`
    );
  }

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await rl.question(
      `This will OVERWRITE counters/summary in production project "${expectedProjectId}" from all raters and responses.\nType the project ID to continue: `
    );
    if (answer.trim() !== expectedProjectId) {
      throw new Error("Project ID confirmation did not match. Aborting.");
    }
  } finally {
    rl.close();
  }
}

async function main() {
  loadEnvLocalIfPresent();
  const isEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
  const projectId = getTargetProjectId();
  const { production, confirm } = parseFlags(process.argv.slice(2));

  if (!isEmulator) {
    if (!production) {
      throw new Error(
        `Refusing to rebuild production counters/summary without --production flag (target: "${projectId}").`
      );
    }
    await confirmProductionProjectId(projectId, confirm);
  }

  const rebuilt = await rebuildSummaryFromFirestore();
  console.log("rebuild-summary complete:", {
    projectId,
    emulator: isEmulator,
    complete: rebuilt.complete,
    partial: rebuilt.partial,
    in_progress: rebuilt.in_progress,
    responses_complete: rebuilt.responses_complete,
    responses_partial: rebuilt.responses_partial,
  });
}

main().catch((err) => {
  console.error("rebuild-summary failed:", err);
  process.exit(1);
});
