import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  addAllowlistedAdmin,
  getSuperadminEmail,
  removeAllowlistedAdmin,
  requireAdmin,
} from "@/lib/auth/admin";
import { adminError, handleAdminRouteError } from "@/lib/api/admin-response";
import { listAdmins, timestampToIso } from "@/lib/db";

export const runtime = "nodejs";

const EmailBodySchema = z.object({
  email: z.string(),
});

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request, { superadminOnly: true });
    const admins = await listAdmins();

    return NextResponse.json(
      {
        superadmin_email: getSuperadminEmail(),
        admins: admins.map((a) => ({
          email: a.email,
          role: a.role,
          added_by: a.added_by,
          added_at: timestampToIso(a.added_at),
          uid: a.uid,
          last_login_at: timestampToIso(a.last_login_at),
        })),
      },
      { status: 200 }
    );
  } catch (err) {
    return handleAdminRouteError(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    const admin = await requireAdmin(request, { superadminOnly: true });

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return adminError(400, "INVALID_INPUT", "Invalid JSON body.");
    }

    const parsed = EmailBodySchema.parse(rawBody);
    const created = await addAllowlistedAdmin({
      rawEmail: parsed.email,
      addedBy: admin.email,
    });

    return NextResponse.json(
      {
        admin: {
          email: created.email,
          role: created.role,
          added_by: created.added_by,
          added_at: timestampToIso(created.added_at),
          uid: created.uid,
          last_login_at: timestampToIso(created.last_login_at),
        },
      },
      { status: 201 }
    );
  } catch (err) {
    return handleAdminRouteError(err);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const admin = await requireAdmin(request, { superadminOnly: true });

    let rawEmail = request.nextUrl.searchParams.get("email");
    if (!rawEmail) {
      let rawBody: unknown;
      try {
        rawBody = await request.json();
      } catch {
        return adminError(400, "INVALID_INPUT", "Email is required.");
      }
      rawEmail = EmailBodySchema.parse(rawBody).email;
    }

    const res = await removeAllowlistedAdmin({
      rawEmail,
      removedBy: admin.email,
    });

    return NextResponse.json({ ok: true, email: res.email }, { status: 200 });
  } catch (err) {
    return handleAdminRouteError(err);
  }
}
