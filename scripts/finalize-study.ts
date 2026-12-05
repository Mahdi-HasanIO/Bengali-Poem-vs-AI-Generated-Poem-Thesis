import "server-only";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { FieldValue } from "firebase-admin/firestore";
import { getDb, idLocksCollection, ratersCollection } from "@/lib/db";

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
      `This will permanently delete id_locks and remove id_hash from every rater in "${expectedProjectId}".\nType the project ID to continue: `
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
  const projectId = getTargetProjectId();
  const flag = parseConfirmFlag(process.argv.slice(2));
  await confirmProjectId(projectId, flag);

  const db = getDb();

  let idLocksDeleted = 0;
  while (true) {
    const snap = await idLocksCollection().limit(400).get();
    if (snap.empty) break;
    const batch = db.batch();
    for (const doc of snap.docs) {
      batch.delete(doc.ref);
    }
    await batch.commit();
    idLocksDeleted += snap.size;
  }

  let ratersUpdated = 0;
  let lastDoc: FirebaseFirestore.QueryDocumentSnapshot | null = null;
  while (true) {
    let query = ratersCollection().orderBy("__name__").limit(400);
    if (lastDoc) {
      query = query.startAfter(lastDoc);
    }
    const snap = await query.get();
    if (snap.empty) break;

    const batch = db.batch();
    let batchCount = 0;
    for (const doc of snap.docs) {
      if (doc.data().id_hash !== undefined) {
        batch.update(doc.ref, {
          id_hash: FieldValue.delete() as unknown as null,
        });
        batchCount += 1;
      }
    }
    if (batchCount > 0) {
      await batch.commit();
      ratersUpdated += batchCount;
    }
    lastDoc = snap.docs[snap.docs.length - 1]!;
    if (snap.size < 400) break;
  }

  console.log("finalize-study complete:", {
    projectId,
    idLocksDeleted,
    ratersUpdated,
  });
}

main().catch((err) => {
  console.error("finalize-study failed:", err);
  process.exit(1);
});
