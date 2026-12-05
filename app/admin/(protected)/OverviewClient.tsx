"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormCard, PrimaryButton } from "@/components/form";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import { BarChart, PieChart } from "@/components/admin/charts";
import { CHART_PALETTE, type ChartDatum } from "@/lib/charts/math";
import type { FormOption } from "@/lib/data/schemas";
import { formatAdminDateTime } from "@/lib/format";
import {
  STUDY_QUESTIONS,
  formatOptionLabel,
  getQuestionDefinition,
  resolveQuestionOptions,
  type QuestionKey,
} from "@/lib/study/questions";
import { SCALE_KEYS, type FamiliarWithDist, type Scale5Dist } from "@/lib/study/release";
import type { SummaryAnswersDist } from "@/lib/study/summary";

interface OverviewResponse {
  data_is_demo: boolean;
  study_open: boolean;
  consent_version: string;
  data_version: string;
  targets: { minimum: number; target: number; maximum: number };
  counts: {
    in_progress: number;
    complete: number;
    partial: number;
    attention_failed: number;
    flagged_participated_before: number;
    blocked_duplicate_id: number;
    responses_complete: number;
    responses_partial: number;
  };
  progress: {
    complete: number;
    minimum: number;
    target: number;
    maximum: number;
  };
  by_llm_type_preview: {
    note: string;
    "Bangla-specific": {
      n: number;
      mean_stars_ai: number | null;
      mean_stars_real: number | null;
      share_human_guess_correct: number | null;
    };
    Multilingual: {
      n: number;
      mean_stars_ai: number | null;
      mean_stars_real: number | null;
      share_human_guess_correct: number | null;
    };
  };
  summary_distributions: {
    answers: SummaryAnswersDist;
    poetry_reading: Scale5Dist;
    poet_familiarity: Record<string, Scale5Dist>;
    stars_ai_dist: Scale5Dist;
    stars_real_dist: Scale5Dist;
    confidence_dist: Scale5Dist;
    preferred_ai: number;
    familiar_with: FamiliarWithDist;
    free_text_counts: {
      decision_reason: number;
      comment: number;
    };
    recent_decision_reasons: string[];
    recent_comments: string[];
  };
  updated_at: string | null;
}

interface QuestionPagePayload {
  question: QuestionKey;
  source: "rater" | "response";
  items: Array<{
    id: string;
    rater_id: string;
    pair_id?: string;
    answered_at: string | null;
    answer: string;
  }>;
  next_cursor: string | null;
  has_more: boolean;
}

interface IndividualPayload {
  rater: {
    rater_id: string;
    status: string;
    finished_at: string | null;
    device_type: string;
    browser_family: string;
    university: string | null;
    university_other: string | null;
    department: string | null;
    department_other: string | null;
    age_band: string | null;
    education_level: string | null;
    lit_background: boolean | null;
    lit_description: string | null;
    bangla_reading: string | null;
    poetry_reading: number | null;
    poetry_writing: string | null;
    ai_use: string | null;
    first_language: string | null;
    first_language_other: string | null;
    gender: string | null;
    participated_before: string | null;
    attention_passed: boolean | null;
    poet_familiarity: Record<string, number> | null;
    decision_reason: string | null;
    comment: string | null;
    flags: string[];
  } | null;
  responses: Array<{
    response_id: string;
    display_order: number;
    pair_id: string;
    llm: string | null;
    llm_type: string | null;
    ai_position: string | null;
    is_attention_check: boolean;
    stars_A: number;
    stars_B: number;
    preferred: string;
    human_guess: string;
    confidence: number;
    familiar_with: string;
    time_on_pair_s: number;
  }>;
}

type TabKey = "summary" | "question" | "individual";

function sumValues(items: readonly ChartDatum[]): number {
  return items.reduce((acc, d) => acc + d.value, 0);
}

function buildChoiceData(
  dist: Record<string, number>,
  options: readonly { code: string; label: string }[]
): ChartDatum[] {
  const known = options.map((opt) => ({
    code: opt.code,
    label: opt.label,
    value: dist[opt.code] ?? 0,
  }));
  const knownCodes = new Set(options.map((o) => o.code));
  for (const [code, val] of Object.entries(dist)) {
    if (!knownCodes.has(code) && val > 0) {
      known.push({ code, label: code, value: val });
    }
  }
  return known;
}

function buildScaleData(dist: Scale5Dist): ChartDatum[] {
  return SCALE_KEYS.map((k) => ({
    code: k,
    label: k,
    value: dist[k] ?? 0,
  }));
}

function combineScales(a: Scale5Dist, b: Scale5Dist): Scale5Dist {
  return {
    "1": (a["1"] ?? 0) + (b["1"] ?? 0),
    "2": (a["2"] ?? 0) + (b["2"] ?? 0),
    "3": (a["3"] ?? 0) + (b["3"] ?? 0),
    "4": (a["4"] ?? 0) + (b["4"] ?? 0),
    "5": (a["5"] ?? 0) + (b["5"] ?? 0),
  };
}

function fmtPct(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return "—";
  return `${(val * 100).toFixed(1)}%`;
}

function fmtNum(val: number | null, digits = 2): string {
  if (val === null || !Number.isFinite(val)) return "—";
  return val.toFixed(digits);
}

function OverviewSkeleton() {
  return (
    <div className="overview-skeleton" aria-busy="true" aria-label="Loading overview">
      <FormCard accentTop>
        <div className="skeleton-line skeleton-line--lg" style={{ width: "180px" }} />
        <div className="skeleton-line" style={{ width: "280px", marginTop: "10px" }} />
        <div className="skeleton-line" style={{ width: "100%", height: "16px", marginTop: "16px" }} />
      </FormCard>
      <div className="overview-charts-grid">
        <FormCard>
          <div className="skeleton-line" style={{ width: "60%" }} />
          <div className="skeleton-pie-row">
            <div className="skeleton-pie-circle" />
            <div className="skeleton-legend-col">
              <div className="skeleton-line" style={{ width: "85%" }} />
              <div className="skeleton-line" style={{ width: "70%" }} />
              <div className="skeleton-line" style={{ width: "78%" }} />
            </div>
          </div>
        </FormCard>
        <FormCard>
          <div className="skeleton-line" style={{ width: "65%" }} />
          <div className="skeleton-bars-row">
            <div className="skeleton-bar" style={{ height: "45%" }} />
            <div className="skeleton-bar" style={{ height: "75%" }} />
            <div className="skeleton-bar" style={{ height: "90%" }} />
            <div className="skeleton-bar" style={{ height: "60%" }} />
            <div className="skeleton-bar" style={{ height: "35%" }} />
          </div>
        </FormCard>
      </div>
    </div>
  );
}

export function OverviewClient({
  universities,
  departments,
  poets,
}: {
  universities: readonly FormOption[];
  departments: readonly FormOption[];
  poets: readonly string[];
}) {
  const router = useRouter();
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<TabKey>("summary");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [toggleError, setToggleError] = useState<string | null>(null);

  // Question tab state
  const [selectedQuestion, setSelectedQuestion] = useState<QuestionKey>("university");
  const [questionPage, setQuestionPage] = useState<QuestionPagePayload | null>(null);
  const [questionLoading, setQuestionLoading] = useState(false);
  const [questionError, setQuestionError] = useState<string | null>(null);
  const [questionCursors, setQuestionCursors] = useState<(string | null)[]>([null]);
  const [questionPageIndex, setQuestionPageIndex] = useState(0);

  // Individual tab state
  const [indivIndex, setIndivIndex] = useState(0);
  const [indivIds, setIndivIds] = useState<string[]>([]);
  const [indivData, setIndivData] = useState<IndividualPayload | null>(null);
  const [indivLoading, setIndivLoading] = useState(false);
  const [indivError, setIndivError] = useState<string | null>(null);
  const [flaggingTest, setFlaggingTest] = useState(false);

  const tabRefs = useRef<Record<TabKey, HTMLButtonElement | null>>({
    summary: null,
    question: null,
    individual: null,
  });

  useEffect(() => {
    let active = true;
    fetch("/api/admin/overview")
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (await res.json()) as OverviewResponse;
      })
      .then((json) => {
        if (active) setData(json);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load overview.");
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (activeTab !== "question") return;
    let active = true;
    const cursor = questionCursors[questionPageIndex] ?? null;
    const params = new URLSearchParams({ q: selectedQuestion });
    if (cursor) params.set("cursor", cursor);
    fetch(`/api/admin/question?${params.toString()}`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (await res.json()) as QuestionPagePayload;
      })
      .then((json) => {
        if (active) {
          setQuestionPage(json);
          setQuestionError(null);
        }
      })
      .catch((err) => {
        if (active) {
          setQuestionError(
            err instanceof Error ? err.message : "Failed to load question answers."
          );
        }
      })
      .finally(() => {
        if (active) setQuestionLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeTab, selectedQuestion, questionPageIndex, questionCursors]);

  const loadIndividualStep = useCallback(
    async (opts: { id?: string; cursor?: string; dir?: "next" | "prev"; targetIdx: number }) => {
      setIndivLoading(true);
      setIndivError(null);
      try {
        const params = new URLSearchParams();
        if (opts.id) {
          params.set("id", opts.id);
        } else if (opts.cursor) {
          params.set("cursor", opts.cursor);
          params.set("dir", opts.dir ?? "next");
        }
        const qs = params.toString();
        const res = await fetch(`/api/admin/individual${qs ? `?${qs}` : ""}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as IndividualPayload;
        setIndivData(json);
        if (json.rater) {
          const raterId = json.rater.rater_id;
          setIndivIds((prev) => {
            const next = [...prev];
            next[opts.targetIdx] = raterId;
            return next;
          });
          setIndivIndex(opts.targetIdx);
        }
      } catch (err) {
        setIndivError(err instanceof Error ? err.message : "Failed to load rater.");
      } finally {
        setIndivLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (activeTab !== "individual") return;
    if (indivData !== null) return;
    if (data && data.counts.complete === 0) return;
    let active = true;
    fetch("/api/admin/individual")
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (await res.json()) as IndividualPayload;
      })
      .then((json) => {
        if (!active) return;
        setIndivData(json);
        setIndivError(null);
        if (json.rater) {
          const raterId = json.rater.rater_id;
          setIndivIds([raterId]);
          setIndivIndex(0);
        }
      })
      .catch((err) => {
        if (active) setIndivError(err instanceof Error ? err.message : "Failed to load rater.");
      })
      .finally(() => {
        if (active) setIndivLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeTab, indivData, data]);

  async function handleConfirmStudyOpen() {
    if (!data || toggling) return;
    setToggling(true);
    setToggleError(null);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ study_open: !data.study_open }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as { config: { study_open: boolean } };
      setData((prev) => (prev ? { ...prev, study_open: json.config.study_open } : prev));
      setConfirmOpen(false);
      router.refresh();
    } catch (err) {
      setToggleError(err instanceof Error ? err.message : "Failed to update study_open.");
    } finally {
      setToggling(false);
    }
  }

  async function handleMarkIndividualTest() {
    if (!indivData?.rater || flaggingTest) return;
    const raterId = indivData.rater.rater_id;
    setFlaggingTest(true);
    setIndivError(null);
    try {
      const res = await fetch(`/api/admin/raters/${encodeURIComponent(raterId)}/flag-test`, {
        method: "POST",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as { flags: string[] };
      setIndivData((prev) =>
        prev && prev.rater
          ? { ...prev, rater: { ...prev.rater, flags: json.flags } }
          : prev
      );
    } catch (err) {
      setIndivError(err instanceof Error ? err.message : "Failed to flag rater.");
    } finally {
      setFlaggingTest(false);
    }
  }

  function switchTab(tab: TabKey) {
    if (tab === "question" && activeTab !== "question" && questionPage === null) {
      setQuestionLoading(true);
    }
    if (tab === "individual" && activeTab !== "individual" && indivData === null && (data?.counts.complete ?? 0) > 0) {
      setIndivLoading(true);
    }
    setActiveTab(tab);
  }

  function handleSelectQuestion(nextQ: QuestionKey) {
    setQuestionLoading(true);
    setSelectedQuestion(nextQ);
    setQuestionCursors([null]);
    setQuestionPageIndex(0);
    setQuestionPage(null);
  }

  function openQuestionFromSeeAll(q: QuestionKey) {
    handleSelectQuestion(q);
    setActiveTab("question");
  }

  function handleTabKeyDown(e: React.KeyboardEvent<HTMLButtonElement>, current: TabKey) {
    const order: TabKey[] = ["summary", "question", "individual"];
    const idx = order.indexOf(current);
    let nextIdx = -1;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % order.length;
    if (e.key === "ArrowLeft") nextIdx = (idx - 1 + order.length) % order.length;
    if (nextIdx >= 0) {
      e.preventDefault();
      const target = order[nextIdx]!;
      switchTab(target);
      tabRefs.current[target]?.focus();
    }
  }

  if (error) {
    return (
      <FormCard>
        <h1 className="admin-heading">Overview</h1>
        <p className="field-error" role="alert">
          {error}
        </p>
      </FormCard>
    );
  }

  if (!data) {
    return <OverviewSkeleton />;
  }

  const { counts, targets, by_llm_type_preview: preview, summary_distributions: dist } = data;
  const maxTarget = Math.max(1, targets.maximum);
  const fillPct = Math.min(100, (counts.complete / maxTarget) * 100);
  const minMarkerPct = (targets.minimum / maxTarget) * 100;
  const targetMarkerPct = (targets.target / maxTarget) * 100;

  // Render chart helper for both Summary and Question top chart
  function renderChartForQuestion(key: QuestionKey): {
    nLabel: string;
    content: React.ReactNode;
  } {
    const def = getQuestionDefinition(key);
    if (def.kind === "single_choice") {
      const options = resolveQuestionOptions(key, universities, departments);
      const rawDist =
        key === "familiar_with"
          ? (dist.familiar_with as unknown as Record<string, number>)
          : dist.answers[key as keyof SummaryAnswersDist] ?? {};
      const chartData = buildChoiceData(rawDist, options);
      const n = sumValues(chartData);
      const noun = def.source === "response" ? "ratings" : "responses";
      return {
        nLabel: `${n} ${noun}`,
        content:
          chartData.length > 6 ? (
            <BarChart title={def.title} data={chartData} orientation="horizontal" />
          ) : (
            <PieChart title={def.title} data={chartData} />
          ),
      };
    }

    if (key === "poetry_reading") {
      const chartData = buildScaleData(dist.poetry_reading);
      const n = sumValues(chartData);
      return {
        nLabel: `${n} responses`,
        content: (
          <BarChart
            title={def.title}
            data={chartData}
            orientation="vertical"
            lowLabel={def.lowLabel}
            highLabel={def.highLabel}
          />
        ),
      };
    }

    if (key === "stars") {
      const combined = combineScales(dist.stars_ai_dist, dist.stars_real_dist);
      const chartData = buildScaleData(combined);
      const n = sumValues(chartData);
      return {
        nLabel: `${n} poem ratings`,
        content: (
          <BarChart
            title={def.title}
            data={chartData}
            orientation="vertical"
            lowLabel={def.lowLabel}
            highLabel={def.highLabel}
          />
        ),
      };
    }

    if (key === "confidence") {
      const chartData = buildScaleData(dist.confidence_dist);
      const n = sumValues(chartData);
      return {
        nLabel: `${n} ratings`,
        content: (
          <BarChart
            title={def.title}
            data={chartData}
            orientation="vertical"
            lowLabel={def.lowLabel}
            highLabel={def.highLabel}
          />
        ),
      };
    }

    if (key === "poet_familiarity") {
      const firstPoet = poets[0];
      const n = firstPoet ? sumValues(buildScaleData(dist.poet_familiarity[firstPoet] ?? { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 })) : 0;
      return {
        nLabel: `${n} responses`,
        content: (
          <div className="poet-charts-grid">
            {poets.map((poet) => {
              const poetDist = dist.poet_familiarity[poet] ?? {
                "1": 0,
                "2": 0,
                "3": 0,
                "4": 0,
                "5": 0,
              };
              return (
                <div key={poet} className="poet-chart-cell">
                  <h3 className="poet-chart-cell__title">{poet}</h3>
                  <BarChart
                    title={`${poet} familiarity`}
                    data={buildScaleData(poetDist)}
                    orientation="vertical"
                    lowLabel={def.lowLabel}
                    highLabel={def.highLabel}
                    compact
                  />
                </div>
              );
            })}
          </div>
        ),
      };
    }

    const textCount =
      key === "decision_reason"
        ? dist.free_text_counts.decision_reason
        : dist.free_text_counts.comment;
    return {
      nLabel: `${textCount} responses`,
      content: null,
    };
  }

  // Study preview metrics
  const aiStarsData = buildScaleData(dist.stars_ai_dist);
  const realStarsData = buildScaleData(dist.stars_real_dist);
  const sharedStarsMaxY = Math.max(
    0,
    ...aiStarsData.map((d) => d.value),
    ...realStarsData.map((d) => d.value)
  );
  const totalStudyResponses =
    preview["Bangla-specific"].n + preview.Multilingual.n;
  const preferredAiCount = Math.min(totalStudyResponses, dist.preferred_ai);
  const preferredRealCount = Math.max(0, totalStudyResponses - preferredAiCount);
  const attentionPassedCount = Math.max(0, counts.complete - counts.attention_failed);

  const selectedDef = getQuestionDefinition(selectedQuestion);
  const selectedChart = renderChartForQuestion(selectedQuestion);

  const totalComplete = counts.complete;
  const backfillNeeded =
    counts.complete > 0 &&
    sumValues(buildChoiceData(dist.answers.university, universities)) === 0 &&
    sumValues(buildScaleData(dist.poetry_reading)) === 0;

  return (
    <>
      {/* Always-visible Google Forms-style header */}
      <FormCard accentTop className="overview-header-card">
        <div className="overview-header-top">
          <div>
            <h1 className="overview-count-title">
              {counts.complete} {counts.complete === 1 ? "response" : "responses"}
            </h1>
            <p className="overview-meta-line">
              Consent {data.consent_version} · Data {data.data_version}
              {data.updated_at ? ` · Updated ${formatAdminDateTime(data.updated_at)}` : ""}
            </p>
          </div>

          <div className="overview-header-actions">
            <div className="accepting-switch-wrap">
              <span id="accepting-responses-label" className="accepting-switch-label">
                Accepting responses
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={data.study_open}
                aria-labelledby="accepting-responses-label"
                className={`toggle-switch ${
                  data.study_open ? "toggle-switch--on" : "toggle-switch--off"
                }`}
                onClick={() => setConfirmOpen(true)}
                disabled={toggling}
              >
                <span className="toggle-switch__thumb" aria-hidden="true" />
                <span className="sr-only">
                  {data.study_open ? "Accepting responses" : "Not accepting responses"}
                </span>
              </button>
            </div>

            <Link href="/admin/export" className="secondary-button">
              Download
            </Link>
          </div>
        </div>

        <div className="overview-stat-grid" aria-label="Session counts">
          <div className="overview-stat-box">
            <span className="admin-stat-label">In progress</span>
            <span className="overview-stat-value">{counts.in_progress}</span>
          </div>
          <div className="overview-stat-box">
            <span className="admin-stat-label">Partial</span>
            <span className="overview-stat-value">{counts.partial}</span>
          </div>
          <div className="overview-stat-box">
            <span className="admin-stat-label">Attention failed</span>
            <span className="overview-stat-value">{counts.attention_failed}</span>
          </div>
          <div className="overview-stat-box">
            <span className="admin-stat-label">Taken part before</span>
            <span className="overview-stat-value">{counts.flagged_participated_before}</span>
          </div>
          <div className="overview-stat-box">
            <span className="admin-stat-label">Blocked duplicate IDs</span>
            <span className="overview-stat-value">{counts.blocked_duplicate_id}</span>
          </div>
        </div>

        {toggleError && (
          <p className="field-error" role="alert">
            {toggleError}
          </p>
        )}

        <div className="admin-progress-wrap" style={{ marginTop: "14px" }}>
          <div className="overview-progress-meta">
            <span>
              Progress toward targets ({counts.complete} / {targets.maximum} complete)
            </span>
          </div>
          <div
            className="admin-progress-track"
            role="progressbar"
            aria-valuenow={counts.complete}
            aria-valuemin={0}
            aria-valuemax={targets.maximum}
            aria-label="Complete raters progress"
          >
            <div className="admin-progress-fill" style={{ width: `${fillPct}%` }} />
          </div>
          <div className="admin-progress-markers">
            <span className="admin-progress-marker" style={{ left: `${minMarkerPct}%` }}>
              Min {targets.minimum}
            </span>
            <span className="admin-progress-marker" style={{ left: `${targetMarkerPct}%` }}>
              Target {targets.target}
            </span>
            <span
              className="admin-progress-marker"
              style={{ left: "100%", transform: "translateX(-100%)" }}
            >
              Max {targets.maximum}
            </span>
          </div>
        </div>

        {/* Tabs */}
        <div className="admin-tabs" role="tablist" aria-label="Response views">
          {(
            [
              { key: "summary", label: "Summary" },
              { key: "question", label: "Question" },
              { key: "individual", label: "Individual" },
            ] as const
          ).map((tab) => {
            const selected = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                ref={(el) => {
                  tabRefs.current[tab.key] = el;
                }}
                type="button"
                role="tab"
                id={`tab-${tab.key}`}
                aria-selected={selected}
                aria-controls={`panel-${tab.key}`}
                tabIndex={selected ? 0 : -1}
                className={`admin-tab ${selected ? "admin-tab--active" : ""}`}
                onClick={() => switchTab(tab.key)}
                onKeyDown={(e) => handleTabKeyDown(e, tab.key)}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </FormCard>

      {/* Summary tab */}
      {activeTab === "summary" && (
        <div
          id="panel-summary"
          role="tabpanel"
          aria-labelledby="tab-summary"
          className="overview-tab-panel"
        >
          {backfillNeeded && (
            <FormCard className="overview-backfill-notice">
              <p className="note-text" role="status">
                Summary charts read from <code>counters/summary</code> (2 reads). The{" "}
                {counts.complete} existing complete{" "}
                {counts.complete === 1 ? "response was" : "responses were"} recorded before
                summary distributions were enabled; run{" "}
                <code>npm run rebuild-summary</code> to back-fill these charts, or open the{" "}
                <button
                  type="button"
                  className="admin-inline-link-btn"
                  onClick={() => switchTab("question")}
                >
                  Question
                </button>{" "}
                or{" "}
                <button
                  type="button"
                  className="admin-inline-link-btn"
                  onClick={() => switchTab("individual")}
                >
                  Individual
                </button>{" "}
                tabs to view them now.
              </p>
            </FormCard>
          )}
          {STUDY_QUESTIONS.map((q) => {
            if (q.kind === "free_text") {
              const count =
                q.key === "decision_reason"
                  ? dist.free_text_counts.decision_reason
                  : dist.free_text_counts.comment;
              const recent =
                q.key === "decision_reason"
                  ? dist.recent_decision_reasons
                  : dist.recent_comments;
              return (
                <FormCard key={q.key}>
                  <div className="question-summary-head">
                    <div>
                      <h2 className="admin-subheading" style={{ marginBottom: "2px" }}>
                        {q.title}
                      </h2>
                      <p className="admin-muted">{count} responses</p>
                    </div>
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => openQuestionFromSeeAll(q.key)}
                    >
                      See all
                    </button>
                  </div>

                  {recent.length === 0 ? (
                    <p className="admin-muted" style={{ marginTop: "10px" }}>
                      No responses yet.
                    </p>
                  ) : (
                    <ul className="quote-list">
                      {recent.map((text, idx) => (
                        <li key={idx} className="quote-list__item">
                          <blockquote>{text}</blockquote>
                        </li>
                      ))}
                    </ul>
                  )}
                </FormCard>
              );
            }

            const rendered = renderChartForQuestion(q.key);
            return (
              <FormCard key={q.key}>
                <div className="question-summary-head">
                  <div>
                    <h2 className="admin-subheading" style={{ marginBottom: "2px" }}>
                      {q.title}
                    </h2>
                    <p className="admin-muted">{rendered.nLabel}</p>
                  </div>
                </div>
                <div style={{ marginTop: "12px" }}>{rendered.content}</div>
              </FormCard>
            );
          })}

          {/* Study preview cards */}
          <FormCard>
            <div className="question-summary-head">
              <div>
                <h2 className="admin-subheading" style={{ marginBottom: "2px" }}>
                  Study overview (Preview, not results)
                </h2>
                <p className="admin-muted">
                  Based on {counts.responses_complete} complete and {counts.responses_partial}{" "}
                  partial study responses.
                </p>
              </div>
              <span className="admin-badge admin-badge--demo">Preview, not results</span>
            </div>

            <div className="study-preview-stack">
              {/* 1. AI vs Real stars side by side, same Y axis */}
              <div className="preview-subblock">
                <h3 className="preview-subblock__title">
                  Star ratings: AI poems vs Real poems ({totalStudyResponses} study pairs)
                </h3>
                {totalStudyResponses === 0 ? (
                  <p className="admin-muted">No responses yet.</p>
                ) : (
                  <div className="side-by-side-charts">
                    <div>
                      <p className="chart-subcap">
                        AI poems (mean {fmtNum(
                          totalStudyResponses > 0
                            ? (preview["Bangla-specific"].mean_stars_ai ?? 0) *
                                (preview["Bangla-specific"].n / totalStudyResponses) +
                                (preview.Multilingual.mean_stars_ai ?? 0) *
                                  (preview.Multilingual.n / totalStudyResponses)
                            : null
                        )})
                      </p>
                      <BarChart
                        title="AI poem star ratings"
                        data={aiStarsData}
                        orientation="vertical"
                        lowLabel="Very weak"
                        highLabel="Very good"
                        maxY={sharedStarsMaxY}
                        color={CHART_PALETTE[0]!}
                      />
                    </div>
                    <div>
                      <p className="chart-subcap">
                        Real poems (mean {fmtNum(
                          totalStudyResponses > 0
                            ? (preview["Bangla-specific"].mean_stars_real ?? 0) *
                                (preview["Bangla-specific"].n / totalStudyResponses) +
                                (preview.Multilingual.mean_stars_real ?? 0) *
                                  (preview.Multilingual.n / totalStudyResponses)
                            : null
                        )})
                      </p>
                      <BarChart
                        title="Real poem star ratings"
                        data={realStarsData}
                        orientation="vertical"
                        lowLabel="Very weak"
                        highLabel="Very good"
                        maxY={sharedStarsMaxY}
                        color={CHART_PALETTE[2]!}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* 2. Correct human-guess share by LLM type with n */}
              <div className="preview-subblock">
                <h3 className="preview-subblock__title">
                  Share of correct &quot;which poem is human&quot; guesses by LLM type
                </h3>
                {totalStudyResponses === 0 ? (
                  <p className="admin-muted">No responses yet.</p>
                ) : (
                  <div className="admin-table-scroll">
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th scope="col">LLM type</th>
                          <th scope="col">Responses (n)</th>
                          <th scope="col">Mean AI stars</th>
                          <th scope="col">Mean real stars</th>
                          <th scope="col">Share human guess correct</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(["Bangla-specific", "Multilingual"] as const).map((llmType) => {
                          const row = preview[llmType];
                          return (
                            <tr key={llmType}>
                              <th scope="row">{llmType}</th>
                              <td>{row.n}</td>
                              <td>{fmtNum(row.mean_stars_ai)}</td>
                              <td>{fmtNum(row.mean_stars_real)}</td>
                              <td>{fmtPct(row.share_human_guess_correct)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* 3. Preferred AI & 4. Attention pass rate */}
              <div className="side-by-side-charts">
                <div className="preview-subblock">
                  <h3 className="preview-subblock__title">
                    Share who preferred the AI poem ({totalStudyResponses} pairs)
                  </h3>
                  <PieChart
                    title="Share who preferred the AI poem"
                    data={[
                      { label: "Preferred AI poem", value: preferredAiCount },
                      { label: "Preferred real poem", value: preferredRealCount },
                    ]}
                    size={160}
                  />
                </div>

                <div className="preview-subblock">
                  <h3 className="preview-subblock__title">
                    Attention-check pass rate ({counts.complete} complete raters)
                  </h3>
                  <PieChart
                    title="Attention-check pass rate"
                    data={[
                      { label: "Passed", value: attentionPassedCount },
                      { label: "Failed", value: counts.attention_failed },
                    ]}
                    size={160}
                  />
                </div>
              </div>
            </div>
          </FormCard>
        </div>
      )}

      {/* Question tab */}
      {activeTab === "question" && (
        <div
          id="panel-question"
          role="tabpanel"
          aria-labelledby="tab-question"
          className="overview-tab-panel"
        >
          <FormCard>
            <div className="admin-control-group" style={{ maxWidth: "480px" }}>
              <label htmlFor="question-select" className="admin-control-label">
                Select a question
              </label>
              <div className="field-underline-wrap">
                <select
                  id="question-select"
                  className="select-input"
                  value={selectedQuestion}
                  onChange={(e) => handleSelectQuestion(e.target.value as QuestionKey)}
                >
                  {(
                    ["Eligibility & Background", "Pair ratings", "Final questions"] as const
                  ).map((group) => (
                    <optgroup key={group} label={group}>
                      {STUDY_QUESTIONS.filter((q) => q.group === group).map((q) => (
                        <option key={q.key} value={q.key}>
                          {q.title}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>
            </div>

            <div style={{ marginTop: "16px" }}>
              <h2 className="admin-subheading" style={{ marginBottom: "2px" }}>
                {selectedDef.title}
              </h2>
              <p className="admin-muted">{selectedChart.nLabel}</p>
              {selectedChart.content && (
                <div style={{ marginTop: "12px" }}>{selectedChart.content}</div>
              )}
            </div>
          </FormCard>

          <FormCard>
            <div className="question-summary-head">
              <h2 className="admin-subheading" style={{ marginBottom: 0 }}>
                Individual answers (20 per page, newest first)
              </h2>
              <span className="admin-muted">Page {questionPageIndex + 1}</span>
            </div>

            {questionError && (
              <p className="field-error" role="alert">
                {questionError}
              </p>
            )}

            {questionLoading ? (
              <div className="question-skeleton-rows" style={{ marginTop: "12px" }}>
                <div className="skeleton-line" style={{ width: "90%" }} />
                <div className="skeleton-line" style={{ width: "80%" }} />
                <div className="skeleton-line" style={{ width: "85%" }} />
              </div>
            ) : !questionPage || questionPage.items.length === 0 ? (
              <p className="admin-muted" style={{ marginTop: "12px" }}>
                No responses yet.
              </p>
            ) : (
              <div className="admin-table-scroll" style={{ marginTop: "12px" }}>
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th scope="col">Answer</th>
                      {questionPage.source === "response" && <th scope="col">Pair</th>}
                      <th scope="col">Recorded</th>
                    </tr>
                  </thead>
                  <tbody>
                    {questionPage.items.map((item) => (
                      <tr key={item.id}>
                        <td>{item.answer}</td>
                        {questionPage.source === "response" && (
                          <td>{item.pair_id ?? "—"}</td>
                        )}
                        <td className="admin-muted">
                          {formatAdminDateTime(item.answered_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="admin-controls-row" style={{ marginTop: "12px" }}>
              <button
                type="button"
                className="secondary-button"
                disabled={questionPageIndex === 0 || questionLoading}
                onClick={() => {
                  setQuestionLoading(true);
                  setQuestionPageIndex((p) => Math.max(0, p - 1));
                }}
              >
                Previous
              </button>
              <button
                type="button"
                className="secondary-button"
                disabled={!questionPage?.has_more || !questionPage.next_cursor || questionLoading}
                onClick={() => {
                  const nextCursor = questionPage?.next_cursor;
                  if (!nextCursor) return;
                  setQuestionLoading(true);
                  setQuestionCursors((prev) => {
                    const copy = [...prev];
                    copy[questionPageIndex + 1] = nextCursor;
                    return copy;
                  });
                  setQuestionPageIndex((p) => p + 1);
                }}
              >
                Next
              </button>
            </div>
          </FormCard>
        </div>
      )}

      {/* Individual tab */}
      {activeTab === "individual" && (
        <div
          id="panel-individual"
          role="tabpanel"
          aria-labelledby="tab-individual"
          className="overview-tab-panel"
        >
          {totalComplete === 0 ? (
            <FormCard>
              <p className="admin-muted">No complete responses yet.</p>
            </FormCard>
          ) : indivLoading && !indivData ? (
            <FormCard>
              <div className="skeleton-line" style={{ width: "200px" }} />
              <div className="skeleton-line" style={{ width: "100%", marginTop: "12px" }} />
              <div className="skeleton-line" style={{ width: "90%", marginTop: "8px" }} />
            </FormCard>
          ) : indivError ? (
            <FormCard>
              <p className="field-error" role="alert">
                {indivError}
              </p>
            </FormCard>
          ) : !indivData?.rater ? (
            <FormCard>
              <p className="admin-muted">No complete responses yet.</p>
            </FormCard>
          ) : (
            <>
              <FormCard>
                <div className="individual-nav-row">
                  <div className="admin-controls-row" style={{ alignItems: "center" }}>
                    <button
                      type="button"
                      className="secondary-button"
                      disabled={indivIndex <= 0 || indivLoading}
                      onClick={() => {
                        const prevIdx = indivIndex - 1;
                        const cachedId = indivIds[prevIdx];
                        if (cachedId) {
                          void loadIndividualStep({ id: cachedId, targetIdx: prevIdx });
                        } else if (indivData.rater) {
                          void loadIndividualStep({
                            cursor: indivData.rater.rater_id,
                            dir: "prev",
                            targetIdx: prevIdx,
                          });
                        }
                      }}
                    >
                      Previous
                    </button>
                    <span className="individual-position" aria-live="polite">
                      {indivIndex + 1} of {totalComplete}
                    </span>
                    <button
                      type="button"
                      className="secondary-button"
                      disabled={indivIndex + 1 >= totalComplete || indivLoading}
                      onClick={() => {
                        const nextIdx = indivIndex + 1;
                        const cachedId = indivIds[nextIdx];
                        if (cachedId) {
                          void loadIndividualStep({ id: cachedId, targetIdx: nextIdx });
                        } else if (indivData.rater) {
                          void loadIndividualStep({
                            cursor: indivData.rater.rater_id,
                            dir: "next",
                            targetIdx: nextIdx,
                          });
                        }
                      }}
                    >
                      Next
                    </button>
                  </div>

                  <PrimaryButton
                    onClick={() => void handleMarkIndividualTest()}
                    disabled={
                      flaggingTest || indivData.rater.flags.includes("test")
                    }
                  >
                    {indivData.rater.flags.includes("test")
                      ? "Marked as test"
                      : flaggingTest
                        ? "Saving..."
                        : "Mark as test"}
                  </PrimaryButton>
                </div>

                <p className="admin-muted" style={{ marginTop: "8px" }}>
                  Rater{" "}
                  <Link
                    href={`/admin/raters/${indivData.rater.rater_id}`}
                    className="admin-inline-link"
                  >
                    {indivData.rater.rater_id}
                  </Link>{" "}
                  · Finished {formatAdminDateTime(indivData.rater.finished_at)}
                  {indivData.rater.flags.length > 0
                    ? ` · Flags: ${indivData.rater.flags.join(", ")}`
                    : ""}
                </p>
              </FormCard>

              <FormCard>
                <h2 className="admin-subheading">Background and final answers</h2>
                <div className="admin-table-scroll">
                  <table className="admin-table">
                    <tbody>
                      <tr>
                        <th scope="row">University</th>
                        <td>
                          {formatOptionLabel(
                            indivData.rater.university,
                            universities,
                            indivData.rater.university_other
                          )}
                        </td>
                      </tr>
                      <tr>
                        <th scope="row">Department</th>
                        <td>
                          {formatOptionLabel(
                            indivData.rater.department,
                            departments,
                            indivData.rater.department_other
                          )}
                        </td>
                      </tr>
                      <tr>
                        <th scope="row">Age</th>
                        <td>
                          {formatOptionLabel(
                            indivData.rater.age_band,
                            resolveQuestionOptions("age_band", universities, departments)
                          )}
                        </td>
                      </tr>
                      <tr>
                        <th scope="row">Level of study</th>
                        <td>
                          {formatOptionLabel(
                            indivData.rater.education_level,
                            resolveQuestionOptions("education_level", universities, departments)
                          )}
                        </td>
                      </tr>
                      <tr>
                        <th scope="row">Bangla literature / poetry</th>
                        <td>
                          {indivData.rater.lit_background === null
                            ? "—"
                            : indivData.rater.lit_background
                              ? `Yes${indivData.rater.lit_description ? `: ${indivData.rater.lit_description}` : ""}`
                              : "No"}
                        </td>
                      </tr>
                      <tr>
                        <th scope="row">Reads Bangla</th>
                        <td>
                          {formatOptionLabel(
                            indivData.rater.bangla_reading,
                            resolveQuestionOptions("bangla_reading", universities, departments)
                          )}
                        </td>
                      </tr>
                      <tr>
                        <th scope="row">Reads poetry (1-5)</th>
                        <td>{indivData.rater.poetry_reading ?? "—"}</td>
                      </tr>
                      <tr>
                        <th scope="row">Writes poems</th>
                        <td>
                          {formatOptionLabel(
                            indivData.rater.poetry_writing,
                            resolveQuestionOptions("poetry_writing", universities, departments)
                          )}
                        </td>
                      </tr>
                      <tr>
                        <th scope="row">Uses AI chatbots</th>
                        <td>
                          {formatOptionLabel(
                            indivData.rater.ai_use,
                            resolveQuestionOptions("ai_use", universities, departments)
                          )}
                        </td>
                      </tr>
                      <tr>
                        <th scope="row">First language</th>
                        <td>
                          {formatOptionLabel(
                            indivData.rater.first_language,
                            resolveQuestionOptions("first_language", universities, departments),
                            indivData.rater.first_language_other
                          )}
                        </td>
                      </tr>
                      <tr>
                        <th scope="row">Gender</th>
                        <td>
                          {formatOptionLabel(
                            indivData.rater.gender,
                            resolveQuestionOptions("gender", universities, departments)
                          )}
                        </td>
                      </tr>
                      <tr>
                        <th scope="row">Taken part before</th>
                        <td>
                          {formatOptionLabel(
                            indivData.rater.participated_before,
                            resolveQuestionOptions(
                              "participated_before",
                              universities,
                              departments
                            )
                          )}
                        </td>
                      </tr>
                      <tr>
                        <th scope="row">Attention check</th>
                        <td>
                          {indivData.rater.attention_passed === null
                            ? "—"
                            : indivData.rater.attention_passed
                              ? "Pass"
                              : "Fail"}
                        </td>
                      </tr>
                      <tr>
                        <th scope="row">Poet familiarity</th>
                        <td>
                          {indivData.rater.poet_familiarity
                            ? Object.entries(indivData.rater.poet_familiarity)
                                .map(([p, s]) => `${p}: ${s}`)
                                .join(" · ")
                            : "—"}
                        </td>
                      </tr>
                      <tr>
                        <th scope="row">What helped decide</th>
                        <td>{indivData.rater.decision_reason?.trim() || "—"}</td>
                      </tr>
                      <tr>
                        <th scope="row">Other comments</th>
                        <td>{indivData.rater.comment?.trim() || "—"}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </FormCard>

              <FormCard>
                <h2 className="admin-subheading">
                  Responses ({indivData.responses.length})
                </h2>
                <div className="admin-table-scroll">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th scope="col">Order</th>
                        <th scope="col">Pair</th>
                        <th scope="col">LLM</th>
                        <th scope="col">AI pos</th>
                        <th scope="col">Stars A / B</th>
                        <th scope="col">Pref</th>
                        <th scope="col">Guess</th>
                        <th scope="col">Conf</th>
                        <th scope="col">Knew</th>
                        <th scope="col">Time (s)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {indivData.responses.map((resp) => (
                        <tr key={resp.response_id}>
                          <td>{resp.display_order}</td>
                          <td>
                            {resp.pair_id}
                            {resp.is_attention_check ? " (Attn)" : ""}
                          </td>
                          <td>{resp.llm ?? "—"}</td>
                          <td>{resp.ai_position ?? "—"}</td>
                          <td>
                            {resp.stars_A} / {resp.stars_B}
                          </td>
                          <td>{resp.preferred}</td>
                          <td>{resp.human_guess}</td>
                          <td>{resp.confidence}</td>
                          <td>{resp.familiar_with}</td>
                          <td>{resp.time_on_pair_s.toFixed(1)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </FormCard>
            </>
          )}
        </div>
      )}

      <ConfirmDialog
        open={confirmOpen}
        title={data.study_open ? "Close study" : "Open study"}
        message={
          data.study_open
            ? "Closing the study immediately prevents new and returning participants from entering. Are you sure?"
            : "Opening the study allows participants to start and submit responses. Continue?"
        }
        confirmLabel={data.study_open ? "Close study" : "Open study"}
        danger={data.study_open}
        busy={toggling}
        onConfirm={() => void handleConfirmStudyOpen()}
        onCancel={() => setConfirmOpen(false)}
      />
    </>
  );
}
