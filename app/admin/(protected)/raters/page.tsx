import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ADMIN_COOKIE_NAME, requireAdminSession } from "@/lib/auth/admin";
import { getFormOptions } from "@/lib/data";
import { RatersClient } from "./RatersClient";

export const dynamic = "force-dynamic";

export default async function AdminRatersPage() {
  const cookieStore = await cookies();
  let admin;
  try {
    admin = await requireAdminSession(cookieStore.get(ADMIN_COOKIE_NAME)?.value);
  } catch {
    redirect("/admin/login");
  }

  const formOptions = getFormOptions();

  return (
    <RatersClient
      role={admin.role}
      universities={formOptions.universities}
      departments={formOptions.departments}
    />
  );
}
