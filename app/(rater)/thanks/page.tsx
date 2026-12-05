import { MessageCard } from "@/components/form";
import { requireRaterStep } from "@/lib/auth/rater-guard";

export const dynamic = "force-dynamic";

export default async function ThanksPage() {
  await requireRaterStep("thanks");

  return (
    <main className="study-shell">
      <MessageCard message="Thank you for taking part. Your answers have been saved. You can close this page now." />
    </main>
  );
}
