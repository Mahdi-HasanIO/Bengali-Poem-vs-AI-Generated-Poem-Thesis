import { MessageCard } from "@/components/form/MessageCard";
import { requireRaterStep } from "@/lib/auth/rater-guard";
import { THANK_YOU_MESSAGE } from "@/lib/study/copy";

export const dynamic = "force-dynamic";

export default async function ThanksPage() {
  await requireRaterStep("thanks");

  return (
    <main className="study-shell">
      <MessageCard message={THANK_YOU_MESSAGE} />
    </main>
  );
}
