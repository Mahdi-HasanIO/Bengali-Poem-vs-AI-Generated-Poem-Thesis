import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { handleAdminRouteError } from "@/lib/api/admin-response";
import { getPairsByIdMap } from "@/lib/data";
import { getCompleteRaterStep, timestampToIso } from "@/lib/db";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request);

    const id = request.nextUrl.searchParams.get("id");
    const cursor = request.nextUrl.searchParams.get("cursor");
    const rawDir = request.nextUrl.searchParams.get("dir");
    const dir: "next" | "prev" = rawDir === "prev" ? "prev" : "next";

    const detail = await getCompleteRaterStep({ id, cursor, dir });
    if (!detail) {
      return NextResponse.json({ rater: null, responses: [] }, { status: 200 });
    }

    const { rater, responses } = detail;
    const pairsById = getPairsByIdMap();

    // Omit session_token_hash and id_hash explicitly.
    const {
      session_token_hash: _omitTokenHash,
      id_hash: _omitIdHash,
      ...safeRater
    } = rater;
    void _omitTokenHash;
    void _omitIdHash;

    return NextResponse.json(
      {
        rater: {
          ...safeRater,
          consent_at: timestampToIso(rater.consent_at),
          eligibility_at: timestampToIso(rater.eligibility_at),
          session_started_at: timestampToIso(rater.session_started_at),
          assigned_at: timestampToIso(rater.assigned_at),
          finished_at: timestampToIso(rater.finished_at),
          thanked_at: timestampToIso(rater.thanked_at),
          assignments: rater.assignments.map((a) => {
            const pair = a.pair_id ? pairsById.get(a.pair_id) : undefined;
            return {
              display_order: a.display_order,
              type: a.type,
              pair_id: a.pair_id,
              item_id: a.item_id,
              llm: pair?.llm ?? null,
              llm_type: pair?.llm_type ?? null,
              poet: pair?.poet ?? null,
              page_type: a.page_type,
              ai_position: a.ai_position,
              reserved_at: timestampToIso(a.reserved_at),
              released_at: timestampToIso(a.released_at),
              answered: a.answered,
              shown_at: timestampToIso(a.shown_at),
            };
          }),
        },
        responses: responses.map((resp) => ({
          ...resp,
          response_id: `${resp.rater_id}_${String(resp.display_order).padStart(2, "0")}`,
          shown_at: timestampToIso(resp.shown_at),
          first_answer_at: timestampToIso(resp.first_answer_at),
          submitted_at: timestampToIso(resp.submitted_at),
        })),
      },
      { status: 200 }
    );
  } catch (err) {
    return handleAdminRouteError(err);
  }
}
