import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { FormCard } from "@/components/form";
import { ADMIN_COOKIE_NAME, requireAdminSession } from "@/lib/auth/admin";
import { AdminsClient } from "./AdminsClient";

export const dynamic = "force-dynamic";

export default async function AdminAdminsPage() {
  const cookieStore = await cookies();
  let admin;
  try {
    admin = await requireAdminSession(cookieStore.get(ADMIN_COOKIE_NAME)?.value);
  } catch {
    redirect("/admin/login");
  }

  if (admin.role !== "superadmin") {
    return (
      <FormCard accentTop>
        <h1 className="admin-heading">403 Forbidden</h1>
        <p className="note-text">
          Superadmin access is required to view or manage admin accounts.
        </p>
      </FormCard>
    );
  }

  return <AdminsClient />;
}
