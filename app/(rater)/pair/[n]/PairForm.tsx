"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FormCard } from "@/components/form/FormCard";
import { LinearScale } from "@/components/form/LinearScale";
import { PoemCard } from "@/components/form/PoemCard";
import { PrimaryButton } from "@/components/form/PrimaryButton";
import { ProgressBar } from "@/components/form/ProgressBar";
import { QuestionCard } from "@/components/form/QuestionCard";
import { RadioGroup } from "@/components/form/RadioGroup";
import { StarRating } from "@/components/form/StarRating";
import { newSubmitId } from "@/lib/study/submit-id";

export function PairForm({
  displayOrder,
  poemA,
  poemB,
  onSaved,
}: {
  displayOrder: number;
  poemA: string;
  poemB: string;
  /** Called only after the server confirmed the answer is stored. */
  onSaved: (nextPosition: number, done: boolean) => void;
}) {
  const router = useRouter();

  const [starsA, setStarsA] = useState<number | null>(null);
  const [starsB, setStarsB] = useState<number | null>(null);
  const [preferred, setPreferred] = useState<"A" | "B" | null>(null);
  const [humanGuess, setHumanGuess] = useState<"A" | "B" | null>(null);
  const [confidence, setConfidence] = useState<number | null>(null);
  const [familiarWith, setFamiliarWith] = useState<"none" | "A" | "B" | "both" | null>(
    null
  );

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const mountTimeRef = useRef<number>(0);
  const firstAnswerMsRef = useRef<number | null>(null);
  const activeMsRef = useRef<number>(0);
  const hiddenMsRef = useRef<number>(0);
  const tabHiddenCountRef = useRef<number>(0);
  const lastTickRef = useRef<number>(0);
  const isHiddenRef = useRef<boolean>(false);
  const answerChangesRef = useRef<number>(0);
  const shownEpochRef = useRef<number>(0);
  // One key per pair view: a retry of the same answer is recognised and not saved twice.
  const submitIdRef = useRef<string | null>(null);

  useEffect(() => {
    // When this pair first appeared (survives a reload of the same pair in this tab).
    // The server derives shown_at from it, so showing a pair costs no database write.
    const shownKey = `bp_shown_${displayOrder}`;
    let shownEpoch = 0;
    try {
      shownEpoch = Number(window.sessionStorage.getItem(shownKey)) || 0;
    } catch {
      shownEpoch = 0;
    }
    if (!shownEpoch || shownEpoch > Date.now()) {
      shownEpoch = Date.now();
      try {
        window.sessionStorage.setItem(shownKey, String(shownEpoch));
      } catch {
        // storage unavailable (private mode): fall back to this mount
      }
    }
    shownEpochRef.current = shownEpoch;

    window.scrollTo({ top: 0, left: 0, behavior: "auto" });

    const now = performance.now();
    mountTimeRef.current = now;
    lastTickRef.current = now;
    firstAnswerMsRef.current = null;
    activeMsRef.current = 0;
    hiddenMsRef.current = 0;
    tabHiddenCountRef.current = 0;
    isHiddenRef.current = document.visibilityState === "hidden";
    answerChangesRef.current = 0;

    function handleVisibilityChange() {
      const tickNow = performance.now();
      const delta = Math.max(0, tickNow - lastTickRef.current);
      if (isHiddenRef.current) {
        hiddenMsRef.current += delta;
      } else {
        activeMsRef.current += delta;
      }
      lastTickRef.current = tickNow;
      const hiddenNow = document.visibilityState === "hidden";
      if (hiddenNow && !isHiddenRef.current) {
        tabHiddenCountRef.current += 1;
      }
      isHiddenRef.current = hiddenNow;
    }

    function handlePageShow(e: PageTransitionEvent) {
      if (e.persisted) {
        window.location.reload();
      }
    }

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pageshow", handlePageShow);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pageshow", handlePageShow);
    };
  }, [displayOrder]);

  function trackInteraction<T>(prev: T | null, next: T, setter: (v: T) => void) {
    if (firstAnswerMsRef.current === null) {
      firstAnswerMsRef.current = Math.max(0, performance.now() - mountTimeRef.current);
    }
    if (prev !== null && prev !== next) {
      answerChangesRef.current += 1;
    }
    setter(next);
    if (submitError) setSubmitError(null);
  }

  const allAnswered =
    starsA !== null &&
    starsB !== null &&
    preferred !== null &&
    humanGuess !== null &&
    confidence !== null &&
    familiarWith !== null;

  async function submitResponse() {
    if (!allAnswered || submitting) return;
    setSubmitting(true);
    setSubmitError(null);

    const now = performance.now();
    const delta = Math.max(0, now - lastTickRef.current);
    if (isHiddenRef.current) {
      hiddenMsRef.current += delta;
    } else {
      activeMsRef.current += delta;
    }
    lastTickRef.current = now;

    let navigating = false;
    try {
      const res = await fetch("/api/response", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          submit_id: (submitIdRef.current ??= newSubmitId()),
          display_order: displayOrder,
          answers: {
            stars_A: starsA,
            stars_B: starsB,
            preferred,
            human_guess: humanGuess,
            confidence,
            familiar_with: familiarWith,
          },
          timing: {
            ms_since_shown: Math.max(0, Date.now() - shownEpochRef.current),
            ms_to_first_answer: Math.round(firstAnswerMsRef.current ?? 0),
            active_ms: Math.round(activeMsRef.current),
            hidden_ms: Math.round(hiddenMsRef.current),
            tab_hidden_count: tabHiddenCountRef.current,
            answer_changes: answerChangesRef.current,
          },
        }),
      });

      if (res.ok) {
        const data = (await res.json()) as {
          next_position: number;
          done: boolean;
        };
        navigating = true;
        try {
          window.sessionStorage.removeItem(`bp_shown_${displayOrder}`);
        } catch {
          // ignore
        }
        onSaved(data.next_position, data.done);
        return;
      }

      const errData = (await res.json().catch(() => null)) as { error?: string } | null;
      if (errData?.error === "WRONG_POSITION" || errData?.error === "ALREADY_ANSWERED") {
        navigating = true;
        window.location.reload();
        return;
      }
      if (
        errData?.error === "NO_SESSION" ||
        errData?.error === "SESSION_EXPIRED" ||
        errData?.error === "ALREADY_COMPLETE" ||
        errData?.error === "STUDY_CLOSED"
      ) {
        navigating = true;
        router.replace("/");
        return;
      }

      setSubmitError("Your answers could not be saved. Please try again.");
    } catch {
      setSubmitError("Your answers could not be saved. Please try again.");
    } finally {
      if (!navigating) {
        setSubmitting(false);
      }
    }
  }

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    void submitResponse();
  }

  const isPractice = displayOrder === 0;
  const progressLabel = isPractice ? "Practice" : `Pair ${displayOrder} of 13`;

  return (
    <form
      onSubmit={handleFormSubmit}
      className="pair-content-area"
      style={{ display: "flex", flexDirection: "column", gap: "12px" }}
      noValidate
    >
      <div className="study-form-column">
        <FormCard accentTop className="pair-status-card">
          <div>
            <h1 className="pair-status-card__title">
              {isPractice ? "Practice" : `Pair ${displayOrder} of 13`}
            </h1>
            {isPractice && (
              <p className="pair-status-card__note">
                Practice: this pair is not recorded.
              </p>
            )}
          </div>
          <p className="field-hint" style={{ margin: 0 }}>
            <span className="required-mark" aria-hidden="true">
              *
            </span>{" "}
            All questions required
          </p>
        </FormCard>
      </div>

      <div className="poems-grid">
        <PoemCard title="Poem A" text={poemA} />
        <PoemCard title="Poem B" text={poemB} />
      </div>

      <div className="study-form-column">
        <QuestionCard title="1. How good is Poem A?" required asFieldset>
          <StarRating
            value={starsA}
            onChange={(v) => trackInteraction(starsA, v, setStarsA)}
          />
        </QuestionCard>

        <QuestionCard title="2. How good is Poem B?" required asFieldset>
          <StarRating
            value={starsB}
            onChange={(v) => trackInteraction(starsB, v, setStarsB)}
          />
        </QuestionCard>

        <QuestionCard
          title="3. Overall, which poem did you like more?"
          required
          asFieldset
        >
          <RadioGroup
            name={`preferred-${displayOrder}`}
            value={preferred}
            onChange={(v) => trackInteraction(preferred, v as "A" | "B", setPreferred)}
            options={[
              { value: "A", label: "Poem A" },
              { value: "B", label: "Poem B" },
            ]}
          />
        </QuestionCard>

        <QuestionCard
          title="4. Which poem do you think was written by a human?"
          required
          asFieldset
        >
          <RadioGroup
            name={`human-guess-${displayOrder}`}
            value={humanGuess}
            onChange={(v) => trackInteraction(humanGuess, v as "A" | "B", setHumanGuess)}
            options={[
              { value: "A", label: "Poem A" },
              { value: "B", label: "Poem B" },
            ]}
          />
        </QuestionCard>

        <QuestionCard title="5. How sure are you?" required asFieldset>
          <LinearScale
            name={`confidence-${displayOrder}`}
            value={confidence}
            onChange={(v) => trackInteraction(confidence, v, setConfidence)}
            lowLabel="Not sure at all"
            highLabel="Completely sure"
          />
        </QuestionCard>

        <QuestionCard
          title="6. Did you know either poem before today?"
          required
          asFieldset
        >
          <RadioGroup
            name={`familiar-with-${displayOrder}`}
            value={familiarWith}
            onChange={(v) =>
              trackInteraction(
                familiarWith,
                v as "none" | "A" | "B" | "both",
                setFamiliarWith
              )
            }
            options={[
              { value: "none", label: "No" },
              { value: "A", label: "Poem A" },
              { value: "B", label: "Poem B" },
              { value: "both", label: "Both" },
            ]}
          />
        </QuestionCard>

        {submitError && (
          <FormCard className="inline-error-card">
            <p className="inline-error-card__text" role="alert">
              {submitError}
            </p>
            <button
              type="button"
              className="secondary-button"
              onClick={() => void submitResponse()}
              disabled={submitting}
            >
              Try again
            </button>
          </FormCard>
        )}

        <div className="actions-bar">
          <PrimaryButton
            type="submit"
            disabled={!allAnswered || submitting}
            loading={submitting}
            loadingLabel="Saving..."
          >
            Submit
          </PrimaryButton>
          <ProgressBar
            current={isPractice ? 0 : displayOrder}
            total={13}
            label={progressLabel}
          />
        </div>
      </div>
    </form>
  );
}
