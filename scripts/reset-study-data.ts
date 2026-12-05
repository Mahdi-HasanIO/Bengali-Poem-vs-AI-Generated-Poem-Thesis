import "server-only";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import {
  getDataVersion,
  getDefaultConfig,
  getModels,
  getPairs,
  getPoetNames,
} from "@/lib/data";
import {
  getDb,
  idLocksCollection,
  ratersCollection,
  responsesCollection,
  seedInitialDocs,
} from "@/lib/db";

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

function parseConfirmFlag(argv: string[]): string | null {
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--confirm" && argv[i + 1]) {
      return argv[i + 1]!;
    }
  }
  return null;
}

async function confirmProjectId(expectedProjectId: string, providedFlag: string | null) {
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
      `Non-interactive run requires --confirm ${expectedProjectId}`
    );
  }

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await rl.question(
      `This will DELETE all raters, responses, and id_locks and reset counters in "${expectedProjectId}".\nType the project ID to continue: `
    );
    if (answer.trim() !== expectedProjectId) {
      throw new Error("Project ID confirmation did not match. Aborting.");
    }
  } finally {
    rl.close();
  }
}

async function deleteCollection(
  col: FirebaseFirestore.CollectionReference
): Promise<number> {
  const db = getDb();
  let deleted = 0;
  while (true) {
    const snap = await col.limit(400).get();
    if (snap.empty) break;
    const batch = db.batch();
    for (const doc of snap.docs) {
      batch.delete(doc.ref);
    }
    await batch.commit();
    deleted += snap.size;
  }
  return deleted;
}

async function main() {
  loadEnvLocalIfPresent();
  const projectId = getTargetProjectId();
  const flag = parseConfirmFlag(process.argv.slice(2));
  await confirmProjectId(projectId, flag);

  const [ratersDeleted, responsesDeleted, idLocksDeleted] = await Promise.all([
    deleteCollection(ratersCollection()),
    deleteCollection(responsesCollection()),
    deleteCollection(idLocksCollection()),
  ]);

  const seeded = await seedInitialDocs({
    configFile: getDefaultConfig(),
    dataVersion: getDataVersion(),
    pairs: getPairs(),
    models: getModels(),
    poetNames: getPoetNames(),
    force: true,
  });

  console.log("reset-study-data complete:", {
    projectId,
    ratersDeleted,
    responsesDeleted,
    idLocksDeleted,
    seeded,
  });
}

main().catch((err) => {
  console.error("reset-study-data failed:", err);
  process.exit(1);
});
