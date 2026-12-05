import "server-only";
import type { Timestamp } from "firebase-admin/firestore";
import type { Model, Pair, Poem } from "@/lib/data";
import type { CoverageDoc, RaterDoc, RaterStatus, ResponseDoc } from "@/lib/db";

export const UTF8_BOM = "\uFEFF";
export const CRLF = "\r\n";

export type ExportGroup = "complete" | "partial" | "all";
export type ExportFileKind = "responses" | "raters" | "assignments" | "coverage";

export type TimestampLike = Timestamp | string | Date | null | undefined;

export function toIso(value: TimestampLike): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (value instanceof Date) return value.toISOString();
  if (typeof (value as Timestamp).toDate === "function") {
    return (value as Timestamp).toDate().toISOString();
  }
  return "";
}

/**
 * RFC 4180 field escaping. Wraps in double quotes if the string contains
 * comma, double quote, CR, or LF, and doubles embedded double quotes.
 */
export function escapeCsvField(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";

  const str = String(value);
  if (
    str.includes(",") ||
    str.includes('"') ||
    str.includes("\r") ||
    str.includes("\n")
  ) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatCsvRow(fields: readonly unknown[]): string {
  return fields.map(escapeCsvField).join(",");
}

export function buildCsv(
  headers: readonly string[],
  rows: Iterable<readonly unknown[]>,
  options: { includeBom?: boolean } = {}
): string {
  const includeBom = options.includeBom ?? true;
  const lines: string[] = [formatCsvRow(headers)];
  for (const row of rows) {
    lines.push(formatCsvRow(row));
  }
  const body = lines.join(CRLF) + CRLF;
  return includeBom ? UTF8_BOM + body : body;
}

export function createCsvStream(
  headers: readonly string[],
  rows: Iterable<readonly unknown[]>,
  options: { includeBom?: boolean; chunkSize?: number } = {}
): ReadableStream<Uint8Array> {
  const includeBom = options.includeBom ?? true;
  const chunkSize = options.chunkSize ?? 100;
  const encoder = new TextEncoder();

  return new ReadableStream<Uint8Array>({
    start(controller) {
      try {
        const prefix = includeBom ? UTF8_BOM : "";
        controller.enqueue(encoder.encode(prefix + formatCsvRow(headers) + CRLF));

        let buffer: string[] = [];
        for (const row of rows) {
          buffer.push(formatCsvRow(row) + CRLF);
          if (buffer.length >= chunkSize) {
            controller.enqueue(encoder.encode(buffer.join("")));
            buffer = [];
          }
        }
        if (buffer.length > 0) {
          controller.enqueue(encoder.encode(buffer.join("")));
        }
        controller.close();
      } catch (err) {
        controller.error(err);
      }
    },
  });
}

export function poetFamiliarityColumn(poetName: string): string {
  const slug = poetName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
  return `fam_${slug}`;
}

export function filterRatersForExport<
  T extends Pick<RaterDoc, "rater_id" | "status" | "flags">
>(raters: readonly T[], group: ExportGroup, excludeTest: boolean): T[] {
  return raters.filter((r) => {
    if (excludeTest && Array.isArray(r.flags) && r.flags.includes("test")) {
      return false;
    }
    if (group === "complete") return r.status === "complete";
    if (group === "partial") return r.status === "partial";
    return true;
  });
}

export function getExportFilename(file: ExportFileKind, group: ExportGroup): string {
  if (file === "responses") return `responses_${group}.csv`;
  if (file === "raters") return `raters_${group}.csv`;
  if (file === "assignments") return "assignments_all.csv";
  return "coverage.csv";
}

export type ExportableRater = Omit<
  RaterDoc,
  | "session_token_hash"
  | "id_hash"
  | "assignments"
  | "agg"
  | "consent_at"
  | "session_started_at"
  | "assigned_at"
  | "finished_at"
  | "thanked_at"
  | "eligibility_at"
> & {
  consent_at: TimestampLike;
  session_started_at: TimestampLike;
  assigned_at: TimestampLike;
  finished_at: TimestampLike;
  thanked_at: TimestampLike;
  eligibility_at: TimestampLike;
};

export type ExportableResponse = Omit<
  ResponseDoc,
  "shown_at" | "first_answer_at" | "submitted_at"
> & {
  shown_at: TimestampLike;
  first_answer_at: TimestampLike;
  submitted_at: TimestampLike;
};

export function getRatersCsvHeaders(poetNames: readonly string[]): string[] {
  return [
    "rater_id",
    "status",
    "consent_version",
    "data_version",
    "consent_at",
    "session_started_at",
    "assigned_at",
    "finished_at",
    "thanked_at",
    "current_position",
    "device_type",
    "browser_family",
    "university",
    "university_other",
    "department",
    "department_other",
    "eligibility_at",
    "age_band",
    "education_level",
    "lit_background",
    "lit_description",
    "bangla_reading",
    "poetry_reading",
    "poetry_writing",
    "ai_use",
    "first_language",
    "first_language_other",
    "gender",
    "participated_before",
    "attention_passed",
    "decision_reason",
    "comment",
    "flags",
    ...poetNames.map(poetFamiliarityColumn),
  ];
}

export function buildRatersCsvRows(
  raters: readonly ExportableRater[],
  poetNames: readonly string[]
): unknown[][] {
  return raters.map((r) => [
    r.rater_id,
    r.status,
    r.consent_version,
    r.data_version,
    toIso(r.consent_at),
    toIso(r.session_started_at),
    toIso(r.assigned_at),
    toIso(r.finished_at),
    toIso(r.thanked_at),
    r.current_position,
    r.device_type,
    r.browser_family,
    r.university ?? "",
    r.university_other ?? "",
    r.department ?? "",
    r.department_other ?? "",
    toIso(r.eligibility_at),
    r.age_band ?? "",
    r.education_level ?? "",
    r.lit_background === null ? "" : r.lit_background,
    r.lit_description ?? "",
    r.bangla_reading ?? "",
    r.poetry_reading ?? "",
    r.poetry_writing ?? "",
    r.ai_use ?? "",
    r.first_language ?? "",
    r.first_language_other ?? "",
    r.gender ?? "",
    r.participated_before ?? "",
    r.attention_passed === null ? "" : r.attention_passed,
    r.decision_reason ?? "",
    r.comment ?? "",
    Array.isArray(r.flags) ? r.flags.join(";") : "",
    ...poetNames.map((poet) =>
      r.poet_familiarity && poet in r.poet_familiarity ? r.poet_familiarity[poet] : ""
    ),
  ]);
}

export const RESPONSES_CSV_HEADERS = [
  "response_id",
  "rater_id",
  "pair_id",
  "poem_id",
  "llm",
  "llm_type",
  "poet",
  "page_type",
  "display_order",
  "ai_position",
  "is_attention_check",
  "stars_A",
  "stars_B",
  "preferred",
  "human_guess",
  "confidence",
  "familiar_with",
  "shown_at",
  "first_answer_at",
  "submitted_at",
  "time_on_pair_s",
  "time_to_first_answer_s",
  "active_time_s",
  "tab_hidden_count",
  "hidden_time_s",
  "answer_changes",
  "correct",
  "rating_gap",
  "tie",
  "rater_status",
  "rater_attention_passed",
] as const;

export function computeResponseDerivedFields(response: {
  is_attention_check: boolean;
  ai_position: "A" | "B" | null;
  stars_A: number;
  stars_B: number;
  human_guess: "A" | "B";
}): {
  correct: 0 | 1 | "";
  rating_gap: number | "";
  tie: 0 | 1;
} {
  const tie: 0 | 1 = response.stars_A === response.stars_B ? 1 : 0;

  if (
    response.is_attention_check ||
    (response.ai_position !== "A" && response.ai_position !== "B")
  ) {
    return { correct: "", rating_gap: "", tie };
  }

  const realSide = response.ai_position === "A" ? "B" : "A";
  const correct: 0 | 1 = response.human_guess === realSide ? 1 : 0;
  const aiStars = response.ai_position === "A" ? response.stars_A : response.stars_B;
  const realStars = response.ai_position === "A" ? response.stars_B : response.stars_A;
  const rating_gap = aiStars - realStars;

  return { correct, rating_gap, tie };
}

export function buildResponsesCsvRows(
  responses: readonly ExportableResponse[],
  ratersById: ReadonlyMap<
    string,
    { status: RaterStatus; attention_passed: boolean | null }
  >
): unknown[][] {
  const sorted = [...responses].sort((a, b) => {
    const rCmp = a.rater_id.localeCompare(b.rater_id);
    return rCmp !== 0 ? rCmp : a.display_order - b.display_order;
  });

  const rows: unknown[][] = [];
  for (const resp of sorted) {
    const raterMeta = ratersById.get(resp.rater_id);
    if (!raterMeta) continue;

    const nn = String(resp.display_order).padStart(2, "0");
    const responseId = `${resp.rater_id}_${nn}`;
    const derived = computeResponseDerivedFields(resp);

    rows.push([
      responseId,
      resp.rater_id,
      resp.pair_id,
      resp.poem_id,
      resp.llm ?? "",
      resp.llm_type ?? "",
      resp.poet ?? "",
      resp.page_type ?? "",
      resp.display_order,
      resp.ai_position ?? "",
      resp.is_attention_check,
      resp.stars_A,
      resp.stars_B,
      resp.preferred,
      resp.human_guess,
      resp.confidence,
      resp.familiar_with,
      toIso(resp.shown_at),
      toIso(resp.first_answer_at),
      toIso(resp.submitted_at),
      resp.time_on_pair_s,
      resp.time_to_first_answer_s,
      resp.active_time_s,
      resp.tab_hidden_count,
      resp.hidden_time_s,
      resp.answer_changes,
      derived.correct,
      derived.rating_gap,
      derived.tie,
      raterMeta.status,
      raterMeta.attention_passed === null ? "" : raterMeta.attention_passed,
    ]);
  }

  return rows;
}

export const ASSIGNMENTS_CSV_HEADERS = [
  "rater_id",
  "rater_status",
  "display_order",
  "type",
  "pair_id",
  "item_id",
  "page_type",
  "ai_position",
  "reserved_at",
  "released_at",
  "answered",
  "shown_at",
] as const;

export function buildAssignmentsCsvRows(
  raters: readonly Pick<RaterDoc, "rater_id" | "status" | "assignments">[]
): unknown[][] {
  const sortedRaters = [...raters].sort((a, b) => a.rater_id.localeCompare(b.rater_id));
  const rows: unknown[][] = [];

  for (const rater of sortedRaters) {
    const assignments = [...(rater.assignments ?? [])].sort(
      (a, b) => a.display_order - b.display_order
    );
    for (const a of assignments) {
      rows.push([
        rater.rater_id,
        rater.status,
        a.display_order,
        a.type,
        a.pair_id ?? "",
        a.item_id ?? "",
        a.page_type ?? "",
        a.ai_position ?? "",
        toIso(a.reserved_at),
        toIso(a.released_at),
        a.answered,
        toIso(a.shown_at),
      ]);
    }
  }

  return rows;
}

export const COVERAGE_CSV_HEADERS = [
  "pair_id",
  "poem_id",
  "poet",
  "theme_label",
  "llm",
  "llm_type",
  "missing",
  "page1",
  "total",
  "cap_per_pair",
  "remaining_to_cap",
] as const;

export function buildCoverageCsvRows(params: {
  poems: readonly Poem[];
  models: readonly Model[];
  pairsById: ReadonlyMap<string, Pair>;
  coverage: CoverageDoc | null;
  capPerPair: number;
}): unknown[][] {
  const rows: unknown[][] = [];
  const covPairs = params.coverage?.pairs ?? {};

  for (const poem of params.poems) {
    for (const model of params.models) {
      const pairId = `${poem.poem_id}_${model.model_id}`;
      const pair = params.pairsById.get(pairId);
      const counts = covPairs[pairId] ?? { page1: 0, total: 0 };
      const missing = !pair;
      rows.push([
        pairId,
        poem.poem_id,
        poem.poet,
        poem.theme_label,
        model.model_id,
        model.llm_type,
        missing,
        missing ? 0 : counts.page1,
        missing ? 0 : counts.total,
        params.capPerPair,
        missing ? 0 : Math.max(0, params.capPerPair - counts.total),
      ]);
    }
  }

  return rows;
}
