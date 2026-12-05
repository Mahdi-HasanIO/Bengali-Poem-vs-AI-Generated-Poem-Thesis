"use client";

import { Fragment, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckboxGroup } from "@/components/form/CheckboxGroup";
import { FormCard } from "@/components/form/FormCard";
import { PrimaryButton } from "@/components/form/PrimaryButton";
import { QuestionCard } from "@/components/form/QuestionCard";

function DraftHighlightedText({
  text,
  isDraft,
}: {
  text: string;
  isDraft: boolean;
}) {
  if (!isDraft) {
    return <>{text}</>;
  }
  const parts = text.split(/(\[[^\]\n]+\])/g);
  return (
    <>
      {parts.map((part, idx) =>
        part.startsWith("[") && part.endsWith("]") ? (
          <mark key={idx} className="draft-placeholder">
            {part}
          </mark>
        ) : (
          <Fragment key={idx}>{part}</Fragment>
        )
      )}
    </>
  );
}

export function ConsentForm({
  title,
  researchers,
  sections,
  ticks,
  isDraft,
}: {
  title: string;
  researchers: string;
  sections: readonly { heading: string; body: string }[];
  ticks: readonly string[];
  isDraft: boolean;
}) {
  const router = useRouter();
  const [checked, setChecked] = useState<boolean[]>(() => ticks.map(() => false));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const allChecked = checked.length === 4 && checked.every(Boolean);

  function handleToggle(idx: number) {
    setChecked((prev) => prev.map((v, i) => (i === idx ? !v : v)));
    setError(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!allChecked || submitting) return;

    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch("/api/consent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticks: [true, true, true, true] }),
      });

      if (res.ok) {
        router.replace("/eligibility");
        router.refresh();
        return;
      }

      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (
        data?.error === "ALREADY_COMPLETE" ||
        data?.error === "SESSION_EXPIRED" ||
        data?.error === "STUDY_CLOSED"
      ) {
        router.replace("/");
        router.refresh();
        return;
      }

      setError("Your answers could not be saved. Please try again.");
    } catch {
      setError("Your answers could not be saved. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="study-form-column" noValidate>
      <FormCard accentTop>
        <h1 className="header-card__title">{title}</h1>
        <p className="header-card__meta">
          <DraftHighlightedText text={researchers} isDraft={isDraft} />
        </p>
        <p className="header-card__required">* Required</p>
      </FormCard>

      {sections.map((sec) => (
        <FormCard key={sec.heading}>
          <h2 className="section-card__heading">{sec.heading}</h2>
          <p className="section-card__body">
            <DraftHighlightedText text={sec.body} isDraft={isDraft} />
          </p>
        </FormCard>
      ))}

      <QuestionCard
        title="Please confirm all four statements to continue"
        required
        asFieldset
        error={error}
        errorId="consent-error"
      >
        <CheckboxGroup
          options={ticks.map((label, i) => ({
            id: `consent-tick-${i}`,
            label,
          }))}
          checked={checked}
          onToggle={handleToggle}
        />
      </QuestionCard>

      <div className="actions-bar">
        <PrimaryButton
          type="submit"
          disabled={!allChecked || submitting}
          loading={submitting}
          loadingLabel="Saving..."
        >
          I agree, continue
        </PrimaryButton>
      </div>
    </form>
  );
}
