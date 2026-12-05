"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PairForm } from "./PairForm";

export interface PairSequenceItem {
  displayOrder: number;
  poemA: string;
  poemB: string;
}

/**
 * Shows the rater's remaining pairs one at a time. The server sent all of them
 * with the first render, so after an answer is SAVED (POST /api/response
 * returned 200) the next pair appears at once, without a page render. The URL
 * follows (/pair/n) so a reload or the back button still goes through the
 * server's step check.
 */
export function PairSequence({ items }: { items: readonly PairSequenceItem[] }) {
  const router = useRouter();
  const [index, setIndex] = useState(0);
  const current = items[index];

  if (!current) {
    return null;
  }

  function handleSaved(nextPosition: number, done: boolean) {
    if (done) {
      router.replace("/final");
      return;
    }
    const nextIndex = items.findIndex((it) => it.displayOrder === nextPosition);
    if (nextIndex === -1) {
      router.replace(`/pair/${nextPosition}`);
      return;
    }
    window.history.replaceState(null, "", `/pair/${nextPosition}`);
    setIndex(nextIndex);
  }

  return (
    <PairForm
      key={current.displayOrder}
      displayOrder={current.displayOrder}
      poemA={current.poemA}
      poemB={current.poemB}
      onSaved={handleSaved}
    />
  );
}
