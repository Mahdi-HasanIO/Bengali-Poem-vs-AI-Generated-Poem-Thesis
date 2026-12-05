"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FormCard } from "@/components/form/FormCard";
import { GridQuestion } from "@/components/form/GridQuestion";
import { HeaderCard } from "@/components/form/HeaderCard";
import { MessageCard } from "@/components/form/MessageCard";
import { PrimaryButton } from "@/components/form/PrimaryButton";
import { QuestionCard } from "@/components/form/QuestionCard";
import { TextAnswer } from "@/components/form/TextAnswer";
import { THANK_YOU_MESSAGE } from "@/lib/study/copy";
import { newSubmitId } from "@/lib/study/submit-id";

const PRIVACY_HINT = "Please do not write your name, phone number or email here.";

export function FinalForm({ poets }: { poets: readonly string[] }) {
  const router = useRouter();
  const [familiarity, setFamiliarity] = useState<Record<string, number>>({});
  const [decisionReason, setDecisionReason] = useState("");
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);
  const submitIdRef = useRef<string | null>(null);

  const allPoetsAnswered = poets.every((p) => typeof familiarity[p] === "number");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!allPoetsAnswered || submitting) return;

    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch("/api/finish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          submit_id: (submitIdRef.current ??= newSubmitId()),
          poet_familiarity: familiarity,
          decision_reason: decisionReason.trim(),
          comment: comment.trim(),
        }),
      });

      if (res.ok) {
        // Same text as /thanks, shown without another page render; the URL follows
        // so a reload lands on the server-checked /thanks page.
        window.history.replaceState(null, "", "/thanks");
        setFinished(true);
        return;
      }

      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (
        data?.error === "NO_SESSION" ||
        data?.error === "SESSION_EXPIRED" ||
        data?.error === "ALREADY_COMPLETE" ||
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

  if (finished) {
    return (
      <div className="study-form-column">
        <MessageCard message={THANK_YOU_MESSAGE} />
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="study-form-column" noValidate>
      <HeaderCard
        title="Final questions"
        descriptions={[
          "Please answer the required question below to complete the study.",
        ]}
        showRequiredNote
      />

      <QuestionCard
        title="How well do you know these poets?"
        required
        asFieldset
      >
        <GridQuestion
          rows={poets}
          values={familiarity}
          onChange={(poet, score) =>
            setFamiliarity((prev) => ({ ...prev, [poet]: score }))
          }
          lowLabel="Never heard of them"
          highLabel="Know their work well"
        />
      </QuestionCard>

      <QuestionCard
        title="What helped you decide which poem a human wrote? (rhythm, imagery, word choice or anything else)"
        fieldId="decision-reason-input"
        hint={PRIVACY_HINT}
        hintId="decision-reason-hint"
      >
        <TextAnswer
          id="decision-reason-input"
          multiline
          maxLength={2000}
          value={decisionReason}
          onChange={setDecisionReason}
          ariaDescribedBy="decision-reason-hint"
        />
      </QuestionCard>

      <QuestionCard
        title="Any other comments"
        fieldId="comment-input"
        hint={PRIVACY_HINT}
        hintId="comment-hint"
      >
        <TextAnswer
          id="comment-input"
          multiline
          maxLength={2000}
          value={comment}
          onChange={setComment}
          ariaDescribedBy="comment-hint"
        />
      </QuestionCard>

      {error && (
        <FormCard className="inline-error-card">
          <p className="inline-error-card__text" role="alert">
            {error}
          </p>
        </FormCard>
      )}

      <div className="actions-bar">
        <PrimaryButton
          type="submit"
          disabled={!allPoetsAnswered || submitting}
          loading={submitting}
          loadingLabel="Saving..."
        >
          Submit
        </PrimaryButton>
      </div>
    </form>
  );
}
