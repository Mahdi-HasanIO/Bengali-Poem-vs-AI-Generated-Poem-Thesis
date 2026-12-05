import { requireRaterStep } from "@/lib/auth/rater-guard";
import { AboutYouForm } from "./AboutYouForm";

export const dynamic = "force-dynamic";

export default async function AboutYouPage() {
  await requireRaterStep("about-you");

  return (
    <main className="study-shell">
      <AboutYouForm />
    </main>
  );
}
