"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FormCard } from "@/components/form";
import { formatAdminDateTime } from "@/lib/format";

interface ResponseRow {
  response_id: string;
  rater_id: string;
  pair_id: string;
  poem_id: string;
  llm: string | null;
  llm_type: string | null;
  poet: string | null;
  page_type: number | null;
  display_order: number;
  ai_position: string | null;
  is_attention_check: boolean;
  stars_A: number;
  stars_B: number;
  preferred: string;
  human_guess: string;
  confidence: number;
  familiar_with: string;
  shown_at: string | null;
  first_answer_at: string | null;
  submitted_at: string | null;
  time_on_pair_s: number;
  time_to_first_answer_s: number;
  active_time_s: number;
  tab_hidden_count: number;
  hidden_time_s: number;
  answer_changes: number;
}

export function ResponsesClient() {
  const [llmType, setLlmType] = useState("");
  const [pageType, setPageType] = useState("");
  const [attention, setAttention] = useState("");

  const [cursorStack, setCursorStack] = useState<Array<string | null>>([null]);
  const [pageIdx, setPageIdx] = useState(0);
  const [items, setItems] = useState<ResponseRow[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const currentCursor = cursorStack[pageIdx] ?? null;

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams();
    if (currentCursor) params.set("cursor", currentCursor);
    if (llmType) params.set("llm_type", llmType);
    if (pageType) params.set("page_type", pageType);
    if (attention) params.set("attention", attention);

    fetch(`/api/admin/responses?${params.toString()}`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (await res.json()) as {
          items: ResponseRow[];
          next_cursor: string | null;
          has_more: boolean;
        };
      })
      .then((json) => {
        if (!active) return;
        setItems(json.items);
        setNextCursor(json.next_cursor);
        setHasMore(json.has_more);
        setError(null);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load responses.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [currentCursor, llmType, pageType, attention]);

  function resetPagination() {
    setLoading(true);
    setCursorStack([null]);
    setPageIdx(0);
  }

  return (
    <>
      <FormCard accentTop>
        <h1 className="admin-heading">Responses</h1>
        <div className="admin-controls-row" style={{ marginTop: "12px" }}>
          <div className="admin-control-group">
            <label htmlFor="resp-llm-type" className="admin-control-label">
              LLM type
            </label>
            <span className="field-underline-wrap">
              <select
                id="resp-llm-type"
                className="select-input"
                value={llmType}
                onChange={(e) => {
                  setLlmType(e.target.value);
                  resetPagination();
                }}
              >
                <option value="">All types</option>
                <option value="Bangla-specific">Bangla-specific</option>
                <option value="Multilingual">Multilingual</option>
              </select>
            </span>
          </div>

          <div className="admin-control-group">
            <label htmlFor="resp-page-type" className="admin-control-label">
              Page type
            </label>
            <span className="field-underline-wrap">
              <select
                id="resp-page-type"
                className="select-input"
                value={pageType}
                onChange={(e) => {
                  setPageType(e.target.value);
                  resetPagination();
                }}
              >
                <option value="">All pages</option>
                <option value="1">Page 1</option>
                <option value="2">Page 2</option>
              </select>
            </span>
          </div>

          <div className="admin-control-group">
            <label htmlFor="resp-attention" className="admin-control-label">
              Attention check
            </label>
            <span className="field-underline-wrap">
              <select
                id="resp-attention"
                className="select-input"
                value={attention}
                onChange={(e) => {
                  setAttention(e.target.value);
                  resetPagination();
                }}
              >
                <option value="">All rows</option>
                <option value="false">Study pairs only</option>
                <option value="true">Attention check only</option>
              </select>
            </span>
          </div>
        </div>
      </FormCard>

      <FormCard>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        {loading ? (
          <p className="admin-muted">Loading responses...</p>
        ) : items.length === 0 ? (
          <p className="admin-muted">No responses match these filters.</p>
        ) : (
          <div className="admin-table-scroll">
            <table className="admin-table">
              <thead>
                <tr>
                  <th scope="col">ID</th>
                  <th scope="col">Rater</th>
                  <th scope="col">Pair</th>
                  <th scope="col">Poem</th>
                  <th scope="col">LLM</th>
                  <th scope="col">Type</th>
                  <th scope="col">Poet</th>
                  <th scope="col">Page</th>
                  <th scope="col">Order</th>
                  <th scope="col">AI</th>
                  <th scope="col">Attn</th>
                  <th scope="col">Stars A</th>
                  <th scope="col">Stars B</th>
                  <th scope="col">Pref</th>
                  <th scope="col">Guess</th>
                  <th scope="col">Conf</th>
                  <th scope="col">Fam</th>
                  <th scope="col">Total s</th>
                  <th scope="col">1st s</th>
                  <th scope="col">Active s</th>
                  <th scope="col">Hidden cnt</th>
                  <th scope="col">Hidden s</th>
                  <th scope="col">Changes</th>
                  <th scope="col">Submitted</th>
                </tr>
              </thead>
              <tbody>
                {items.map((r) => (
                  <tr key={r.response_id}>
                    <td>{r.response_id}</td>
                    <td>
                      <Link
                        href={`/admin/raters/${r.rater_id}`}
                        className="admin-inline-link"
                      >
                        {r.rater_id}
                      </Link>
                    </td>
                    <td>{r.pair_id}</td>
                    <td>{r.poem_id}</td>
                    <td>{r.llm ?? "—"}</td>
                    <td>{r.llm_type ?? "—"}</td>
                    <td>{r.poet ?? "—"}</td>
                    <td>{r.page_type ?? "—"}</td>
                    <td>{r.display_order}</td>
                    <td>{r.ai_position ?? "—"}</td>
                    <td>{r.is_attention_check ? "Yes" : "No"}</td>
                    <td>{r.stars_A}</td>
                    <td>{r.stars_B}</td>
                    <td>{r.preferred}</td>
                    <td>{r.human_guess}</td>
                    <td>{r.confidence}</td>
                    <td>{r.familiar_with}</td>
                    <td>{r.time_on_pair_s}</td>
                    <td>{r.time_to_first_answer_s}</td>
                    <td>{r.active_time_s}</td>
                    <td>{r.tab_hidden_count}</td>
                    <td>{r.hidden_time_s}</td>
                    <td>{r.answer_changes}</td>
                    <td>{formatAdminDateTime(r.submitted_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="actions-bar" style={{ marginTop: "16px" }}>
          <button
            type="button"
            className="secondary-button"
            onClick={() => setPageIdx((i) => Math.max(0, i - 1))}
            disabled={pageIdx === 0 || loading}
          >
            Previous
          </button>
          <button
            type="button"
            className="secondary-button"
            onClick={() => {
              if (!hasMore || !nextCursor) return;
              setCursorStack((prev) => {
                const next = prev.slice(0, pageIdx + 1);
                next.push(nextCursor);
                return next;
              });
              setPageIdx((i) => i + 1);
            }}
            disabled={!hasMore || loading}
          >
            Next
          </button>
        </div>
      </FormCard>
    </>
  );
}
