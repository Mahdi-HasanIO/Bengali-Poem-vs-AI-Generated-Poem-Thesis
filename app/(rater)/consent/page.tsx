import { requireRaterStep } from "@/lib/auth/rater-guard";
import { getConsent } from "@/lib/data";
import { ConsentForm } from "./ConsentForm";

export const dynamic = "force-dynamic";

export default async function ConsentPage() {
  await requireRaterStep("consent");
  const consent = getConsent();

  return (
    <main className="study-shell">
      <ConsentForm
        title={consent.title}
        researchers={consent.researchers}
        sections={consent.sections}
        ticks={consent.ticks}
        isDraft={consent.is_draft}
      />
    </main>
  );
}
