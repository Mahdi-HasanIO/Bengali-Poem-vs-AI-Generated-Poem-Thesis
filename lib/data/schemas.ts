import "server-only";
import { z } from "zod";

export const LlmTypeSchema = z.enum(["Bangla-specific", "Multilingual"]);

export const PoemSchema = z.object({
  poem_id: z.string().min(1),
  poet: z.string().min(1),
  source_id: z.string().min(1),
  source_title: z.string().min(1),
  theme_label: z.string().min(1),
  real_poem: z.string().min(1),
  line_count: z.number().int().min(1),
});

export const ModelSchema = z.object({
  model_id: z.string().min(1),
  repo_id: z.string().min(1),
  llm_type: LlmTypeSchema,
  family: z.string().min(1),
  params_claimed: z.string().min(1),
  license: z.string().min(1),
});

export const PairSchema = z.object({
  pair_id: z.string().min(1),
  poem_id: z.string().min(1),
  poet: z.string().min(1),
  source_id: z.string().min(1),
  source_title: z.string().min(1),
  theme_label: z.string().min(1),
  llm: z.string().min(1),
  llm_type: LlmTypeSchema,
  family: z.string().min(1),
  params_b: z.union([z.number(), z.string()]).nullable(),
  params_claimed: z.string().min(1),
  license: z.string().min(1),
  real_poem: z.string().min(1),
  ai_poem: z.string().min(1),
  ai_lines: z.number().int().min(1),
  ai_words: z.number().int().min(0),
  bn_ratio: z.union([z.number(), z.string()]).nullable(),
  ttr: z.union([z.number(), z.string()]).nullable(),
  seed: z.union([z.number().int(), z.string()]).nullable(),
  attempts_used: z.number().int().min(0),
  gen_time_s: z.union([z.number(), z.string()]).nullable(),
  model_revision: z.string(),
  dtype_or_quant: z.string(),
  is_mock: z.boolean(),
});

export const SpecialItemSchema = z.object({
  item_id: z.string().min(1),
  kind: z.enum(["practice", "attention"]),
  poem_a: z.string().min(1),
  poem_b: z.string().min(1),
  broken_side: z.enum(["A", "B"]).nullable(),
  is_mock: z.boolean(),
  note: z.string().optional(),
});

export const ConsentSchema = z.object({
  version: z.string().min(1),
  is_draft: z.boolean(),
  title: z.string().min(1),
  researchers: z.string().min(1),
  contact_email: z.string().min(1),
  sections: z
    .array(
      z.object({
        heading: z.string().min(1),
        body: z.string().min(1),
      })
    )
    .min(1),
  ticks: z.array(z.string().min(1)).length(4),
  thank_you: z.string().min(1),
});

export const FormOptionSchema = z.object({
  code: z.string().min(1),
  label: z.string().min(1),
});

export const FormOptionsSchema = z.object({
  universities: z.array(FormOptionSchema).min(1),
  departments: z.array(FormOptionSchema).min(1),
});

export const StudyConfigFileSchema = z.object({
  study_open: z.boolean(),
  data_is_demo: z.boolean(),
  consent_version: z.string().min(1),
  pairs_page1: z.number().int().min(1),
  pairs_page2: z.number().int().min(1),
  page1_per_type: z.number().int().min(1),
  per_type_total: z.number().int().min(1),
  cap_per_pair: z.number().int().min(1),
  max_per_llm: z.number().int().min(1),
  reservation_hours: z.number().positive(),
  id_min_length: z.number().int().min(1),
  id_max_length: z.number().int().min(1),
  attention_rule: z.string().min(1),
  targets: z.object({
    minimum: z.number().int().min(1),
    target: z.number().int().min(1),
    maximum: z.number().int().min(1),
  }),
});

export type Poem = z.infer<typeof PoemSchema>;
export type Model = z.infer<typeof ModelSchema>;
export type Pair = z.infer<typeof PairSchema>;
export type SpecialItem = z.infer<typeof SpecialItemSchema>;
export type Consent = z.infer<typeof ConsentSchema>;
export type FormOption = z.infer<typeof FormOptionSchema>;
export type FormOptions = z.infer<typeof FormOptionsSchema>;
export type StudyConfigFile = z.infer<typeof StudyConfigFileSchema>;
