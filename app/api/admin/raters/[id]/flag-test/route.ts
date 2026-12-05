import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { handleAdminRouteError } from "@/lib/api/admin-response";
import { flagRaterTest } from "@/lib/db";

export const runtime = "nodejs";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireAdmin(request);
    const { id } = await context.params;
    const flags = await flagRaterTest(id);

    return NextResponse.json(
      { ok: true, rater_id: id, flags },
      { status: 200 }
    );
  } catch (err) {
    return handleAdminRouteError(err);
  }
}
