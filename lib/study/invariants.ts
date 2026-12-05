import type {
  AssignConfig,
  CoverageMap,
  LlmType,
  PairCandidate,
  StudyAssignmentItem,
} from "./assign";

export interface InvariantCheckResult {
  ok: boolean;
  errors: string[];
}

/**
 * Verifies all per-rater assignment invariants from SPEC section 6.
 */
export function checkInvariants(
  items: readonly StudyAssignmentItem[],
  pairsById: ReadonlyMap<string, PairCandidate> | Record<string, PairCandidate>,
  config: AssignConfig
): InvariantCheckResult {
  const errors: string[] = [];
  const expectedStudyCount = config.pairs_page1 + config.pairs_page2;
  const expectedTotal = expectedStudyCount + 2;

  if (items.length !== expectedTotal) {
    errors.push(`Expected ${expectedTotal} items, got ${items.length}`);
  }

  for (let i = 0; i < items.length; i++) {
    if (items[i]!.display_order !== i) {
      errors.push(`Item at index ${i} has display_order ${items[i]!.display_order}`);
    }
  }

  if (items[0]?.type !== "practice" || items[0]?.item_id !== "PRACTICE_1") {
    errors.push("Order 0 must be PRACTICE_1 practice item");
  }

  const attnItems = items.filter((item) => item.type === "attention");
  if (attnItems.length !== 1 || attnItems[0]!.item_id !== "ATTN_1" || attnItems[0]!.display_order < 1) {
    errors.push("Must have exactly 1 ATTN_1 attention item in orders 1-13");
  }

  const studyItems = items.filter((item) => item.type === "study");
  if (studyItems.length !== expectedStudyCount) {
    errors.push(`Expected ${expectedStudyCount} study items, got ${studyItems.length}`);
  }

  const poemIds = new Set<string>();
  const pairIds = new Set<string>();
  const llmCounts: Record<string, number> = {};
  const totalByType: Record<LlmType, number> = {
    "Bangla-specific": 0,
    Multilingual: 0,
  };
  const page1ByType: Record<LlmType, number> = {
    "Bangla-specific": 0,
    Multilingual: 0,
  };
  let page1Count = 0;
  let page2Count = 0;
  let aiACount = 0;
  let aiBCount = 0;

  const lookupPair = (pairId: string): PairCandidate | undefined =>
    pairsById instanceof Map
      ? pairsById.get(pairId)
      : (pairsById as Record<string, PairCandidate>)[pairId];

  for (const item of studyItems) {
    if (!item.pair_id) {
      errors.push(`Study item at order ${item.display_order} missing pair_id`);
      continue;
    }
    if (pairIds.has(item.pair_id)) {
      errors.push(`Duplicate pair_id ${item.pair_id}`);
    }
    pairIds.add(item.pair_id);

    const pair = lookupPair(item.pair_id);
    if (!pair) {
      errors.push(`Unknown pair_id ${item.pair_id}`);
      continue;
    }

    if (poemIds.has(pair.poem_id)) {
      errors.push(`Duplicate poem_id ${pair.poem_id}`);
    }
    poemIds.add(pair.poem_id);

    llmCounts[pair.llm] = (llmCounts[pair.llm] ?? 0) + 1;
    totalByType[pair.llm_type] += 1;

    if (item.page_type === 1) {
      page1Count += 1;
      page1ByType[pair.llm_type] += 1;
    } else if (item.page_type === 2) {
      page2Count += 1;
    } else {
      errors.push(`Study item ${item.pair_id} has invalid page_type ${String(item.page_type)}`);
    }

    if (item.ai_position === "A") aiACount += 1;
    else if (item.ai_position === "B") aiBCount += 1;
    else errors.push(`Study item ${item.pair_id} has invalid ai_position ${String(item.ai_position)}`);
  }

  if (page1Count !== config.pairs_page1) {
    errors.push(`Expected ${config.pairs_page1} page-1 pairs, got ${page1Count}`);
  }
  if (page2Count !== config.pairs_page2) {
    errors.push(`Expected ${config.pairs_page2} page-2 pairs, got ${page2Count}`);
  }
  if (
    page1ByType["Bangla-specific"] !== config.page1_per_type ||
    page1ByType.Multilingual !== config.page1_per_type
  ) {
    errors.push(
      `Expected ${config.page1_per_type}+${config.page1_per_type} page-1 types, got ${page1ByType["Bangla-specific"]}+${page1ByType.Multilingual}`
    );
  }
  if (
    totalByType["Bangla-specific"] !== config.per_type_total ||
    totalByType.Multilingual !== config.per_type_total
  ) {
    errors.push(
      `Expected ${config.per_type_total}+${config.per_type_total} total types, got ${totalByType["Bangla-specific"]}+${totalByType.Multilingual}`
    );
  }
  for (const [llm, count] of Object.entries(llmCounts)) {
    if (count > config.max_per_llm) {
      errors.push(`LLM ${llm} used ${count} times (max ${config.max_per_llm})`);
    }
  }
  const expectedHalf = Math.floor(expectedStudyCount / 2);
  if (aiACount !== expectedHalf || aiBCount !== expectedStudyCount - expectedHalf) {
    errors.push(`Expected ai_position A=${expectedHalf}, B=${expectedStudyCount - expectedHalf}, got A=${aiACount}, B=${aiBCount}`);
  }

  return { ok: errors.length === 0, errors };
}

/**
 * Verifies global coverage invariants across all raters:
 * - no pair total exceeds cap_per_pair
 * - coverage counters match a recount of all non-released study assignments
 */
export function checkGlobalInvariants(
  raters: ReadonlyArray<{ assignments: readonly StudyAssignmentItem[] }>,
  coverage: CoverageMap,
  config: Pick<AssignConfig, "cap_per_pair">
): InvariantCheckResult {
  const errors: string[] = [];
  const expected: CoverageMap = {};

  for (const rater of raters) {
    for (const item of rater.assignments) {
      if (item.type !== "study" || !item.pair_id) continue;
      if (item.released_at !== null) continue;
      const entry = expected[item.pair_id] ?? { page1: 0, total: 0 };
      entry.total += 1;
      if (item.page_type === 1) entry.page1 += 1;
      expected[item.pair_id] = entry;
    }
  }

  const allPairIds = new Set([...Object.keys(coverage), ...Object.keys(expected)]);
  for (const pairId of allPairIds) {
    const actual = coverage[pairId] ?? { page1: 0, total: 0 };
    const exp = expected[pairId] ?? { page1: 0, total: 0 };

    if (actual.total > config.cap_per_pair) {
      errors.push(`Pair ${pairId} total ${actual.total} exceeds cap ${config.cap_per_pair}`);
    }
    if (actual.total < 0 || actual.page1 < 0) {
      errors.push(`Pair ${pairId} has negative count (${actual.page1}/${actual.total})`);
    }
    if (actual.total !== exp.total || actual.page1 !== exp.page1) {
      errors.push(
        `Pair ${pairId} coverage mismatch: stored (${actual.page1}/${actual.total}) != recounted (${exp.page1}/${exp.total})`
      );
    }
  }

  return { ok: errors.length === 0, errors };
}
