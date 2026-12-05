"use client";

import { Fragment, useEffect, useState } from "react";
import { FormCard } from "@/components/form";

interface CoverageCell {
  pair_id: string;
  poem_id: string;
  poet: string;
  llm: string;
  llm_type: "Bangla-specific" | "Multilingual";
  missing: boolean;
  page1: number;
  total: number;
}

interface CoverageResponse {
  cap_per_pair: number;
  poems: Array<{
    poem_id: string;
    poet: string;
    source_title: string;
    theme_label: string;
  }>;
  models: Array<{
    model_id: string;
    llm_type: "Bangla-specific" | "Multilingual";
    family: string;
  }>;
  cells: CoverageCell[];
  totals: {
    per_llm: Record<string, { page1: number; total: number; present_pairs: number }>;
    per_poet: Record<string, { page1: number; total: number; present_pairs: number }>;
    per_type: Record<string, { page1: number; total: number; present_pairs: number }>;
    pairs_present: number;
    pairs_missing: number;
    pairs_at_zero: number;
    pairs_at_cap: number;
  };
  updated_at: string | null;
}

export function CoverageClient() {
  const [data, setData] = useState<CoverageResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [metric, setMetric] = useState<"total" | "page1">("total");
  const [selectedCell, setSelectedCell] = useState<CoverageCell | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/coverage")
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (await res.json()) as CoverageResponse;
      })
      .then((json) => {
        if (active) setData(json);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load coverage.");
      });
    return () => {
      active = false;
    };
  }, []);

  if (error) {
    return (
      <FormCard>
        <h1 className="admin-heading">Coverage</h1>
        <p className="field-error" role="alert">
          {error}
        </p>
      </FormCard>
    );
  }

  if (!data) {
    return (
      <FormCard>
        <h1 className="admin-heading">Coverage</h1>
        <p className="admin-muted">Loading coverage grid...</p>
      </FormCard>
    );
  }

  const cellMap = new Map<string, CoverageCell>();
  for (const c of data.cells) {
    cellMap.set(`${c.poem_id}_${c.llm}`, c);
  }

  // Group poems by poet preserving order
  const poemsByPoet = new Map<string, CoverageResponse["poems"]>();
  for (const p of data.poems) {
    const list = poemsByPoet.get(p.poet) ?? [];
    list.push(p);
    poemsByPoet.set(p.poet, list);
  }

  const maxLlmTotal = Math.max(
    1,
    ...Object.values(data.totals.per_llm).map((v) =>
      metric === "page1" ? v.page1 : v.total
    )
  );
  const maxPoetTotal = Math.max(
    1,
    ...Object.values(data.totals.per_poet).map((v) =>
      metric === "page1" ? v.page1 : v.total
    )
  );

  return (
    <>
      <FormCard accentTop>
        <div className="admin-controls-row" style={{ justifyContent: "space-between" }}>
          <div>
            <h1 className="admin-heading">Coverage (40 x 10)</h1>
            <p className="admin-muted">
              Present pairs: {data.totals.pairs_present} · Missing: {data.totals.pairs_missing} ·
              At 0 ratings: {data.totals.pairs_at_zero} · At cap ({data.cap_per_pair}):{" "}
              {data.totals.pairs_at_cap}
            </p>
          </div>

          <div className="admin-controls-row">
            <button
              type="button"
              className={metric === "total" ? "primary-button" : "secondary-button"}
              onClick={() => setMetric("total")}
            >
              Show total (0–{data.cap_per_pair})
            </button>
            <button
              type="button"
              className={metric === "page1" ? "primary-button" : "secondary-button"}
              onClick={() => setMetric("page1")}
            >
              Show page-1 counts
            </button>
          </div>
        </div>
      </FormCard>

      <FormCard>
        <p className="admin-muted" style={{ marginBottom: "10px" }} aria-live="polite">
          {selectedCell
            ? `${selectedCell.pair_id}: page1 = ${selectedCell.page1}, total = ${selectedCell.total}${selectedCell.missing ? " (missing)" : ""}`
            : "Hover or tap any cell to inspect pair_id, page-1, and total counts."}
        </p>

        <div className="admin-table-scroll">
          <table className="cov-table">
            <thead>
              <tr>
                <th scope="col">Poem</th>
                {data.models.map((m) => (
                  <th key={m.model_id} scope="col">
                    <div>{m.model_id}</div>
                    <div className="admin-muted" style={{ fontSize: "10px" }}>
                      {m.llm_type === "Bangla-specific" ? "Bangla" : "Multi"}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from(poemsByPoet.entries()).map(([poet, poetPoems]) => (
                <Fragment key={poet}>
                  <tr>
                    <th
                      scope="colgroup"
                      colSpan={data.models.length + 1}
                      style={{
                        textAlign: "left",
                        backgroundColor: "var(--color-bg)",
                        padding: "6px 8px",
                        fontWeight: 500,
                      }}
                    >
                      {poet}
                    </th>
                  </tr>
                  {poetPoems.map((poem) => (
                    <tr key={poem.poem_id}>
                      <th scope="row" title={poem.source_title}>
                        {poem.poem_id}
                      </th>
                      {data.models.map((model) => {
                        const cell = cellMap.get(`${poem.poem_id}_${model.model_id}`)!;
                        const value = metric === "page1" ? cell.page1 : cell.total;
                        const level = Math.min(6, Math.max(0, value));
                        const cls = cell.missing
                          ? "cov-cell-btn cov-cell--missing"
                          : `cov-cell-btn cov-cell--${level}`;
                        const tooltip = cell.missing
                          ? `${cell.pair_id} (missing)`
                          : `${cell.pair_id}: page1=${cell.page1}, total=${cell.total}`;
                        return (
                          <td key={model.model_id} style={{ padding: 0 }}>
                            <button
                              type="button"
                              className={cls}
                              title={tooltip}
                              aria-label={tooltip}
                              onMouseEnter={() => setSelectedCell(cell)}
                              onFocus={() => setSelectedCell(cell)}
                              onClick={() => setSelectedCell(cell)}
                            >
                              {cell.missing ? "—" : value}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </FormCard>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
          gap: "12px",
        }}
      >
        <FormCard>
          <h2 className="admin-subheading">
            Totals per LLM ({metric === "page1" ? "page 1" : "total"})
          </h2>
          <div className="bar-list">
            {data.models.map((m) => {
              const entry = data.totals.per_llm[m.model_id] ?? { page1: 0, total: 0 };
              const val = metric === "page1" ? entry.page1 : entry.total;
              const pct = Math.min(100, (val / maxLlmTotal) * 100);
              return (
                <div key={m.model_id} className="bar-row">
                  <span>{m.model_id}</span>
                  <div className="bar-track">
                    <div className="bar-fill" style={{ width: `${pct}%` }} />
                  </div>
                  <span style={{ textAlign: "right" }}>{val}</span>
                </div>
              );
            })}
          </div>
        </FormCard>

        <FormCard>
          <h2 className="admin-subheading">
            Totals per poet ({metric === "page1" ? "page 1" : "total"})
          </h2>
          <div className="bar-list">
            {Object.entries(data.totals.per_poet).map(([poet, entry]) => {
              const val = metric === "page1" ? entry.page1 : entry.total;
              const pct = Math.min(100, (val / maxPoetTotal) * 100);
              return (
                <div key={poet} className="bar-row">
                  <span>{poet}</span>
                  <div className="bar-track">
                    <div className="bar-fill" style={{ width: `${pct}%` }} />
                  </div>
                  <span style={{ textAlign: "right" }}>{val}</span>
                </div>
              );
            })}
          </div>
        </FormCard>
      </div>
    </>
  );
}
