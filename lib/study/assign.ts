import { shuffle, type Rng } from "./rng";

export type LlmType = "Bangla-specific" | "Multilingual";
export type Side = "A" | "B";
export type AssignmentType = "practice" | "study" | "attention";

export interface PairCandidate {
  pair_id: string;
  poem_id: string;
  llm: string;
  llm_type: LlmType;
  poet: string;
}

export interface CoverageCount {
  page1: number;
  total: number;
}

export type CoverageMap = Record<string, CoverageCount>;

export interface AssignConfig {
  pairs_page1: number;
  pairs_page2: number;
  page1_per_type: number;
  per_type_total: number;
  cap_per_pair: number;
  max_per_llm: number;
}

export interface StudyAssignmentItem {
  display_order: number;
  type: AssignmentType;
  pair_id: string | null;
  item_id: string | null;
  page_type: 1 | 2 | null;
  ai_position: Side | null;
  reserved_at: number | null;
  released_at: number | null;
  answered: boolean;
  shown_at: number | null;
}

export interface CounterDelta {
  pair_id: string;
  page1: number;
  total: number;
}

export interface BuildAssignmentInput {
  pairs: readonly PairCandidate[];
  coverage: CoverageMap;
  config: AssignConfig;
  rng: Rng;
  now?: number;
}

export interface BuildAssignmentResult {
  items: StudyAssignmentItem[];
  counterDeltas: CounterDelta[];
}

export class AssignmentFailedError extends Error {
  readonly code = "ASSIGNMENT_FAILED" as const;

  constructor(message: string) {
    super(message);
    this.name = "AssignmentFailedError";
  }
}

const MAX_ATTEMPTS = 50;

function tryPickPairs(
  candidates: readonly PairCandidate[],
  coverage: CoverageMap,
  config: AssignConfig,
  rng: Rng
): { page1: PairCandidate[]; page2: PairCandidate[] } | null {
  const usedPoems = new Set<string>();
  const pickedPairIds = new Set<string>();
  const llmCounts: Record<string, number> = {};
  const page1TypeCounts: Record<LlmType, number> = {
    "Bangla-specific": 0,
    Multilingual: 0,
  };
  const totalTypeCounts: Record<LlmType, number> = {
    "Bangla-specific": 0,
    Multilingual: 0,
  };

  // Step 2: Page 1 (shuffle candidates, then stable-sort by page1 ascending).
  const page1Sorted = shuffle(candidates, rng).sort(
    (a, b) => (coverage[a.pair_id]?.page1 ?? 0) - (coverage[b.pair_id]?.page1 ?? 0)
  );

  const page1Picks: PairCandidate[] = [];
  for (const pair of page1Sorted) {
    if (page1Picks.length >= config.pairs_page1) break;
    if (page1TypeCounts[pair.llm_type] >= config.page1_per_type) continue;
    if (usedPoems.has(pair.poem_id)) continue;
    if ((llmCounts[pair.llm] ?? 0) >= config.max_per_llm) continue;

    page1Picks.push(pair);
    pickedPairIds.add(pair.pair_id);
    usedPoems.add(pair.poem_id);
    llmCounts[pair.llm] = (llmCounts[pair.llm] ?? 0) + 1;
    page1TypeCounts[pair.llm_type] += 1;
    totalTypeCounts[pair.llm_type] += 1;
  }

  if (page1Picks.length < config.pairs_page1) {
    return null;
  }

  // Step 3: Page 2 (uniformly shuffle remaining candidates).
  const remaining = shuffle(
    candidates.filter((p) => !pickedPairIds.has(p.pair_id)),
    rng
  );

  const page2Picks: PairCandidate[] = [];
  for (const pair of remaining) {
    if (page2Picks.length >= config.pairs_page2) break;
    if (totalTypeCounts[pair.llm_type] >= config.per_type_total) continue;
    if (usedPoems.has(pair.poem_id)) continue;
    if ((llmCounts[pair.llm] ?? 0) >= config.max_per_llm) continue;
    if (pickedPairIds.has(pair.pair_id)) continue;

    page2Picks.push(pair);
    pickedPairIds.add(pair.pair_id);
    usedPoems.add(pair.poem_id);
    llmCounts[pair.llm] = (llmCounts[pair.llm] ?? 0) + 1;
    totalTypeCounts[pair.llm_type] += 1;
  }

  if (page2Picks.length < config.pairs_page2) {
    return null;
  }

  return { page1: page1Picks, page2: page2Picks };
}

/**
 * Pure assignment engine per SPEC section 6.
 * Selects 12 study pairs (4 page-1 + 8 page-2), assigns balanced ai_position (6 A / 6 B),
 * inserts ATTN_1 at a random position in orders 1-13, and places PRACTICE_1 at order 0.
 */
export function buildAssignment({
  pairs,
  coverage,
  config,
  rng,
  now = Date.now(),
}: BuildAssignmentInput): BuildAssignmentResult {
  const candidates = pairs.filter(
    (p) => (coverage[p.pair_id]?.total ?? 0) < config.cap_per_pair
  );

  let selected: { page1: PairCandidate[]; page2: PairCandidate[] } | null = null;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    selected = tryPickPairs(candidates, coverage, config, rng);
    if (selected) break;
  }

  if (!selected) {
    throw new AssignmentFailedError(
      `Failed to build assignment after ${MAX_ATTEMPTS} attempts (${candidates.length} eligible pairs)`
    );
  }

  const totalStudy = selected.page1.length + selected.page2.length;
  const half = Math.floor(totalStudy / 2);
  const sides = shuffle<Side>(
    [
      ...Array<Side>(half).fill("A"),
      ...Array<Side>(totalStudy - half).fill("B"),
    ],
    rng
  );

  const combined = [
    ...selected.page1.map((pair) => ({ pair, page_type: 1 as const })),
    ...selected.page2.map((pair) => ({ pair, page_type: 2 as const })),
  ];

  const studyDrafts = combined.map((entry, idx) => ({
    type: "study" as const,
    pair_id: entry.pair.pair_id,
    item_id: null,
    page_type: entry.page_type,
    ai_position: sides[idx]!,
    reserved_at: now,
    released_at: null,
    answered: false,
    shown_at: null,
  }));

  const shuffledStudy = shuffle(studyDrafts, rng);
  const attnIndex = Math.floor(rng() * (shuffledStudy.length + 1));

  const attentionItem: Omit<StudyAssignmentItem, "display_order"> = {
    type: "attention",
    pair_id: null,
    item_id: "ATTN_1",
    page_type: null,
    ai_position: null,
    reserved_at: null,
    released_at: null,
    answered: false,
    shown_at: null,
  };

  const practiceItem: Omit<StudyAssignmentItem, "display_order"> = {
    type: "practice",
    pair_id: null,
    item_id: "PRACTICE_1",
    page_type: null,
    ai_position: null,
    reserved_at: null,
    released_at: null,
    answered: false,
    shown_at: null,
  };

  const orderedBody = [
    ...shuffledStudy.slice(0, attnIndex),
    attentionItem,
    ...shuffledStudy.slice(attnIndex),
  ];

  const items: StudyAssignmentItem[] = [practiceItem, ...orderedBody].map(
    (item, display_order) => ({
      display_order,
      ...item,
    })
  );

  const counterDeltas: CounterDelta[] = combined.map((entry) => ({
    pair_id: entry.pair.pair_id,
    page1: entry.page_type === 1 ? 1 : 0,
    total: 1,
  }));

  return { items, counterDeltas };
}
