import { redirect } from "next/navigation";
import { loadRaterPairForPage } from "@/lib/auth/rater-guard";
import { PairForm } from "./PairForm";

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

  const data = await loadRaterPairForPage(n);

  return (
    <main className="study-shell study-shell--wide">
      <PairForm
        key={n}
        displayOrder={data.displayOrder}
        pairType={data.type}
        poemA={data.poemA}
        poemB={data.poemB}
      />
    </main>
  );
}
