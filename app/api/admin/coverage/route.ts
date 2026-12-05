import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { handleAdminRouteError } from "@/lib/api/admin-response";
import {
  getDefaultConfig,
  getModels,
  getPairsByIdMap,
  getPoems,
} from "@/lib/data";
import type { LlmType } from "@/lib/study/assign";
import { getCoverage, timestampToIso } from "@/lib/db";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request);

    const coverage = await getCoverage();
    const poems = getPoems();
    const models = getModels();
    const pairsById = getPairsByIdMap();
    const capPerPair = getDefaultConfig().cap_per_pair;
    const covPairs = coverage?.pairs ?? {};

    const perLlm: Record<string, { page1: number; total: number; present_pairs: number }> =
      {};
    for (const model of models) {
      perLlm[model.model_id] = { page1: 0, total: 0, present_pairs: 0 };
    }

    const perPoet: Record<string, { page1: number; total: number; present_pairs: number }> =
      {};
    for (const poem of poems) {
      if (!perPoet[poem.poet]) {
        perPoet[poem.poet] = { page1: 0, total: 0, present_pairs: 0 };
      }
    }

    const perType: Record<
      LlmType,
      { page1: number; total: number; present_pairs: number }
    > = {
      "Bangla-specific": { page1: 0, total: 0, present_pairs: 0 },
      Multilingual: { page1: 0, total: 0, present_pairs: 0 },
    };

    let pairsPresent = 0;
    let pairsMissing = 0;
    let pairsAtZero = 0;
    let pairsAtCap = 0;

    const cells: Array<{
      pair_id: string;
      poem_id: string;
      poet: string;
      llm: string;
      llm_type: LlmType;
      missing: boolean;
      page1: number;
      total: number;
    }> = [];

    for (const poem of poems) {
      for (const model of models) {
        const pairId = `${poem.poem_id}_${model.model_id}`;
        const pair = pairsById.get(pairId);
        const missing = !pair;
        const rawCounts = covPairs[pairId] ?? { page1: 0, total: 0 };
        const page1 = missing ? 0 : rawCounts.page1;
        const total = missing ? 0 : rawCounts.total;

        if (missing) {
          pairsMissing += 1;
        } else {
          pairsPresent += 1;
          if (total === 0) pairsAtZero += 1;
          if (total >= capPerPair) pairsAtCap += 1;

          perLlm[model.model_id]!.page1 += page1;
          perLlm[model.model_id]!.total += total;
          perLlm[model.model_id]!.present_pairs += 1;

          perPoet[poem.poet]!.page1 += page1;
          perPoet[poem.poet]!.total += total;
          perPoet[poem.poet]!.present_pairs += 1;

          perType[model.llm_type].page1 += page1;
          perType[model.llm_type].total += total;
          perType[model.llm_type].present_pairs += 1;
        }

        cells.push({
          pair_id: pairId,
          poem_id: poem.poem_id,
          poet: poem.poet,
          llm: model.model_id,
          llm_type: model.llm_type,
          missing,
          page1,
          total,
        });
      }
    }

    return NextResponse.json(
      {
        cap_per_pair: capPerPair,
        poems: poems.map((p) => ({
          poem_id: p.poem_id,
          poet: p.poet,
          source_title: p.source_title,
          theme_label: p.theme_label,
        })),
        models: models.map((m) => ({
          model_id: m.model_id,
          llm_type: m.llm_type,
          family: m.family,
        })),
        cells,
        totals: {
          per_llm: perLlm,
          per_poet: perPoet,
          per_type: perType,
          pairs_present: pairsPresent,
          pairs_missing: pairsMissing,
          pairs_at_zero: pairsAtZero,
          pairs_at_cap: pairsAtCap,
        },
        updated_at: timestampToIso(coverage?.updated_at),
      },
      { status: 200 }
    );
  } catch (err) {
    return handleAdminRouteError(err);
  }
}
