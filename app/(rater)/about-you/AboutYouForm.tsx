"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FormCard } from "@/components/form/FormCard";
import { HeaderCard } from "@/components/form/HeaderCard";
import { LinearScale } from "@/components/form/LinearScale";
import { PrimaryButton } from "@/components/form/PrimaryButton";
import { QuestionCard } from "@/components/form/QuestionCard";
import { RadioGroup } from "@/components/form/RadioGroup";
import { TextAnswer } from "@/components/form/TextAnswer";

const PRIVACY_HINT = "Please do not write your name, phone number or email here.";

export function AboutYouForm() {
  const router = useRouter();

  const [ageBand, setAgeBand] = useState<string | null>(null);
  const [educationLevel, setEducationLevel] = useState<string | null>(null);
  const [litBackground, setLitBackground] = useState<"yes" | "no" | null>(null);
  const [litDescription, setLitDescription] = useState("");
  const [banglaReading, setBanglaReading] = useState<string | null>(null);
  const [poetryReading, setPoetryReading] = useState<number | null>(null);
  const [poetryWriting, setPoetryWriting] = useState<string | null>(null);
  const [aiUse, setAiUse] = useState<string | null>(null);
  const [firstLanguage, setFirstLanguage] = useState<string | null>(null);
  const [firstLanguageOther, setFirstLanguageOther] = useState("");
  const [gender, setGender] = useState<string | null>(null);
  const [participatedBefore, setParticipatedBefore] = useState<string | null>(null);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function clearError(key: string) {
    setErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  function validate(): boolean {
    const next: Record<string, string> = {};
    if (!ageBand) next.age_band = "Please select your age.";
    if (!educationLevel) next.education_level = "Please select your level of study.";
    if (!litBackground) {
      next.lit_background = "Please select Yes or No.";
    } else if (litBackground === "yes" && litDescription.trim().length === 0) {
      next.lit_description = "Please briefly describe your background.";
    }
    if (!banglaReading) next.bangla_reading = "Please select how often you read in Bangla.";
    if (poetryReading === null) next.poetry_reading = "Please select a number from 1 to 5.";
    if (!poetryWriting) next.poetry_writing = "Please select an option.";
    if (!aiUse) next.ai_use = "Please select an option.";
    if (!firstLanguage) {
      next.first_language = "Please select your first language.";
    } else if (firstLanguage === "other" && firstLanguageOther.trim().length === 0) {
      next.first_language_other = "Please enter your first language.";
    }
    if (!participatedBefore) {
      next.participated_before = "Please select an option.";
    }

    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setFormError(null);
    if (!validate()) return;

    setSubmitting(true);
    try {
      const body = JSON.stringify({
        age_band: ageBand,
        education_level: educationLevel,
        lit_background: litBackground === "yes",
        lit_description: litBackground === "yes" ? litDescription.trim() : "",
        bangla_reading: banglaReading,
        poetry_reading: poetryReading,
        poetry_writing: poetryWriting,
        ai_use: aiUse,
        first_language: firstLanguage,
        first_language_other: firstLanguage === "other" ? firstLanguageOther.trim() : "",
        gender: gender ?? null,
        participated_before: participatedBefore,
      });
      const postBackground = (payload: string) =>
        fetch("/api/background", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: payload,
        });
      // POST /api/background is idempotent; when the server reports BUSY (many people
      // starting at the same moment) the request is repeated a few times with a pause.
      let res = await postBackground(body);
      for (let retry = 0; retry < 4 && res.status === 503; retry++) {
        await new Promise((resolve) => setTimeout(resolve, 1000 + Math.random() * 2000));
        res = await postBackground(body);
      }

      if (res.ok) {
        router.replace("/pair/0");
        router.refresh();
        return;
      }

      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (data?.error === "ELIGIBILITY_REQUIRED") {
        router.replace("/eligibility");
        router.refresh();
        return;
      }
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

      if (data?.error === "BUSY") {
        setFormError("Many people are starting at the same moment. Please press Next again in a few seconds.");
        return;
      }
      setFormError("Your answers could not be saved. Please try again.");
    } catch {
      setFormError("Your answers could not be saved. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="study-form-column" noValidate>
      <HeaderCard
        title="About you"
        descriptions={[
          "These short questions describe the group of readers taking part in this study.",
        ]}
        showRequiredNote
      />

      <QuestionCard
        title="Your age"
        required
        asFieldset
        error={errors.age_band}
        errorId="age-band-error"
      >
        <RadioGroup
          name="age_band"
          value={ageBand}
          onChange={(v) => {
            setAgeBand(v);
            clearError("age_band");
          }}
          options={[
            { value: "18-20", label: "18-20" },
            { value: "21-23", label: "21-23" },
            { value: "24-26", label: "24-26" },
            { value: "27+", label: "27 or older" },
          ]}
        />
      </QuestionCard>

      <QuestionCard
        title="Your current level of study"
        required
        asFieldset
        error={errors.education_level}
        errorId="education-level-error"
      >
        <RadioGroup
          name="education_level"
          value={educationLevel}
          onChange={(v) => {
            setEducationLevel(v);
            clearError("education_level");
          }}
          options={[
            { value: "undergraduate", label: "Undergraduate" },
            { value: "postgraduate", label: "Postgraduate" },
            { value: "other", label: "Other" },
          ]}
        />
      </QuestionCard>

      <QuestionCard
        title="Do you study or teach Bangla literature, or write poetry professionally?"
        required
        asFieldset
        error={errors.lit_background ?? errors.lit_description}
        errorId="lit-background-error"
      >
        <RadioGroup
          name="lit_background"
          value={litBackground}
          onChange={(v) => {
            setLitBackground(v as "yes" | "no");
            clearError("lit_background");
            clearError("lit_description");
          }}
          options={[
            { value: "yes", label: "Yes" },
            { value: "no", label: "No" },
          ]}
        />

        {litBackground === "yes" && (
          <div className="conditional-field">
            <label htmlFor="lit-description-input" className="question-title">
              Please describe briefly
              <span className="required-mark" aria-hidden="true">
                *
              </span>
            </label>
            <TextAnswer
              id="lit-description-input"
              value={litDescription}
              onChange={(val) => {
                setLitDescription(val);
                clearError("lit_description");
              }}
              maxLength={300}
              ariaDescribedBy="lit-description-hint"
              ariaInvalid={Boolean(errors.lit_description)}
            />
            <p id="lit-description-hint" className="field-hint">
              {PRIVACY_HINT}
            </p>
          </div>
        )}
      </QuestionCard>

      <QuestionCard
        title="How often do you read anything in Bangla?"
        required
        asFieldset
        error={errors.bangla_reading}
        errorId="bangla-reading-error"
      >
        <RadioGroup
          name="bangla_reading"
          value={banglaReading}
          onChange={(v) => {
            setBanglaReading(v);
            clearError("bangla_reading");
          }}
          options={[
            { value: "never", label: "Never" },
            { value: "sometimes", label: "Sometimes" },
            { value: "weekly", label: "A few times a week" },
            { value: "daily", label: "Every day" },
          ]}
        />
      </QuestionCard>

      <QuestionCard
        title="How often do you read poetry?"
        required
        asFieldset
        error={errors.poetry_reading}
        errorId="poetry-reading-error"
      >
        <LinearScale
          name="poetry_reading"
          value={poetryReading}
          onChange={(v) => {
            setPoetryReading(v);
            clearError("poetry_reading");
          }}
          lowLabel="Never"
          highLabel="Very often"
        />
      </QuestionCard>

      <QuestionCard
        title="Do you write poems?"
        required
        asFieldset
        error={errors.poetry_writing}
        errorId="poetry-writing-error"
      >
        <RadioGroup
          name="poetry_writing"
          value={poetryWriting}
          onChange={(v) => {
            setPoetryWriting(v);
            clearError("poetry_writing");
          }}
          options={[
            { value: "never", label: "Never" },
            { value: "sometimes", label: "Sometimes" },
            { value: "often", label: "Often" },
          ]}
        />
      </QuestionCard>

      <QuestionCard
        title="Do you use ChatGPT or similar AI chatbots?"
        required
        asFieldset
        error={errors.ai_use}
        errorId="ai-use-error"
      >
        <RadioGroup
          name="ai_use"
          value={aiUse}
          onChange={(v) => {
            setAiUse(v);
            clearError("ai_use");
          }}
          options={[
            { value: "never", label: "Never" },
            { value: "sometimes", label: "Sometimes" },
            { value: "often", label: "Often" },
          ]}
        />
      </QuestionCard>

      <QuestionCard
        title="Your first language"
        required
        asFieldset
        error={errors.first_language ?? errors.first_language_other}
        errorId="first-language-error"
      >
        <RadioGroup
          name="first_language"
          value={firstLanguage}
          onChange={(v) => {
            setFirstLanguage(v);
            clearError("first_language");
            clearError("first_language_other");
          }}
          options={[
            { value: "bangla", label: "Bangla" },
            { value: "other", label: "Other" },
          ]}
        />

        {firstLanguage === "other" && (
          <div className="conditional-field">
            <label htmlFor="first-language-other-input" className="question-title">
              Name of your first language
              <span className="required-mark" aria-hidden="true">
                *
              </span>
            </label>
            <TextAnswer
              id="first-language-other-input"
              value={firstLanguageOther}
              onChange={(val) => {
                setFirstLanguageOther(val);
                clearError("first_language_other");
              }}
              maxLength={100}
              ariaDescribedBy="first-language-other-hint"
              ariaInvalid={Boolean(errors.first_language_other)}
            />
            <p id="first-language-other-hint" className="field-hint">
              {PRIVACY_HINT}
            </p>
          </div>
        )}
      </QuestionCard>

      <QuestionCard title="Gender (optional)" asFieldset>
        <RadioGroup
          name="gender"
          value={gender}
          onChange={(v) => setGender(v)}
          options={[
            { value: "man", label: "Man" },
            { value: "woman", label: "Woman" },
            { value: "other", label: "Other" },
            { value: "no_answer", label: "Prefer not to say" },
          ]}
        />
      </QuestionCard>

      <QuestionCard
        title="Have you taken part in this study before?"
        required
        asFieldset
        error={errors.participated_before}
        errorId="participated-before-error"
      >
        <RadioGroup
          name="participated_before"
          value={participatedBefore}
          onChange={(v) => {
            setParticipatedBefore(v);
            clearError("participated_before");
          }}
          options={[
            { value: "yes", label: "Yes" },
            { value: "no", label: "No" },
            { value: "not_sure", label: "Not sure" },
          ]}
        />
      </QuestionCard>

      {formError && (
        <FormCard className="inline-error-card">
          <p className="inline-error-card__text" role="alert">
            {formError}
          </p>
        </FormCard>
      )}

      <div className="actions-bar">
        <PrimaryButton
          type="submit"
          disabled={submitting}
          loading={submitting}
          loadingLabel="Saving..."
        >
          Next
        </PrimaryButton>
      </div>
    </form>
  );
}
