import type { FormOption } from "@/lib/data/schemas";

export type QuestionKey =
  | "university"
  | "department"
  | "age_band"
  | "education_level"
  | "lit_background"
  | "bangla_reading"
  | "poetry_reading"
  | "poetry_writing"
  | "ai_use"
  | "first_language"
  | "gender"
  | "participated_before"
  | "stars"
  | "confidence"
  | "familiar_with"
  | "poet_familiarity"
  | "decision_reason"
  | "comment";

export interface QuestionOptionMeta {
  code: string;
  label: string;
}

export interface QuestionDefinition {
  key: QuestionKey;
  group: "Eligibility & Background" | "Pair ratings" | "Final questions";
  title: string;
  kind: "single_choice" | "scale" | "grid" | "free_text";
  source: "rater" | "response";
  options?: readonly QuestionOptionMeta[];
  lowLabel?: string;
  highLabel?: string;
}

export const STUDY_QUESTIONS: readonly QuestionDefinition[] = [
  {
    key: "university",
    group: "Eligibility & Background",
    title: "Your university",
    kind: "single_choice",
    source: "rater",
  },
  {
    key: "department",
    group: "Eligibility & Background",
    title: "Your department",
    kind: "single_choice",
    source: "rater",
  },
  {
    key: "age_band",
    group: "Eligibility & Background",
    title: "Your age",
    kind: "single_choice",
    source: "rater",
    options: [
      { code: "18-20", label: "18-20" },
      { code: "21-23", label: "21-23" },
      { code: "24-26", label: "24-26" },
      { code: "27+", label: "27 or older" },
    ],
  },
  {
    key: "education_level",
    group: "Eligibility & Background",
    title: "Your current level of study",
    kind: "single_choice",
    source: "rater",
    options: [
      { code: "undergraduate", label: "Undergraduate" },
      { code: "postgraduate", label: "Postgraduate" },
      { code: "other", label: "Other" },
    ],
  },
  {
    key: "lit_background",
    group: "Eligibility & Background",
    title: "Do you study or teach Bangla literature, or write poetry professionally?",
    kind: "single_choice",
    source: "rater",
    options: [
      { code: "yes", label: "Yes" },
      { code: "no", label: "No" },
    ],
  },
  {
    key: "bangla_reading",
    group: "Eligibility & Background",
    title: "How often do you read anything in Bangla?",
    kind: "single_choice",
    source: "rater",
    options: [
      { code: "never", label: "Never" },
      { code: "sometimes", label: "Sometimes" },
      { code: "weekly", label: "A few times a week" },
      { code: "daily", label: "Every day" },
    ],
  },
  {
    key: "poetry_reading",
    group: "Eligibility & Background",
    title: "How often do you read poetry?",
    kind: "scale",
    source: "rater",
    lowLabel: "Never",
    highLabel: "Very often",
  },
  {
    key: "poetry_writing",
    group: "Eligibility & Background",
    title: "Do you write poems?",
    kind: "single_choice",
    source: "rater",
    options: [
      { code: "never", label: "Never" },
      { code: "sometimes", label: "Sometimes" },
      { code: "often", label: "Often" },
    ],
  },
  {
    key: "ai_use",
    group: "Eligibility & Background",
    title: "Do you use ChatGPT or similar AI chatbots?",
    kind: "single_choice",
    source: "rater",
    options: [
      { code: "never", label: "Never" },
      { code: "sometimes", label: "Sometimes" },
      { code: "often", label: "Often" },
    ],
  },
  {
    key: "first_language",
    group: "Eligibility & Background",
    title: "Your first language",
    kind: "single_choice",
    source: "rater",
    options: [
      { code: "bangla", label: "Bangla" },
      { code: "other", label: "Other" },
    ],
  },
  {
    key: "gender",
    group: "Eligibility & Background",
    title: "Gender (optional)",
    kind: "single_choice",
    source: "rater",
    options: [
      { code: "man", label: "Man" },
      { code: "woman", label: "Woman" },
      { code: "other", label: "Other" },
      { code: "no_answer", label: "Prefer not to say" },
    ],
  },
  {
    key: "participated_before",
    group: "Eligibility & Background",
    title: "Have you taken part in this study before?",
    kind: "single_choice",
    source: "rater",
    options: [
      { code: "yes", label: "Yes" },
      { code: "no", label: "No" },
      { code: "not_sure", label: "Not sure" },
    ],
  },
  {
    key: "stars",
    group: "Pair ratings",
    title: "How good are the poems? (1-5 stars)",
    kind: "scale",
    source: "response",
    lowLabel: "Very weak",
    highLabel: "Very good",
  },
  {
    key: "confidence",
    group: "Pair ratings",
    title: "How sure are you?",
    kind: "scale",
    source: "response",
    lowLabel: "Not sure at all",
    highLabel: "Completely sure",
  },
  {
    key: "familiar_with",
    group: "Pair ratings",
    title: "Did you know either poem before today?",
    kind: "single_choice",
    source: "response",
    options: [
      { code: "none", label: "No" },
      { code: "A", label: "Poem A" },
      { code: "B", label: "Poem B" },
      { code: "both", label: "Both" },
    ],
  },
  {
    key: "poet_familiarity",
    group: "Final questions",
    title: "How well do you know these poets?",
    kind: "grid",
    source: "rater",
    lowLabel: "Never heard of them",
    highLabel: "Know their work well",
  },
  {
    key: "decision_reason",
    group: "Final questions",
    title: "What helped you decide which poem a human wrote?",
    kind: "free_text",
    source: "rater",
  },
  {
    key: "comment",
    group: "Final questions",
    title: "Any other comments",
    kind: "free_text",
    source: "rater",
  },
];

export function getQuestionDefinition(key: QuestionKey): QuestionDefinition {
  const found = STUDY_QUESTIONS.find((q) => q.key === key);
  if (!found) throw new Error(`Unknown question key: ${key}`);
  return found;
}

export function resolveQuestionOptions(
  key: QuestionKey,
  universities: readonly FormOption[],
  departments: readonly FormOption[]
): readonly QuestionOptionMeta[] {
  if (key === "university") return universities;
  if (key === "department") return departments;
  return getQuestionDefinition(key).options ?? [];
}

export function formatOptionLabel(
  code: string | null | undefined,
  options: readonly QuestionOptionMeta[],
  detailText?: string | null
): string {
  if (!code) return "—";
  const match = options.find((o) => o.code === code);
  const baseLabel = match?.label ?? code;
  if (detailText && detailText.trim().length > 0) {
    return `${baseLabel}: ${detailText.trim()}`;
  }
  return baseLabel;
}
