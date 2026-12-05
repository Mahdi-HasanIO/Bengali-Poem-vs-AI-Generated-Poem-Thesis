"use client";

import { useEffect, useState } from "react";
import { FormCard } from "@/components/form";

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
  updated_at: string | null;
}

function fmtNum(val: number | null, digits = 2): string {
  if (val === null || !Number.isFinite(val)) return "—";
  return val.toFixed(digits);
}

function fmtPct(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return "—";
  return `${(val * 100).toFixed(1)}%`;
}

export function OverviewClient() {
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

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
    return (
      <FormCard>
        <h1 className="admin-heading">Overview</h1>
        <p className="admin-muted">Loading overview...</p>
      </FormCard>
    );
  }

  const { counts, targets, by_llm_type_preview: preview } = data;
  const maxTarget = Math.max(1, targets.maximum);
  const fillPct = Math.min(100, (counts.complete / maxTarget) * 100);
  const minMarkerPct = (targets.minimum / maxTarget) * 100;
  const targetMarkerPct = (targets.target / maxTarget) * 100;

  return (
    <>
      <FormCard accentTop>
        <h1 className="admin-heading">Overview</h1>
        <p className="admin-muted">
          Consent {data.consent_version} · Data {data.data_version}
          {data.updated_at ? ` · Updated ${new Date(data.updated_at).toLocaleString()}` : ""}
        </p>
      </FormCard>

      <div className="admin-stats-grid">
        <FormCard className="admin-stat-card">
          <span className="admin-stat-label">Complete</span>
          <span className="admin-stat-value">{counts.complete}</span>
        </FormCard>
        <FormCard className="admin-stat-card">
          <span className="admin-stat-label">In progress</span>
          <span className="admin-stat-value">{counts.in_progress}</span>
        </FormCard>
        <FormCard className="admin-stat-card">
          <span className="admin-stat-label">Partial</span>
          <span className="admin-stat-value">{counts.partial}</span>
        </FormCard>
        <FormCard className="admin-stat-card">
          <span className="admin-stat-label">Attention failed</span>
          <span className="admin-stat-value">{counts.attention_failed}</span>
        </FormCard>
        <FormCard className="admin-stat-card">
          <span className="admin-stat-label">Flagged taken part before</span>
          <span className="admin-stat-value">{counts.flagged_participated_before}</span>
        </FormCard>
        <FormCard className="admin-stat-card">
          <span className="admin-stat-label">Blocked duplicate IDs</span>
          <span className="admin-stat-value">{counts.blocked_duplicate_id}</span>
        </FormCard>
      </div>

      <FormCard>
        <h2 className="admin-subheading">
          Progress toward targets ({counts.complete} / {targets.maximum} complete)
        </h2>
        <div className="admin-progress-wrap">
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
            <span
              className="admin-progress-marker"
              style={{ left: `${minMarkerPct}%` }}
            >
              Min {targets.minimum}
            </span>
            <span
              className="admin-progress-marker"
              style={{ left: `${targetMarkerPct}%` }}
            >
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
      </FormCard>

      <FormCard>
        <h2 className="admin-subheading">By LLM type (Preview, not results)</h2>
        <p className="admin-muted" style={{ marginBottom: "12px" }}>
          {preview.note}. Based on {counts.responses_complete} complete and{" "}
          {counts.responses_partial} partial study responses.
        </p>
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
      </FormCard>
    </>
  );
}
