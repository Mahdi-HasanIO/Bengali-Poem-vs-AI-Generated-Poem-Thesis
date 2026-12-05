import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ADMIN_COOKIE_NAME, requireAdminSession } from "@/lib/auth/admin";
import { getStudyConfigFresh } from "@/lib/db";
import { AdminShell } from "@/components/admin/AdminShell";

export const dynamic = "force-dynamic";

export default async function ProtectedAdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  const cookieStore = await cookies();
  const sessionCookie = cookieStore.get(ADMIN_COOKIE_NAME)?.value;

  let admin;
  try {
    admin = await requireAdminSession(sessionCookie);
  } catch {
    redirect("/admin/login");
  }

  const config = await getStudyConfigFresh();

  return (
    <AdminShell
      email={admin.email}
      role={admin.role}
      studyOpen={config.study_open}
      dataIsDemo={config.data_is_demo}
    >
      {children}
    </AdminShell>
  );
}
