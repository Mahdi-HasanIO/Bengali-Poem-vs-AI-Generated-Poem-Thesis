import "server-only";
import fs from "node:fs";
import path from "node:path";
import {
  getDataVersion,
  getDefaultConfig,
  getModels,
  getPairs,
  getPoetNames,
} from "@/lib/data";
import { seedInitialDocs } from "@/lib/db";

function loadEnvLocalIfPresent() {
  const envLocalPath = path.join(process.cwd(), ".env.local");
  if (fs.existsSync(envLocalPath) && typeof process.loadEnvFile === "function") {
    process.loadEnvFile(envLocalPath);
  }
}

async function main() {
  loadEnvLocalIfPresent();

  const args = process.argv.slice(2);
  const force = args.includes("--force");
  const iKnowProd = args.includes("--i-know-this-is-production");
  const isEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);

  if (force && !isEmulator && !iKnowProd) {
    console.error(
      "Refusing --force without FIRESTORE_EMULATOR_HOST set or --i-know-this-is-production."
    );
    process.exit(1);
  }

  const res = await seedInitialDocs({
    configFile: getDefaultConfig(),
    dataVersion: getDataVersion(),
    pairs: getPairs(),
    models: getModels(),
    poetNames: getPoetNames(),
    force,
  });

  console.log(
    `seed-config complete (${isEmulator ? `emulator ${process.env.FIRESTORE_EMULATOR_HOST}` : "production"}):`,
    res
  );
}

main().catch((err) => {
  console.error("seed-config failed:", err);
  process.exit(1);
});
