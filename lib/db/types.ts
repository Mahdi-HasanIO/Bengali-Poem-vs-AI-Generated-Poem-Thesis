import "server-only";
import type { Timestamp } from "firebase-admin/firestore";
import type { LlmType, Side } from "@/lib/study/assign";
import type { FamiliarWithDist, RaterAggData, Scale5Dist } from "@/lib/study/release";
import type { SummaryAnswersDist } from "@/lib/study/summary";

export type DeviceType = "mobile" | "tablet" | "desktop";
export type BrowserFamily = "Chrome" | "Safari" | "Firefox" | "Edge" | "Samsung" | "Other";
export type RaterStatus = "in_progress" | "complete" | "partial";

export interface StudyConfigDoc {
  study_open: boolean;
  data_is_demo: boolean;
  consent_version: string;
  data_version: string;
  pairs_page1: number;
  pairs_page2: number;
  page1_per_type: number;
  per_type_total: number;
  cap_per_pair: number;
  max_per_llm: number;
  reservation_hours: number;
  id_min_length: number;
  id_max_length: number;
  attention_rule: string;
  targets: {
    minimum: number;
    target: number;
    maximum: number;
  };
  updated_at: Timestamp;
}

export interface CoverageDoc {
  pairs: Record<string, { page1: number; total: number }>;
  updated_at: Timestamp;
}

export interface SummaryDoc {
  in_progress: number;
  complete: number;
  partial: number;
  attention_failed: number;
  flagged_participated_before: number;
  blocked_duplicate_id: number;
  responses_complete: number;
  responses_partial: number;
  by_llm_type: Record<
    LlmType,
    {
      n: number;
      stars_ai_sum: number;
      stars_real_sum: number;
      correct: number;
    }
  >;
  by_llm: Record<string, number>;
  by_poet: Record<string, number>;
  answers?: SummaryAnswersDist;
  poetry_reading?: Scale5Dist;
  poet_familiarity?: Record<string, Scale5Dist>;
  stars_ai_dist?: Scale5Dist;
  stars_real_dist?: Scale5Dist;
  confidence_dist?: Scale5Dist;
  preferred_ai?: number;
  familiar_with?: FamiliarWithDist;
  free_text_counts?: {
    decision_reason: number;
    comment: number;
  };
  recent_decision_reasons?: string[];
  recent_comments?: string[];
  updated_at: Timestamp;
}

export interface RaterAssignmentDoc {
  display_order: number;
  type: "practice" | "study" | "attention";
  pair_id: string | null;
  item_id: string | null;
  page_type: 1 | 2 | null;
  ai_position: Side | null;
  reserved_at: Timestamp | null;
  released_at: Timestamp | null;
  answered: boolean;
  shown_at: Timestamp | null;
}

export interface RaterBackgroundInput {
  age_band: "18-20" | "21-23" | "24-26" | "27+";
  education_level: "undergraduate" | "postgraduate" | "other";
  lit_background: boolean;
  lit_description: string;
  bangla_reading: "never" | "sometimes" | "weekly" | "daily";
  poetry_reading: number;
  poetry_writing: "never" | "sometimes" | "often";
  ai_use: "never" | "sometimes" | "often";
  first_language: "bangla" | "other";
  first_language_other: string;
  gender: "man" | "woman" | "other" | "no_answer" | null;
  participated_before: "yes" | "no" | "not_sure";
}

export interface RaterDoc {
  rater_id: string;
  session_token_hash: string;
  consent_version: string;
  data_version: string;
  consent_at: Timestamp;
  device_type: DeviceType;
  browser_family: BrowserFamily;

  university: string | null;
  university_other: string | null;
  department: string | null;
  department_other: string | null;
  id_hash: string | null;
  eligibility_at: Timestamp | null;

  age_band: RaterBackgroundInput["age_band"] | null;
  education_level: RaterBackgroundInput["education_level"] | null;
  lit_background: boolean | null;
  lit_description: string | null;
  bangla_reading: RaterBackgroundInput["bangla_reading"] | null;
  poetry_reading: number | null;
  poetry_writing: RaterBackgroundInput["poetry_writing"] | null;
  ai_use: RaterBackgroundInput["ai_use"] | null;
  first_language: RaterBackgroundInput["first_language"] | null;
  first_language_other: string | null;
  gender: RaterBackgroundInput["gender"] | null;
  participated_before: RaterBackgroundInput["participated_before"] | null;

  status: RaterStatus;
  session_started_at: Timestamp;
  assigned_at: Timestamp | null;
  current_position: number;
  finished_at: Timestamp | null;
  flags: string[];
  assignments: RaterAssignmentDoc[];
  agg: RaterAggData;

  poet_familiarity: Record<string, number> | null;
  decision_reason: string | null;
  comment: string | null;
  attention_passed: boolean | null;
  thanked_at: Timestamp | null;
  /** Server time of the last saved pair answer; lower bound for the next pair's shown_at. Internal, not exported. */
  last_submitted_at?: Timestamp | null;
  /** Idempotency key of the last saved pair answer and its display order (a retry returns the same result). Internal. */
  last_submit_id?: string | null;
  last_submit_order?: number | null;
  /** Idempotency key of the saved finish request. Internal. */
  finish_submit_id?: string | null;
}

export interface ResponseDoc {
  rater_id: string;
  pair_id: string;
  poem_id: string;
  llm: string | null;
  llm_type: LlmType | null;
  poet: string | null;

  page_type: 1 | 2 | null;
  display_order: number;
  ai_position: Side | null;
  is_attention_check: boolean;

  stars_A: number;
  stars_B: number;
  preferred: Side;
  human_guess: Side;
  confidence: number;
  familiar_with: "none" | "A" | "B" | "both";

  shown_at: Timestamp;
  first_answer_at: Timestamp;
  submitted_at: Timestamp;
  time_on_pair_s: number;
  time_to_first_answer_s: number;
  active_time_s: number;
  tab_hidden_count: number;
  hidden_time_s: number;
  answer_changes: number;
}

export interface AdminDoc {
  email: string;
  role: "admin";
  added_by: string;
  added_at: Timestamp;
  uid: string | null;
  last_login_at: Timestamp | null;
}

export interface AdminAuditDoc {
  at: Timestamp;
  email: string;
  action:
    | "login"
    | "logout"
    | "export"
    | "add_admin"
    | "remove_admin"
    | "set_study_open"
    | "run_expiry"
    | "exclude_raters"
    | "restore_raters"
    | "delete_rater";
  detail: string;
}

export interface IdLockDoc {
  rater_id: string;
  created_at: Timestamp;
}
