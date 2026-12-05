import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { handleAdminRouteError } from "@/lib/api/admin-response";
import { listRatersPage, timestampToIso } from "@/lib/db";

export const runtime = "nodejs";

const StatusSchema = z.enum(["in_progress", "complete", "partial"]);

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request);

    const cursor = request.nextUrl.searchParams.get("cursor");
    const rawStatus = request.nextUrl.searchParams.get("status");
    const status = rawStatus ? StatusSchema.parse(rawStatus) : null;

    const page = await listRatersPage({ cursor, status });

    const items = page.items.map((r) => {
      const startedMs = r.session_started_at.toMillis();
      const finishedMs = r.finished_at ? r.finished_at.toMillis() : null;
      const duration_s =
        finishedMs !== null ? Math.max(0, Math.round((finishedMs - startedMs) / 1000)) : null;

      return {
        rater_id: r.rater_id,
        status: r.status,
        started_at: timestampToIso(r.session_started_at),
        finished_at: timestampToIso(r.finished_at),
        duration_s,
        device_type: r.device_type,
        browser_family: r.browser_family,
        university: r.university,
        university_other: r.university_other,
        department: r.department,
        department_other: r.department_other,
        current_position: r.current_position,
        attention_passed: r.attention_passed,
        flags: r.flags,
      };
    });

    return NextResponse.json(
      {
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
