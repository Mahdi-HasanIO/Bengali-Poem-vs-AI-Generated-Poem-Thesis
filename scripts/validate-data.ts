import "server-only";
import { validateDataDirectory } from "@/lib/data";

function main() {
  const args = process.argv.slice(2);
  const production = args.includes("--production");

  const result = validateDataDirectory(undefined, { production });

  console.log("Data validation summary:");
  console.log(`  poems: ${result.stats.poems}`);
  console.log(`  models: ${result.stats.models}`);
  console.log(`  pairs: ${result.stats.pairs}`);
  console.log(`  special_items: ${result.stats.specialItems}`);
  console.log(`  universities: ${result.stats.universities}`);
  console.log(`  departments: ${result.stats.departments}`);
  console.log(`  mock pairs: ${result.stats.mockPairs}`);
  console.log(`  mock special items: ${result.stats.mockSpecialItems}`);
  console.log(`  data_version: ${result.stats.dataVersion}`);

  for (const w of result.warnings) {
    console.warn(`WARN: ${w}`);
  }
  for (const e of result.errors) {
    console.error(`ERROR: ${e}`);
  }

  if (!result.ok) {
    process.exit(1);
  }
  console.log(production ? "Validation PASSED (production mode)." : "Validation PASSED.");
}

main();
