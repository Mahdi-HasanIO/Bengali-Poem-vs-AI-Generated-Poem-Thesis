import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { handleAdminRouteError } from "@/lib/api/admin-response";
import { getStudyConfig, getSummary, timestampToIso } from "@/lib/db";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request);

    const [config, summary] = await Promise.all([getStudyConfig(), getSummary()]);

    const counts = {
      in_progress: summary?.in_progress ?? 0,
      complete: summary?.complete ?? 0,
      partial: summary?.partial ?? 0,
      attention_failed: summary?.attention_failed ?? 0,
      flagged_participated_before: summary?.flagged_participated_before ?? 0,
      blocked_duplicate_id: summary?.blocked_duplicate_id ?? 0,
      responses_complete: summary?.responses_complete ?? 0,
      responses_partial: summary?.responses_partial ?? 0,
    };

    const { minimum, target, maximum } = config.targets;
    const pct = (value: number, denom: number) =>
      denom > 0 ? Math.round((value / denom) * 1000) / 10 : 0;

    const previewEntry = (type: "Bangla-specific" | "Multilingual") => {
      const stats = summary?.by_llm_type?.[type] ?? {
        n: 0,
        stars_ai_sum: 0,
        stars_real_sum: 0,
        correct: 0,
      };
      return {
        n: stats.n,
        mean_stars_ai: stats.n > 0 ? stats.stars_ai_sum / stats.n : null,
        mean_stars_real: stats.n > 0 ? stats.stars_real_sum / stats.n : null,
        share_human_guess_correct: stats.n > 0 ? stats.correct / stats.n : null,
      };
    };

    return NextResponse.json(
      {
        data_is_demo: config.data_is_demo,
        study_open: config.study_open,
        consent_version: config.consent_version,
        data_version: config.data_version,
        targets: config.targets,
        counts,
        progress: {
          complete: counts.complete,
          minimum,
          target,
          maximum,
          pct_of_minimum: pct(counts.complete, minimum),
          pct_of_target: pct(counts.complete, target),
          pct_of_maximum: pct(counts.complete, maximum),
        },
        by_llm_type_preview: {
          note: "Preview only, not results",
          "Bangla-specific": previewEntry("Bangla-specific"),
          Multilingual: previewEntry("Multilingual"),
        },
        by_llm: summary?.by_llm ?? {},
        by_poet: summary?.by_poet ?? {},
        updated_at: timestampToIso(summary?.updated_at ?? config.updated_at),
      },
      { status: 200 }
    );
  } catch (err) {
    return handleAdminRouteError(err);
  }
}
