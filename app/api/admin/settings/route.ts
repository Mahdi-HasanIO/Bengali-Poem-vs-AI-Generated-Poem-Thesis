import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { adminError, handleAdminRouteError } from "@/lib/api/admin-response";
import {
  getStudyConfigFresh,
  setStudyOpen,
  timestampToIso,
  writeAdminAudit,
} from "@/lib/db";

export const runtime = "nodejs";

const PatchSettingsSchema = z
  .object({
    study_open: z.boolean(),
  })
  .strict();

function serializeConfig(config: Awaited<ReturnType<typeof getStudyConfigFresh>>) {
  return {
    ...config,
    updated_at: timestampToIso(config.updated_at),
  };
}

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request);
    const config = await getStudyConfigFresh();
    return NextResponse.json({ config: serializeConfig(config) }, { status: 200 });
  } catch (err) {
    return handleAdminRouteError(err);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const admin = await requireAdmin(request);

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return adminError(400, "INVALID_INPUT", "Invalid JSON body.");
    }

    const parsed = PatchSettingsSchema.parse(rawBody);
    const nowMs = Date.now();
    const updated = await setStudyOpen(parsed.study_open, nowMs);
    await writeAdminAudit(
      admin.email,
      "set_study_open",
      `study_open=${parsed.study_open}`,
      nowMs
    );

    return NextResponse.json({ config: serializeConfig(updated) }, { status: 200 });
  } catch (err) {
    return handleAdminRouteError(err);
  }
}
