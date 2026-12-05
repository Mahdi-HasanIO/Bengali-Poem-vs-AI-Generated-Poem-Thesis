import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { adminError, handleAdminRouteError } from "@/lib/api/admin-response";
import { getPairsByIdMap } from "@/lib/data";
import {
  deleteRaterPermanently,
  getRaterDetail,
  timestampToIso,
  writeAdminAudit,
} from "@/lib/db";

export const runtime = "nodejs";

const DeleteRaterSchema = z.object({
  confirm_rater_id: z.string().trim().min(1),
});

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireAdmin(request);
    const { id } = await context.params;
    const detail = await getRaterDetail(id);
    if (!detail) {
      return adminError(404, "NOT_FOUND", "Rater not found.");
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

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireAdmin(request, { superadminOnly: true });
    const { id } = await context.params;

    const rawBody = await request.json().catch(() => null);
    const parsed = DeleteRaterSchema.parse(rawBody);
    if (parsed.confirm_rater_id !== id) {
      return adminError(
        400,
        "INVALID_INPUT",
        "Confirmation ID does not match rater ID."
      );
    }

    const { deletedResponses } = await deleteRaterPermanently(id);
    await writeAdminAudit(
      admin.email,
      "delete_rater",
      `${id} (responses=${deletedResponses})`
    );

    return NextResponse.json(
      { ok: true, rater_id: id, deleted_responses: deletedResponses },
      { status: 200 }
    );
  } catch (err) {
    return handleAdminRouteError(err);
  }
}
