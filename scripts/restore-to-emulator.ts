import "server-only";
import fs from "node:fs";
import path from "node:path";
import { Timestamp } from "firebase-admin/firestore";
import { getDb } from "@/lib/db";

function deserializeValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(deserializeValue);
  }
  if (value !== null && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    if (
      Object.keys(obj).length === 1 &&
      typeof obj.__firestore_ts === "string"
    ) {
      return Timestamp.fromDate(new Date(obj.__firestore_ts));
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      out[k] = deserializeValue(v);
    }
    return out;
  }
  return value;
}

function findLatestBackupFile(): string {
  const backupsDir = path.join(process.cwd(), "backups");
  if (!fs.existsSync(backupsDir)) {
    throw new Error("No backups/ directory found.");
  }
  const dates = fs
    .readdirSync(backupsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && /^\d{4}-\d{2}-\d{2}$/.test(d.name))
    .map((d) => d.name)
    .sort()
    .reverse();

  for (const date of dates) {
    const candidate = path.join(backupsDir, date, `backup-${date}.json`);
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error("No backup-YYYY-MM-DD.json file found in backups/.");
}

function parseArgs(argv: string[]) {
  let filePath: string | null = null;
  let noClear = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--file" && argv[i + 1]) {
      filePath = path.resolve(argv[++i]!);
    } else if (arg === "--no-clear") {
      noClear = true;
    }
  }
  return {
    filePath: filePath ?? findLatestBackupFile(),
    noClear,
  };
}

async function clearEmulatorDb() {
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  if (!host) {
    throw new Error("FIRESTORE_EMULATOR_HOST must be set.");
  }
  const projectId = process.env.FIREBASE_PROJECT_ID || "demo-bangla-poetry";
  const res = await fetch(
    `http://${host}/emulator/v1/projects/${projectId}/databases/(default)/documents`,
    { method: "DELETE" }
  );
  if (!res.ok) {
    throw new Error(`Failed to clear Firestore emulator: ${res.status}`);
  }
}

async function main() {
  if (!process.env.FIRESTORE_EMULATOR_HOST) {
    console.error(
      "Refusing to restore: FIRESTORE_EMULATOR_HOST is not set. This script only writes to the Firestore emulator."
    );
    process.exit(1);
  }

  const { filePath, noClear } = parseArgs(process.argv.slice(2));
  const raw = JSON.parse(fs.readFileSync(filePath, "utf8")) as {
    collections?: Record<string, Record<string, unknown>>;
  };

  if (!raw.collections || typeof raw.collections !== "object") {
    throw new Error(`Invalid backup JSON format in ${filePath}`);
  }

  if (!noClear) {
    await clearEmulatorDb();
  }

  const db = getDb();
  const restoredCounts: Record<string, number> = {};

  for (const [collectionName, docsMap] of Object.entries(raw.collections)) {
    const entries = Object.entries(docsMap);
    let count = 0;
    for (let i = 0; i < entries.length; i += 400) {
      const batch = db.batch();
      for (const [docId, docData] of entries.slice(i, i + 400)) {
        const ref = db.collection(collectionName).doc(docId);
        batch.set(ref, deserializeValue(docData) as FirebaseFirestore.DocumentData);
        count += 1;
      }
      await batch.commit();
    }
    restoredCounts[collectionName] = count;
  }

  console.log(`Restored backup from ${filePath} into emulator ${process.env.FIRESTORE_EMULATOR_HOST}`);
  console.log("Restored document counts:", restoredCounts);
}

main().catch((err) => {
  console.error("Restore failed:", err);
  process.exit(1);
});
