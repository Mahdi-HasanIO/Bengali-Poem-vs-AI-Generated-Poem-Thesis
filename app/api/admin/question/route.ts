import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { handleAdminRouteError } from "@/lib/api/admin-response";
import { getFormOptions } from "@/lib/data";
import { listRatersPage, listResponsesPage, timestampToIso } from "@/lib/db";
import {
  formatOptionLabel,
  getQuestionDefinition,
  resolveQuestionOptions,
  type QuestionKey,
} from "@/lib/study/questions";

export const runtime = "nodejs";

const QuestionKeySchema = z.enum([
  "university",
  "department",
  "age_band",
  "education_level",
  "lit_background",
  "bangla_reading",
  "poetry_reading",
  "poetry_writing",
  "ai_use",
  "first_language",
  "gender",
  "participated_before",
  "stars",
  "confidence",
  "familiar_with",
  "poet_familiarity",
  "decision_reason",
  "comment",
]);

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request);

    const rawQ = request.nextUrl.searchParams.get("q") ?? "university";
    const q = QuestionKeySchema.parse(rawQ) as QuestionKey;
    const cursor = request.nextUrl.searchParams.get("cursor");
    const def = getQuestionDefinition(q);

    if (def.source === "response") {
      const page = await listResponsesPage({
        cursor,
        attention: false,
        limit: 20,
      });
      const options = resolveQuestionOptions(q, [], []);
      const items = page.items.map((resp) => {
        let displayValue = "";
        if (q === "stars") {
          displayValue = `Poem A: ${resp.stars_A}/5 · Poem B: ${resp.stars_B}/5`;
        } else if (q === "confidence") {
          displayValue = `${resp.confidence} / 5`;
        } else if (q === "familiar_with") {
          displayValue = formatOptionLabel(resp.familiar_with, options);
        }
        return {
          id: resp.response_id,
          rater_id: resp.rater_id,
          pair_id: resp.pair_id,
          answered_at: timestampToIso(resp.submitted_at),
          answer: displayValue,
        };
      });

      return NextResponse.json(
        {
          question: q,
          source: "response",
          items,
          next_cursor: page.next_cursor,
          has_more: page.has_more,
        },
        { status: 200 }
      );
    }

    const page = await listRatersPage({
      cursor,
      status: "complete",
      limit: 20,
    });
    const formOptions = getFormOptions();
    const options = resolveQuestionOptions(
      q,
      formOptions.universities,
      formOptions.departments
    );

    const items = page.items.map((r) => {
      let answer = "—";
      switch (q) {
        case "university":
          answer = formatOptionLabel(r.university, options, r.university_other);
          break;
        case "department":
          answer = formatOptionLabel(r.department, options, r.department_other);
          break;
        case "age_band":
          answer = formatOptionLabel(r.age_band, options);
          break;
        case "education_level":
          answer = formatOptionLabel(r.education_level, options);
          break;
        case "lit_background":
          answer =
            r.lit_background === null
              ? "—"
              : formatOptionLabel(
                  r.lit_background ? "yes" : "no",
                  options,
                  r.lit_background ? r.lit_description : null
                );
          break;
        case "bangla_reading":
          answer = formatOptionLabel(r.bangla_reading, options);
          break;
        case "poetry_reading":
          answer = r.poetry_reading !== null ? `${r.poetry_reading} / 5` : "—";
          break;
        case "poetry_writing":
          answer = formatOptionLabel(r.poetry_writing, options);
          break;
        case "ai_use":
          answer = formatOptionLabel(r.ai_use, options);
          break;
        case "first_language":
          answer = formatOptionLabel(r.first_language, options, r.first_language_other);
          break;
        case "gender":
          answer = formatOptionLabel(r.gender, options);
          break;
        case "participated_before":
          answer = formatOptionLabel(r.participated_before, options);
          break;
        case "poet_familiarity":
          answer = r.poet_familiarity
            ? Object.entries(r.poet_familiarity)
                .map(([poet, score]) => `${poet}: ${score}`)
                .join(" · ")
            : "—";
          break;
        case "decision_reason":
          answer = r.decision_reason?.trim() || "(no answer)";
          break;
        case "comment":
          answer = r.comment?.trim() || "(no answer)";
          break;
      }

      return {
        id: r.rater_id,
        rater_id: r.rater_id,
        answered_at: timestampToIso(r.finished_at ?? r.session_started_at),
        answer,
      };
    });

    return NextResponse.json(
      {
        question: q,
        source: "rater",
        items,
        next_cursor: page.next_cursor,
        has_more: page.has_more,
      },
      { status: 200 }
    );
  } catch (err) {
    return handleAdminRouteError(err);
  }
}
