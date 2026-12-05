import "server-only";
import fs from "node:fs";
import path from "node:path";
import { Timestamp } from "firebase-admin/firestore";
import { getPoetNames } from "@/lib/data";
import {
  getDb,
  type RaterDoc,
  type RaterStatus,
  type ResponseDoc,
} from "@/lib/db";
import {
  RESPONSES_CSV_HEADERS,
  buildRatersCsvRows,
  buildResponsesCsvRows,
  filterRatersForExport,
  getRatersCsvHeaders,
} from "@/lib/export/csv";

function loadEnvLocalIfPresent() {
  const envLocalPath = path.join(process.cwd(), ".env.local");
  if (fs.existsSync(envLocalPath) && typeof process.loadEnvFile === "function") {
    process.loadEnvFile(envLocalPath);
  }
}

function parseArgs(argv: string[]) {
  const now = new Date();
  const defaultDate = now.toISOString().slice(0, 10);
  let date = defaultDate;
  let outDir: string | null = null;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--date" && argv[i + 1]) {
      date = argv[++i]!;
    } else if (arg === "--out" && argv[i + 1]) {
      outDir = argv[++i]!;
    }
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error(`Invalid --date "${date}". Expected YYYY-MM-DD.`);
  }

  return {
    date,
    outDir: outDir ? path.resolve(outDir) : path.join(process.cwd(), "backups", date),
  };
}

function serializeValue(value: unknown): unknown {
  if (value instanceof Timestamp) {
    return { __firestore_ts: value.toDate().toISOString() };
  }
  if (Array.isArray(value)) {
    return value.map(serializeValue);
  }
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = serializeValue(v);
    }
    return out;
  }
  return value;
}

const COLLECTIONS = [
  "config",
  "counters",
  "raters",
  "responses",
  "admins",
  "admin_audit",
  "id_locks",
] as const;

async function main() {
  loadEnvLocalIfPresent();
  const { date, outDir } = parseArgs(process.argv.slice(2));
  const db = getDb();

  fs.mkdirSync(outDir, { recursive: true });

  const jsonCollections: Record<string, Record<string, unknown>> = {};
  const counts: Record<string, number> = {};

  for (const name of COLLECTIONS) {
    const snap = await db.collection(name).get();
    const docsMap: Record<string, unknown> = {};
    for (const doc of snap.docs) {
      docsMap[doc.id] = serializeValue(doc.data());
    }
    jsonCollections[name] = docsMap;
    counts[name] = snap.size;
  }

  const jsonPath = path.join(outDir, `backup-${date}.json`);
  const payload = {
    created_at: new Date().toISOString(),
    date,
    source: process.env.FIRESTORE_EMULATOR_HOST
      ? `emulator:${process.env.FIRESTORE_EMULATOR_HOST}`
      : `project:${process.env.FIREBASE_PROJECT_ID ?? "unknown"}`,
    counts,
    collections: jsonCollections,
  };
  fs.writeFileSync(jsonPath, JSON.stringify(payload, null, 2), "utf8");

  // Re-read typed raters and responses directly for the 6 CSV files (never id_locks).
  const [ratersSnap, responsesSnap] = await Promise.all([
    db.collection("raters").get(),
    db.collection("responses").get(),
  ]);
  const allRaters = ratersSnap.docs.map((d) => d.data() as RaterDoc);
  const allResponses = responsesSnap.docs.map((d) => d.data() as ResponseDoc);
  const poetNames = getPoetNames();
  const ratersHeaders = getRatersCsvHeaders(poetNames);

  const csvSummary: Record<string, number> = {};
  const groups: Array<"complete" | "partial" | "all"> = ["complete", "partial", "all"];

  const { buildCsv } = await import("@/lib/export/csv");

  for (const group of groups) {
    const filteredRaters = filterRatersForExport(allRaters, group, false).sort((a, b) =>
      a.rater_id.localeCompare(b.rater_id)
    );
    const ratersRows = buildRatersCsvRows(filteredRaters, poetNames);
    const ratersCsv = buildCsv(ratersHeaders, ratersRows, { includeBom: true });
    const ratersFile = `raters_${group}.csv`;
    fs.writeFileSync(path.join(outDir, ratersFile), ratersCsv, "utf8");
    csvSummary[ratersFile] = ratersRows.length;

    const ratersById = new Map<
      string,
      { status: RaterStatus; attention_passed: boolean | null }
    >();
    for (const r of filteredRaters) {
      ratersById.set(r.rater_id, {
        status: r.status,
        attention_passed: r.attention_passed,
      });
    }
    const respRows = buildResponsesCsvRows(allResponses, ratersById);
    const respCsv = buildCsv(RESPONSES_CSV_HEADERS, respRows, { includeBom: true });
    const respFile = `responses_${group}.csv`;
    fs.writeFileSync(path.join(outDir, respFile), respCsv, "utf8");
    csvSummary[respFile] = respRows.length;
  }

  console.log(`Backup written to ${outDir}`);
  console.log("Collection document counts:", counts);
  console.log("CSV row counts:", csvSummary);
}

main().catch((err) => {
  console.error("Backup failed:", err);
  process.exit(1);
});
