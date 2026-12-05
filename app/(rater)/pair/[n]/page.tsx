import { redirect } from "next/navigation";
import { loadRaterPairsForPage } from "@/lib/auth/rater-guard";
import { PairSequence } from "./PairSequence";

export const dynamic = "force-dynamic";

export default async function PairPage({
  params,
}: {
  params: Promise<{ n: string }>;
}) {
  const { n: rawN } = await params;
  if (!/^\d+$/.test(rawN)) {
    redirect("/");
  }
  const n = Number(rawN);
  if (!Number.isInteger(n) || n < 0 || n > 13) {
    redirect("/");
  }

  const items = await loadRaterPairsForPage(n);

  return (
    <main className="study-shell study-shell--wide">
      <PairSequence key={n} items={items} />
    </main>
  );
}
