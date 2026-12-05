import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ADMIN_COOKIE_NAME, requireAdminSession } from "@/lib/auth/admin";
import { getFormOptions, getPoetNames } from "@/lib/data";
import { OverviewClient } from "./OverviewClient";

export const dynamic = "force-dynamic";

export default async function AdminOverviewPage() {
  const cookieStore = await cookies();
  try {
    await requireAdminSession(sessionCookieOrUndefined(cookieStore));
  } catch {
    redirect("/admin/login");
  }

  const formOptions = getFormOptions();
  const poets = getPoetNames();

  return (
    <OverviewClient
      universities={formOptions.universities}
      departments={formOptions.departments}
      poets={poets}
    />
  );
}

function sessionCookieOrUndefined(
  cookieStore: Awaited<ReturnType<typeof cookies>>
): string | undefined {
  return cookieStore.get(ADMIN_COOKIE_NAME)?.value;
}
