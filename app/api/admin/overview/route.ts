import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { handleAdminRouteError } from "@/lib/api/admin-response";
import { getPoetNames } from "@/lib/data";
import { getStudyConfigFresh, getSummary, timestampToIso } from "@/lib/db";
import {
  createEmptyScale5,
  normalizeFamiliarWith,
  normalizeScale5,
  type Scale5Dist,
} from "@/lib/study/release";
import { createEmptyAnswersDist } from "@/lib/study/summary";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request);

    const [config, summary] = await Promise.all([getStudyConfigFresh(), getSummary()]);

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

    const emptyAnswers = createEmptyAnswersDist();
    const poetFamiliarity: Record<string, Scale5Dist> = {};
    for (const poet of getPoetNames()) {
      poetFamiliarity[poet] = normalizeScale5(summary?.poet_familiarity?.[poet]);
    }
    if (summary?.poet_familiarity) {
      for (const [poet, dist] of Object.entries(summary.poet_familiarity)) {
        if (!poetFamiliarity[poet]) {
          poetFamiliarity[poet] = normalizeScale5(dist) ?? createEmptyScale5();
        }
      }
    }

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
        summary_distributions: {
          answers: {
            university: summary?.answers?.university ?? emptyAnswers.university,
            department: summary?.answers?.department ?? emptyAnswers.department,
            age_band: summary?.answers?.age_band ?? emptyAnswers.age_band,
            education_level: summary?.answers?.education_level ?? emptyAnswers.education_level,
            lit_background: summary?.answers?.lit_background ?? emptyAnswers.lit_background,
            bangla_reading: summary?.answers?.bangla_reading ?? emptyAnswers.bangla_reading,
            poetry_writing: summary?.answers?.poetry_writing ?? emptyAnswers.poetry_writing,
            ai_use: summary?.answers?.ai_use ?? emptyAnswers.ai_use,
            first_language: summary?.answers?.first_language ?? emptyAnswers.first_language,
            gender: summary?.answers?.gender ?? emptyAnswers.gender,
            participated_before:
              summary?.answers?.participated_before ?? emptyAnswers.participated_before,
          },
          poetry_reading: normalizeScale5(summary?.poetry_reading),
          poet_familiarity: poetFamiliarity,
          stars_ai_dist: normalizeScale5(summary?.stars_ai_dist),
          stars_real_dist: normalizeScale5(summary?.stars_real_dist),
          confidence_dist: normalizeScale5(summary?.confidence_dist),
          preferred_ai: summary?.preferred_ai ?? 0,
          familiar_with: normalizeFamiliarWith(summary?.familiar_with),
          free_text_counts: {
            decision_reason: summary?.free_text_counts?.decision_reason ?? 0,
            comment: summary?.free_text_counts?.comment ?? 0,
          },
          recent_decision_reasons: summary?.recent_decision_reasons ?? [],
          recent_comments: summary?.recent_comments ?? [],
        },
        updated_at: timestampToIso(summary?.updated_at ?? config.updated_at),
      },
      { status: 200 }
    );
  } catch (err) {
    return handleAdminRouteError(err);
  }
}
