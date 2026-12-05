import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ADMIN_COOKIE_NAME, requireAdminSession } from "@/lib/auth/admin";
import { getFormOptions } from "@/lib/data";
import { RaterDetailClient } from "./RaterDetailClient";

export const dynamic = "force-dynamic";

export default async function AdminRaterDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const cookieStore = await cookies();
  try {
    await requireAdminSession(cookieStore.get(ADMIN_COOKIE_NAME)?.value);
  } catch {
    redirect("/admin/login");
  }

  const { id } = await params;
  const formOptions = getFormOptions();

  return (
    <RaterDetailClient
      raterId={id}
      universities={formOptions.universities}
      departments={formOptions.departments}
    />
  );
}
