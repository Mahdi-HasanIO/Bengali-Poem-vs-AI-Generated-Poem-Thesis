import { requireRaterStep } from "@/lib/auth/rater-guard";
import { getConsent, getFormOptions } from "@/lib/data";
import { EligibilityForm } from "./EligibilityForm";

export const dynamic = "force-dynamic";

export default async function EligibilityPage() {
  const ctx = await requireRaterStep("eligibility");
  const options = getFormOptions();
  const consent = getConsent();

  return (
    <main className="study-shell">
      <EligibilityForm
        universities={options.universities}
        departments={options.departments}
        contactEmail={consent.contact_email}
        idMinLength={ctx?.config.id_min_length ?? 5}
        idMaxLength={ctx?.config.id_max_length ?? 20}
      />
    </main>
  );
}
