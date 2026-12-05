import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { handleAdminRouteError } from "@/lib/api/admin-response";
import { getModels, getPairsByIdMap, getPoems, getPoetNames } from "@/lib/data";
import {
  fetchAllResponsesForExport,
  fetchRatersForExport,
  getCoverage,
  getStudyConfigFresh,
  releaseAllExpiredRaters,
  writeAdminAudit,
} from "@/lib/db";
import {
  ASSIGNMENTS_CSV_HEADERS,
  COVERAGE_CSV_HEADERS,
  RESPONSES_CSV_HEADERS,
  buildAssignmentsCsvRows,
  buildCoverageCsvRows,
  buildRatersCsvRows,
  buildResponsesCsvRows,
  createCsvStream,
  filterRatersForExport,
  getExportFilename,
  getRatersCsvHeaders,
  type ExportFileKind,
  type ExportGroup,
} from "@/lib/export/csv";

export const runtime = "nodejs";

const GroupSchema = z.enum(["complete", "partial", "all"]);
const FileSchema = z.enum(["responses", "raters", "assignments", "coverage"]);

export async function GET(request: NextRequest) {
  try {
    const admin = await requireAdmin(request);
    const sp = request.nextUrl.searchParams;

    const file: ExportFileKind = FileSchema.parse(sp.get("file"));
    const rawGroup = sp.get("group");
    const group: ExportGroup =
      rawGroup !== null
        ? GroupSchema.parse(rawGroup)
        : file === "assignments" || file === "coverage"
          ? "all"
          : GroupSchema.parse(rawGroup);

    const rawExcludeTest = sp.get("excludeTest");
    const excludeTest = rawExcludeTest === "1" || rawExcludeTest === "true";

    const config = await getStudyConfigFresh();
    const nowMs = Date.now();
    await releaseAllExpiredRaters(nowMs, config.reservation_hours);

    let headers: readonly string[];
    let rows: unknown[][];

    if (file === "coverage") {
      const coverage = await getCoverage();
      headers = COVERAGE_CSV_HEADERS;
      rows = buildCoverageCsvRows({
        poems: getPoems(),
        models: getModels(),
        pairsById: getPairsByIdMap(),
        coverage,
        capPerPair: config.cap_per_pair,
      });
    } else if (file === "assignments") {
      const allRaters = await fetchRatersForExport();
      const filteredRaters = filterRatersForExport(allRaters, "all", excludeTest);
      headers = ASSIGNMENTS_CSV_HEADERS;
      rows = buildAssignmentsCsvRows(filteredRaters);
    } else if (file === "raters") {
      const poetNames = getPoetNames();
      const statusFilter = group === "all" ? undefined : group;
      const raters = await fetchRatersForExport(statusFilter);
      const filteredRaters = filterRatersForExport(raters, group, excludeTest);
      filteredRaters.sort((a, b) => a.rater_id.localeCompare(b.rater_id));
      headers = getRatersCsvHeaders(poetNames);
      rows = buildRatersCsvRows(filteredRaters, poetNames);
    } else {
      const statusFilter = group === "all" ? undefined : group;
      const raters = await fetchRatersForExport(statusFilter);
      const filteredRaters = filterRatersForExport(raters, group, excludeTest);

      const ratersById = new Map<
        string,
        { status: "in_progress" | "complete" | "partial"; attention_passed: boolean | null }
      >();
      for (const r of filteredRaters) {
        ratersById.set(r.rater_id, {
          status: r.status,
          attention_passed: r.attention_passed,
        });
      }

      const allResponses =
        ratersById.size === 0 ? [] : await fetchAllResponsesForExport();
      headers = RESPONSES_CSV_HEADERS;
      rows = buildResponsesCsvRows(allResponses, ratersById);
    }

    const filename = getExportFilename(file, group);
    await writeAdminAudit(
      admin.email,
      "export",
      `file=${filename} group=${group} excludeTest=${excludeTest} rows=${rows.length}`,
      nowMs
    );

    const stream = createCsvStream(headers, rows, { includeBom: true });

    return new Response(stream, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return handleAdminRouteError(err);
  }
}
