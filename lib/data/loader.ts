import "server-only";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import {
  ConsentSchema,
  FormOptionsSchema,
  ModelSchema,
  PairSchema,
  PoemSchema,
  SpecialItemSchema,
  StudyConfigFileSchema,
  type Consent,
  type FormOption,
  type FormOptions,
  type Model,
  type Pair,
  type Poem,
  type SpecialItem,
  type StudyConfigFile,
} from "./schemas";

interface LoadedData {
  poems: Poem[];
  models: Model[];
  pairs: Pair[];
  pairsById: Map<string, Pair>;
  specialItems: SpecialItem[];
  specialItemsById: Map<string, SpecialItem>;
  consent: Consent;
  formOptions: FormOptions;
  config: StudyConfigFile;
  dataVersion: string;
  poetNames: string[];
}

let cachedData: LoadedData | null = null;

function readJsonFile(filePath: string): unknown {
  const raw = fs.readFileSync(filePath, "utf8");
  return JSON.parse(raw) as unknown;
}

export function computeDataVersion(pairs: readonly Pair[]): string {
  const canonicalPairs = [...pairs]
    .sort((a, b) => a.pair_id.localeCompare(b.pair_id))
    .map((pair) => {
      const sorted: Record<string, unknown> = {};
      for (const key of Object.keys(pair).sort()) {
        sorted[key] = pair[key as keyof Pair];
      }
      return sorted;
    });
  const canonicalJson = JSON.stringify(canonicalPairs);
  return crypto.createHash("sha256").update(canonicalJson, "utf8").digest("hex").slice(0, 12);
}

function countNonEmptyLines(text: string): number {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0).length;
}

function validateOptionList(
  name: string,
  items: readonly FormOption[],
  errors: string[]
): void {
  if (items.length === 0) {
    errors.push(`form_options.json ${name} must be non-empty`);
    return;
  }
  const seen = new Set<string>();
  for (const item of items) {
    if (seen.has(item.code)) {
      errors.push(`Duplicate code in form_options.json ${name}: ${item.code}`);
    }
    seen.add(item.code);
  }
  if (items[items.length - 1]!.code !== "other") {
    errors.push(`form_options.json ${name} last entry must have code "other"`);
  }
}

function findConsentPlaceholders(consent: Consent): string[] {
  const texts = [
    consent.title,
    consent.researchers,
    consent.contact_email,
    consent.thank_you,
    ...consent.ticks,
    ...consent.sections.flatMap((s) => [s.heading, s.body]),
  ];
  const found = new Set<string>();
  for (const text of texts) {
    const matches = text.match(/\[[^\]\n]+\]/g);
    if (matches) {
      for (const m of matches) {
        found.add(m);
      }
    }
  }
  return Array.from(found);
}

export interface DataValidationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  stats: {
    poems: number;
    models: number;
    pairs: number;
    specialItems: number;
    universities: number;
    departments: number;
    mockPairs: number;
    mockSpecialItems: number;
    dataVersion: string;
  };
}

export function validateDataDirectory(
  dataDir: string = path.join(process.cwd(), "data"),
  options: { production?: boolean } = {}
): DataValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const poemsRaw = readJsonFile(path.join(dataDir, "poems.json"));
  const modelsRaw = readJsonFile(path.join(dataDir, "models.json"));
  const pairsRaw = readJsonFile(path.join(dataDir, "pairs.json"));
  const specialRaw = readJsonFile(path.join(dataDir, "special_items.json"));
  const consentRaw = readJsonFile(path.join(dataDir, "consent_en.json"));
  const formOptionsRaw = readJsonFile(path.join(dataDir, "form_options.json"));
  const configRaw = readJsonFile(path.join(dataDir, "config.json"));

  const poemsRes = z.array(PoemSchema).safeParse(poemsRaw);
  const modelsRes = z.array(ModelSchema).safeParse(modelsRaw);
  const pairsRes = z.array(PairSchema).safeParse(pairsRaw);
  const specialRes = z.array(SpecialItemSchema).safeParse(specialRaw);
  const consentRes = ConsentSchema.safeParse(consentRaw);
  const formOptionsRes = FormOptionsSchema.safeParse(formOptionsRaw);
  const configRes = StudyConfigFileSchema.safeParse(configRaw);

  if (!poemsRes.success) errors.push(`poems.json schema error: ${poemsRes.error.message}`);
  if (!modelsRes.success) errors.push(`models.json schema error: ${modelsRes.error.message}`);
  if (!pairsRes.success) errors.push(`pairs.json schema error: ${pairsRes.error.message}`);
  if (!specialRes.success) errors.push(`special_items.json schema error: ${specialRes.error.message}`);
  if (!consentRes.success) errors.push(`consent_en.json schema error: ${consentRes.error.message}`);
  if (!formOptionsRes.success) {
    errors.push(`form_options.json schema error: ${formOptionsRes.error.message}`);
  }
  if (!configRes.success) errors.push(`config.json schema error: ${configRes.error.message}`);

  if (
    !poemsRes.success ||
    !modelsRes.success ||
    !pairsRes.success ||
    !specialRes.success ||
    !consentRes.success ||
    !formOptionsRes.success ||
    !configRes.success
  ) {
    return {
      ok: false,
      errors,
      warnings,
      stats: {
        poems: 0,
        models: 0,
        pairs: 0,
        specialItems: 0,
        universities: 0,
        departments: 0,
        mockPairs: 0,
        mockSpecialItems: 0,
        dataVersion: "",
      },
    };
  }

  const poems = poemsRes.data;
  const models = modelsRes.data;
  const pairs = pairsRes.data;
  const specialItems = specialRes.data;
  const consent = consentRes.data;
  const formOptions = formOptionsRes.data;
  const config = configRes.data;

  // Validate form_options.json lists
  validateOptionList("universities", formOptions.universities, errors);
  validateOptionList("departments", formOptions.departments, errors);

  // Validate ID length bounds
  if (config.id_min_length > config.id_max_length) {
    errors.push(
      `config.json id_min_length (${config.id_min_length}) exceeds id_max_length (${config.id_max_length})`
    );
  }

  // Unique poem IDs & non-empty real poems
  const poemMap = new Map<string, Poem>();
  for (const poem of poems) {
    if (poemMap.has(poem.poem_id)) {
      errors.push(`Duplicate poem_id in poems.json: ${poem.poem_id}`);
    }
    poemMap.set(poem.poem_id, poem);
    if (poem.real_poem.trim().length === 0) {
      errors.push(`Empty real_poem in poems.json for ${poem.poem_id}`);
    }
  }

  // Unique model IDs
  const modelMap = new Map<string, Model>();
  for (const model of models) {
    if (modelMap.has(model.model_id)) {
      errors.push(`Duplicate model_id in models.json: ${model.model_id}`);
    }
    modelMap.set(model.model_id, model);
  }

  // Unique pair IDs & referential integrity
  const pairSet = new Set<string>();
  let mockPairs = 0;
  for (const pair of pairs) {
    if (pairSet.has(pair.pair_id)) {
      errors.push(`Duplicate pair_id in pairs.json: ${pair.pair_id}`);
    }
    pairSet.add(pair.pair_id);

    const poem = poemMap.get(pair.poem_id);
    if (!poem) {
      errors.push(`Pair ${pair.pair_id} references unknown poem_id ${pair.poem_id}`);
    }

    const model = modelMap.get(pair.llm);
    if (!model) {
      errors.push(`Pair ${pair.pair_id} references unknown model ${pair.llm}`);
    } else if (model.llm_type !== pair.llm_type) {
      errors.push(
        `Pair ${pair.pair_id} has llm_type "${pair.llm_type}" but models.json has "${model.llm_type}"`
      );
    }

    if (pair.real_poem.trim().length === 0) {
      errors.push(`Pair ${pair.pair_id} has empty real_poem`);
    }
    if (pair.ai_poem.trim().length === 0) {
      errors.push(`Pair ${pair.pair_id} has empty ai_poem`);
    }

    const actualAiLines = countNonEmptyLines(pair.ai_poem);
    if (actualAiLines < 4 || actualAiLines > 8) {
      errors.push(`Pair ${pair.pair_id} ai_poem has ${actualAiLines} lines (expected 4-8)`);
    }
    if (pair.ai_lines < 4 || pair.ai_lines > 8) {
      errors.push(`Pair ${pair.pair_id} ai_lines is ${pair.ai_lines} (expected 4-8)`);
    }

    if (pair.is_mock) {
      mockPairs += 1;
    }
  }

  // Special items checks
  const specialMap = new Map<string, SpecialItem>();
  let mockSpecialItems = 0;
  for (const item of specialItems) {
    if (specialMap.has(item.item_id)) {
      errors.push(`Duplicate item_id in special_items.json: ${item.item_id}`);
    }
    specialMap.set(item.item_id, item);
    if (item.poem_a.trim().length === 0 || item.poem_b.trim().length === 0) {
      errors.push(`Special item ${item.item_id} has empty poem text`);
    }
    if (item.kind === "attention" && item.broken_side !== "A" && item.broken_side !== "B") {
      errors.push(`Attention item ${item.item_id} must define broken_side "A" or "B"`);
    }
    if (item.is_mock) {
      mockSpecialItems += 1;
    }
  }

  if (!specialMap.has("PRACTICE_1") || specialMap.get("PRACTICE_1")?.kind !== "practice") {
    errors.push("special_items.json must include PRACTICE_1 with kind 'practice'");
  }
  if (!specialMap.has("ATTN_1") || specialMap.get("ATTN_1")?.kind !== "attention") {
    errors.push("special_items.json must include ATTN_1 with kind 'attention'");
  }

  if (pairs.length < 400) {
    warnings.push(`pairs.json has ${pairs.length} pairs (fewer than 400)`);
  }

  if (options.production) {
    if (mockPairs > 0) {
      errors.push(`Production validation failed: ${mockPairs} pairs still have is_mock: true`);
    }
    if (mockSpecialItems > 0) {
      errors.push(
        `Production validation failed: ${mockSpecialItems} special items still have is_mock: true`
      );
    }
    const placeholders = findConsentPlaceholders(consent);
    if (placeholders.length > 0) {
      errors.push(
        `Production validation failed: consent_en.json still contains placeholders: ${placeholders.join(", ")}`
      );
    }
    if (consent.is_draft) {
      warnings.push("consent_en.json still has is_draft: true");
    }
    if (config.data_is_demo) {
      warnings.push("config.json still has data_is_demo: true");
    }
  }

  const dataVersion = computeDataVersion(pairs);
  return {
    ok: errors.length === 0,
    errors,
    warnings,
    stats: {
      poems: poems.length,
      models: models.length,
      pairs: pairs.length,
      specialItems: specialItems.length,
      universities: formOptions.universities.length,
      departments: formOptions.departments.length,
      mockPairs,
      mockSpecialItems,
      dataVersion,
    },
  };
}

function loadData(): LoadedData {
  if (cachedData) return cachedData;

  const dataDir = path.join(process.cwd(), "data");
  const poems = z.array(PoemSchema).parse(readJsonFile(path.join(dataDir, "poems.json")));
  const models = z.array(ModelSchema).parse(readJsonFile(path.join(dataDir, "models.json")));
  const pairs = z.array(PairSchema).parse(readJsonFile(path.join(dataDir, "pairs.json")));
  const specialItems = z
    .array(SpecialItemSchema)
    .parse(readJsonFile(path.join(dataDir, "special_items.json")));
  const consent = ConsentSchema.parse(readJsonFile(path.join(dataDir, "consent_en.json")));
  const formOptions = FormOptionsSchema.parse(
    readJsonFile(path.join(dataDir, "form_options.json"))
  );
  const config = StudyConfigFileSchema.parse(readJsonFile(path.join(dataDir, "config.json")));

  const pairsById = new Map<string, Pair>();
  for (const pair of pairs) {
    pairsById.set(pair.pair_id, pair);
  }

  const specialItemsById = new Map<string, SpecialItem>();
  for (const item of specialItems) {
    specialItemsById.set(item.item_id, item);
  }

  const poetNames = Array.from(new Set(poems.map((p) => p.poet)));
  const dataVersion = computeDataVersion(pairs);

  cachedData = {
    poems,
    models,
    pairs,
    pairsById,
    specialItems,
    specialItemsById,
    consent,
    formOptions,
    config,
    dataVersion,
    poetNames,
  };
  return cachedData;
}

export function getPoems(): Poem[] {
  return loadData().poems;
}

export function getPairs(): Pair[] {
  return loadData().pairs;
}

export function getPairById(id: string): Pair | undefined {
  return loadData().pairsById.get(id);
}

export function getPairsByIdMap(): ReadonlyMap<string, Pair> {
  return loadData().pairsById;
}

export function getModels(): Model[] {
  return loadData().models;
}

export function getSpecialItem(id: string): SpecialItem | undefined {
  return loadData().specialItemsById.get(id);
}

export function getConsent(): Consent {
  return loadData().consent;
}

export function getFormOptions(): FormOptions {
  return loadData().formOptions;
}

export function getDefaultConfig(): StudyConfigFile {
  return loadData().config;
}

export function getDataVersion(): string {
  return loadData().dataVersion;
}

export function getPoetNames(): string[] {
  return loadData().poetNames;
}
