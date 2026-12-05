import { describe, expect, it } from "vitest";
import { getModels, getPairsByIdMap, getPoems, getPoetNames } from "@/lib/data";
import {
  CRLF,
  RESPONSES_CSV_HEADERS,
  UTF8_BOM,
  buildCoverageCsvRows,
  buildCsv,
  buildRatersCsvRows,
  buildResponsesCsvRows,
  computeResponseDerivedFields,
  filterRatersForExport,
  getRatersCsvHeaders,
  type ExportableRater,
  type ExportableResponse,
} from "@/lib/export/csv";

/**
 * Minimal RFC 4180 parser for round-trip verification in tests.
 */
function parseRfc4180Csv(raw: string): string[][] {
  const withoutBom = raw.startsWith(UTF8_BOM) ? raw.slice(1) : raw;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < withoutBom.length; i++) {
    const ch = withoutBom[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (withoutBom[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\r" && withoutBom[i + 1] === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      i += 1;
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

describe("CSV export builders", () => {
  it("adds UTF-8 BOM, CRLF endings, RFC 4180 quoting, and round-trips Bangla text", () => {
    const banglaDecision = 'ছন্দ ভালো ছিল, "উপমা" অসাধারণ!\nদ্বিতীয় লাইন';
    const csv = buildCsv(["col_a", "col_b"], [["plain", banglaDecision]]);

    expect(csv.startsWith(UTF8_BOM)).toBe(true);
    expect(csv.includes(CRLF)).toBe(true);
    expect(csv.endsWith(CRLF)).toBe(true);

    const parsed = parseRfc4180Csv(csv);
    expect(parsed).toEqual([
      ["col_a", "col_b"],
      ["plain", banglaDecision],
    ]);
  });

  it("computes correct, rating_gap, and tie accurately for study and attention rows", () => {
    // AI on A, human guesses B (real) -> correct=1, gap=2-5=-3, tie=0
    expect(
      computeResponseDerivedFields({
        is_attention_check: false,
        ai_position: "A",
        stars_A: 2,
        stars_B: 5,
        human_guess: "B",
      })
    ).toEqual({ correct: 1, rating_gap: -3, tie: 0 });

    // AI on B, human guesses B (AI) -> correct=0, gap=4-4=0, tie=1
    expect(
      computeResponseDerivedFields({
        is_attention_check: false,
        ai_position: "B",
        stars_A: 4,
        stars_B: 4,
        human_guess: "B",
      })
    ).toEqual({ correct: 0, rating_gap: 0, tie: 1 });

    // Attention row -> correct="", rating_gap="", tie=0
    expect(
      computeResponseDerivedFields({
        is_attention_check: true,
        ai_position: null,
        stars_A: 5,
        stars_B: 1,
        human_guess: "A",
      })
    ).toEqual({ correct: "", rating_gap: "", tie: 0 });
  });

  it("builds raters CSV with university/department/fam_<poet> and excludes secret fields", () => {
    const poetNames = getPoetNames();
    const headers = getRatersCsvHeaders(poetNames);

    expect(headers).toContain("university");
    expect(headers).toContain("department");
    expect(headers).not.toContain("session_token_hash");
    expect(headers).not.toContain("id_hash");
    expect(headers).not.toContain("assignments");
    expect(headers).toContain("fam_jibanananda_das");

    const raters: ExportableRater[] = [
      {
        rater_id: "R_aaaaaaaaaa",
        status: "complete",
        consent_version: "v1-2026-12",
        data_version: "abc123",
        consent_at: "2026-12-01T10:00:00.000Z",
        session_started_at: "2026-12-01T10:00:00.000Z",
        assigned_at: "2026-12-01T10:01:00.000Z",
        finished_at: "2026-12-01T10:15:00.000Z",
        thanked_at: "2026-12-01T10:15:00.000Z",
        current_position: 14,
        device_type: "mobile",
        browser_family: "Chrome",
        university: "metropolitan",
        university_other: null,
        department: "cse",
        department_other: null,
        eligibility_at: "2026-12-01T10:00:30.000Z",
        age_band: "21-23",
        education_level: "undergraduate",
        lit_background: false,
        lit_description: "",
        bangla_reading: "daily",
        poetry_reading: 4,
        poetry_writing: "sometimes",
        ai_use: "often",
        first_language: "bangla",
        first_language_other: "",
        gender: "no_answer",
        participated_before: "no",
        attention_passed: true,
        decision_reason: "কবিতার ছন্দ ও ভাষা",
        comment: "খুব ভালো গবেষণা",
        flags: ["participated_before", "test"],
        poet_familiarity: {
          "Jibanananda Das": 5,
          "Michael Madhusudan Dutta": 4,
          "Sukanta Bhattacharya": 4,
          "Satyendranath Dutta": 3,
          "Jatindranath Sengupta": 2,
        },
      },
      {
        rater_id: "R_bbbbbbbbbb",
        status: "partial",
        consent_version: "v1-2026-12",
        data_version: "abc123",
        consent_at: "2026-12-01T11:00:00.000Z",
        session_started_at: "2026-12-01T11:00:00.000Z",
        assigned_at: null,
        finished_at: null,
        thanked_at: null,
        current_position: 0,
        device_type: "desktop",
        browser_family: "Firefox",
        university: "sust",
        university_other: null,
        department: "english",
        department_other: null,
        eligibility_at: "2026-12-01T11:00:30.000Z",
        age_band: null,
        education_level: null,
        lit_background: null,
        lit_description: null,
        bangla_reading: null,
        poetry_reading: null,
        poetry_writing: null,
        ai_use: null,
        first_language: null,
        first_language_other: null,
        gender: null,
        participated_before: null,
        attention_passed: null,
        decision_reason: null,
        comment: null,
        flags: [],
        poet_familiarity: null,
      },
    ];

    expect(filterRatersForExport(raters, "complete", false).map((r) => r.rater_id)).toEqual([
      "R_aaaaaaaaaa",
    ]);
    expect(filterRatersForExport(raters, "complete", true)).toEqual([]);
    expect(filterRatersForExport(raters, "partial", false).map((r) => r.rater_id)).toEqual([
      "R_bbbbbbbbbb",
    ]);

    const rows = buildRatersCsvRows([raters[0]!], poetNames);
    const csv = buildCsv(headers, rows);
    const parsed = parseRfc4180Csv(csv);
    expect(parsed.length).toBe(2);
    const headerRow = parsed[0]!;
    const dataRow = parsed[1]!;

    expect(dataRow[headerRow.indexOf("university")]).toBe("metropolitan");
    expect(dataRow[headerRow.indexOf("department")]).toBe("cse");
    expect(dataRow[headerRow.indexOf("flags")]).toBe("participated_before;test");
    expect(dataRow[headerRow.indexOf("decision_reason")]).toBe("কবিতার ছন্দ ও ভাষা");
    expect(dataRow[headerRow.indexOf("fam_jibanananda_das")]).toBe("5");
  });

  it("builds responses CSV with joined rater metadata and derived columns", () => {
    const responses: ExportableResponse[] = [
      {
        rater_id: "R_aaaaaaaaaa",
        pair_id: "P01_LLM_01",
        poem_id: "P01",
        llm: "LLM_01",
        llm_type: "Multilingual",
        poet: "Jibanananda Das",
        page_type: 1,
        display_order: 1,
        ai_position: "A",
        is_attention_check: false,
        stars_A: 2,
        stars_B: 5,
        preferred: "B",
        human_guess: "B",
        confidence: 4,
        familiar_with: "none",
        shown_at: "2026-12-01T10:02:00.000Z",
        first_answer_at: "2026-12-01T10:02:10.000Z",
        submitted_at: "2026-12-01T10:02:30.000Z",
        time_on_pair_s: 30,
        time_to_first_answer_s: 10,
        active_time_s: 28,
        tab_hidden_count: 0,
        hidden_time_s: 0,
        answer_changes: 1,
      },
      {
        rater_id: "R_aaaaaaaaaa",
        pair_id: "ATTN_1",
        poem_id: "ATTN_1",
        llm: null,
        llm_type: null,
        poet: null,
        page_type: null,
        display_order: 2,
        ai_position: null,
        is_attention_check: true,
        stars_A: 5,
        stars_B: 1,
        preferred: "A",
        human_guess: "A",
        confidence: 5,
        familiar_with: "none",
        shown_at: "2026-12-01T10:03:00.000Z",
        first_answer_at: "2026-12-01T10:03:05.000Z",
        submitted_at: "2026-12-01T10:03:15.000Z",
        time_on_pair_s: 15,
        time_to_first_answer_s: 5,
        active_time_s: 15,
        tab_hidden_count: 0,
        hidden_time_s: 0,
        answer_changes: 0,
      },
    ];

    const ratersById = new Map([
      ["R_aaaaaaaaaa", { status: "complete" as const, attention_passed: true }],
    ]);

    const rows = buildResponsesCsvRows(responses, ratersById);
    const csv = buildCsv(RESPONSES_CSV_HEADERS, rows);
    const parsed = parseRfc4180Csv(csv);
    expect(parsed.length).toBe(3);

    const h = parsed[0]!;
    const r1 = parsed[1]!;
    const r2 = parsed[2]!;

    expect(r1[h.indexOf("response_id")]).toBe("R_aaaaaaaaaa_01");
    expect(r1[h.indexOf("correct")]).toBe("1");
    expect(r1[h.indexOf("rating_gap")]).toBe("-3");
    expect(r1[h.indexOf("tie")]).toBe("0");
    expect(r1[h.indexOf("rater_status")]).toBe("complete");
    expect(r1[h.indexOf("rater_attention_passed")]).toBe("true");

    expect(r2[h.indexOf("response_id")]).toBe("R_aaaaaaaaaa_02");
    expect(r2[h.indexOf("correct")]).toBe("");
    expect(r2[h.indexOf("rating_gap")]).toBe("");
    expect(r2[h.indexOf("tie")]).toBe("0");
  });

  it("builds 400-row coverage CSV marking missing pairs cleanly", () => {
    const rows = buildCoverageCsvRows({
      poems: getPoems(),
      models: getModels(),
      pairsById: getPairsByIdMap(),
      coverage: null,
      capPerPair: 6,
    });
    expect(rows.length).toBe(400);
  });
});
