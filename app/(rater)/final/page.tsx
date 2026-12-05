import { requireRaterStep } from "@/lib/auth/rater-guard";
import { getPoetNames } from "@/lib/data";
import { FinalForm } from "./FinalForm";

export const dynamic = "force-dynamic";

const SPEC_POET_ORDER = [
  "Jibanananda Das",
  "Michael Madhusudan Dutta",
  "Sukanta Bhattacharya",
  "Satyendranath Dutta",
  "Jatindranath Sengupta",
];

export default async function FinalPage() {
  await requireRaterStep("final");
  const allPoets = getPoetNames();
  const orderedPoets = [
    ...SPEC_POET_ORDER.filter((p) => allPoets.includes(p)),
    ...allPoets.filter((p) => !SPEC_POET_ORDER.includes(p)),
  ];

  return (
    <main className="study-shell">
      <FinalForm poets={orderedPoets} />
    </main>
  );
}
