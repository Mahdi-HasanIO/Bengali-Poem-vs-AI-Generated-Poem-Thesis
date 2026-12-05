"use client";

import { useEffect, useState } from "react";
import { FormCard } from "@/components/form";

export function ExportClient() {
  const [inProgressCount, setInProgressCount] = useState<number | null>(null);
  const [excludeTest, setExcludeTest] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/export/status")
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (await res.json()) as { in_progress_count: number };
      })
      .then((json) => {
        if (active) setInProgressCount(json.in_progress_count);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : "Failed to load export status.");
        }
      });
    return () => {
      active = false;
    };
  }, []);

  function buildUrl(
    file: "responses" | "raters" | "assignments" | "coverage",
    group?: "complete" | "partial" | "all"
  ) {
    const params = new URLSearchParams({ file });
    if (group) params.set("group", group);
    if (excludeTest && file !== "coverage") params.set("excludeTest", "1");
    return `/api/admin/export?${params.toString()}`;
  }

  return (
    <>
      <FormCard accentTop>
        <h1 className="admin-heading">Export</h1>
        <p className="note-text" style={{ marginTop: "6px" }}>
          In-progress raters right now:{" "}
          <strong>{inProgressCount === null ? "Loading..." : inProgressCount}</strong>.
          Raters still in progress are not included in Complete or Partial.
        </p>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}

        <label
          htmlFor="exclude-test-checkbox"
          className="choice-row"
          style={{ marginTop: "12px", paddingLeft: 0 }}
        >
          <input
            id="exclude-test-checkbox"
            type="checkbox"
            checked={excludeTest}
            onChange={(e) => setExcludeTest(e.target.checked)}
          />
          <span className="choice-row__label">Exclude raters marked as test</span>
        </label>
      </FormCard>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
          gap: "12px",
        }}
      >
        <FormCard clickable>
          <h2 className="admin-subheading">Complete</h2>
          <p className="admin-muted" style={{ marginBottom: "12px" }}>
            Raters with status = complete (main analysis).
          </p>
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            <a href={buildUrl("responses", "complete")} className="primary-button">
              Download responses
            </a>
            <a href={buildUrl("raters", "complete")} className="secondary-button">
              Download raters
            </a>
          </div>
        </FormCard>

        <FormCard clickable>
          <h2 className="admin-subheading">Partial</h2>
          <p className="admin-muted" style={{ marginBottom: "12px" }}>
            Raters with status = partial (sensitivity analysis).
          </p>
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            <a href={buildUrl("responses", "partial")} className="primary-button">
              Download responses
            </a>
            <a href={buildUrl("raters", "partial")} className="secondary-button">
              Download raters
            </a>
          </div>
        </FormCard>

        <FormCard clickable>
          <h2 className="admin-subheading">Archive</h2>
          <p className="admin-muted" style={{ marginBottom: "12px" }}>
            All raters (raw backup, never edited).
          </p>
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            <a href={buildUrl("responses", "all")} className="primary-button">
              Download responses
            </a>
            <a href={buildUrl("raters", "all")} className="secondary-button">
              Download raters
            </a>
          </div>
        </FormCard>
      </div>

      <FormCard>
        <h2 className="admin-subheading">Assignments and coverage</h2>
        <div className="admin-controls-row">
          <a href={buildUrl("assignments")} className="secondary-button">
            Download assignments
          </a>
          <a href={buildUrl("coverage")} className="secondary-button">
            Download coverage
          </a>
        </div>
      </FormCard>
    </>
  );
}
