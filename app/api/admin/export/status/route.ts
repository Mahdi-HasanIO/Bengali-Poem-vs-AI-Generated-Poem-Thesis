import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { handleAdminRouteError } from "@/lib/api/admin-response";
import { countInProgressRaters } from "@/lib/db";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request);
    const in_progress_count = await countInProgressRaters();
    return NextResponse.json({ in_progress_count }, { status: 200 });
  } catch (err) {
    return handleAdminRouteError(err);
  }
}
