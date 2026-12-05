import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { handleAdminRouteError } from "@/lib/api/admin-response";
import { listAuditPage, timestampToIso } from "@/lib/db";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request);
    const cursor = request.nextUrl.searchParams.get("cursor");
    const page = await listAuditPage({ cursor });

    return NextResponse.json(
      {
        items: page.items.map((item) => ({
          audit_id: item.audit_id,
          at: timestampToIso(item.at),
          email: item.email,
          action: item.action,
          detail: item.detail,
        })),
        next_cursor: page.next_cursor,
        has_more: page.has_more,
      },
      { status: 200 }
    );
  } catch (err) {
    return handleAdminRouteError(err);
  }
}
