import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { handleAdminRouteError } from "@/lib/api/admin-response";
import {
  getStudyConfigFresh,
  releaseAllExpiredRaters,
  writeAdminAudit,
} from "@/lib/db";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const admin = await requireAdmin(request);
    const config = await getStudyConfigFresh();
    const nowMs = Date.now();
    const released = await releaseAllExpiredRaters(nowMs, config.reservation_hours);

    await writeAdminAudit(admin.email, "run_expiry", `released=${released}`, nowMs);

    return NextResponse.json({ ok: true, released }, { status: 200 });
  } catch (err) {
    return handleAdminRouteError(err);
  }
}
