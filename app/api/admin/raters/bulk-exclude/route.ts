import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { handleAdminRouteError } from "@/lib/api/admin-response";
import { setRatersExcluded, writeAdminAudit } from "@/lib/db";

export const runtime = "nodejs";

const BulkExcludeSchema = z.object({
  raterIds: z.array(z.string().trim().min(1)).min(1).max(50),
  excluded: z.boolean(),
});

export async function POST(request: NextRequest) {
  try {
    const admin = await requireAdmin(request);
    const rawBody = await request.json().catch(() => null);
    const parsed = BulkExcludeSchema.parse(rawBody);

    const updated = await setRatersExcluded(parsed.raterIds, parsed.excluded);
    await writeAdminAudit(
      admin.email,
      parsed.excluded ? "exclude_raters" : "restore_raters",
      updated.map((u) => u.rater_id).join(",")
    );

    return NextResponse.json({ ok: true, updated }, { status: 200 });
  } catch (err) {
    return handleAdminRouteError(err);
  }
}
