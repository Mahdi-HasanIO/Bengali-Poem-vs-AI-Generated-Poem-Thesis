import "server-only";
import { getModels, getPoetNames } from "@/lib/data";
import {
  computeSummaryFromDocs,
  type PureSummaryData,
  type RebuildRaterInput,
  type RebuildResponseInput,
} from "@/lib/study/summary";
import { ratersCollection, responsesCollection, summaryRef } from "./collections";
import { timestampFromMillis } from "./firestore";
import { recordRead, recordWrite } from "./metrics";
import type { SummaryDoc } from "./types";

export async function computeSummaryFromFirestore(): Promise<PureSummaryData> {
  const [ratersSnap, responsesSnap] = await Promise.all([
    ratersCollection().get(),
    responsesCollection().get(),
  ]);
  recordRead(Math.max(1, ratersSnap.size) + Math.max(1, responsesSnap.size));

  const raters: RebuildRaterInput[] = ratersSnap.docs.map((d) => {
    const r = d.data();
    return {
      rater_id: r.rater_id,
      status: r.status,
      flags: r.flags ?? [],
      attention_passed: r.attention_passed ?? null,
      university: r.university ?? null,
      department: r.department ?? null,
      age_band: r.age_band ?? null,
      education_level: r.education_level ?? null,
      lit_background: r.lit_background ?? null,
      bangla_reading: r.bangla_reading ?? null,
      poetry_reading: r.poetry_reading ?? null,
      poetry_writing: r.poetry_writing ?? null,
      ai_use: r.ai_use ?? null,
      first_language: r.first_language ?? null,
      gender: r.gender ?? null,
      participated_before: r.participated_before ?? null,
      poet_familiarity: r.poet_familiarity ?? null,
      decision_reason: r.decision_reason ?? null,
      comment: r.comment ?? null,
      finished_at_ms: r.finished_at ? r.finished_at.toMillis() : null,
    };
  });

  const responses: RebuildResponseInput[] = responsesSnap.docs.map((d) => {
    const resp = d.data();
    return {
      rater_id: resp.rater_id,
      llm: resp.llm ?? null,
      llm_type: resp.llm_type ?? null,
      poet: resp.poet ?? null,
      ai_position: resp.ai_position ?? null,
      is_attention_check: resp.is_attention_check,
      stars_A: resp.stars_A,
      stars_B: resp.stars_B,
      preferred: resp.preferred,
      human_guess: resp.human_guess,
      confidence: resp.confidence,
      familiar_with: resp.familiar_with,
    };
  });

  return computeSummaryFromDocs({
    raters,
    responses,
    models: getModels(),
    poetNames: getPoetNames(),
  });
}

export async function rebuildSummaryFromFirestore(nowMs = Date.now()): Promise<SummaryDoc> {
  const computed = await computeSummaryFromFirestore();
  const doc: SummaryDoc = {
    ...computed,
    updated_at: timestampFromMillis(nowMs),
  };
  await summaryRef().set(doc);
  recordWrite(1);
  return doc;
}
