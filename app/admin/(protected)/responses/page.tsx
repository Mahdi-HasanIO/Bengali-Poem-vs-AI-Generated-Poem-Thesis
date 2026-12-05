import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ADMIN_COOKIE_NAME, requireAdminSession } from "@/lib/auth/admin";
import { ResponsesClient } from "./ResponsesClient";

export const dynamic = "force-dynamic";

export default async function AdminResponsesPage() {
  const cookieStore = await cookies();
  try {
    await requireAdminSession(cookieStore.get(ADMIN_COOKIE_NAME)?.value);
  } catch {
    redirect("/admin/login");
  }

  return <ResponsesClient />;
}
