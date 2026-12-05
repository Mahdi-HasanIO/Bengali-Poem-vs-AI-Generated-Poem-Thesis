"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormCard } from "@/components/form";

interface RaterRow {
  rater_id: string;
  status: "in_progress" | "complete" | "partial";
  started_at: string | null;
  finished_at: string | null;
  duration_s: number | null;
  device_type: string;
  browser_family: string;
  university: string | null;
  university_other: string | null;
  department: string | null;
  department_other: string | null;
  current_position: number;
  attention_passed: boolean | null;
  flags: string[];
}

function fmtDuration(seconds: number | null): string {
  if (seconds === null) return "—";
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}m ${secs}s`;
}

export function RatersClient() {
  const router = useRouter();
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [cursorStack, setCursorStack] = useState<Array<string | null>>([null]);
  const [pageIdx, setPageIdx] = useState(0);
  const [items, setItems] = useState<RaterRow[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const currentCursor = cursorStack[pageIdx] ?? null;

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams();
    if (currentCursor) params.set("cursor", currentCursor);
    if (statusFilter) params.set("status", statusFilter);

    fetch(`/api/admin/raters?${params.toString()}`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (await res.json()) as {
          items: RaterRow[];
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
        if (active) setError(err instanceof Error ? err.message : "Failed to load raters.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [currentCursor, statusFilter]);

  function handleStatusChange(nextStatus: string) {
    setLoading(true);
    setStatusFilter(nextStatus);
    setCursorStack([null]);
    setPageIdx(0);
  }

  function handleNextPage() {
    if (!hasMore || !nextCursor) return;
    setLoading(true);
    setCursorStack((prev) => {
      const next = prev.slice(0, pageIdx + 1);
      next.push(nextCursor);
      return next;
    });
    setPageIdx((i) => i + 1);
  }

  function handlePrevPage() {
    if (pageIdx === 0) return;
    setLoading(true);
    setPageIdx((i) => i - 1);
  }

  return (
    <>
      <FormCard accentTop>
        <div className="admin-controls-row" style={{ justifyContent: "space-between" }}>
          <div>
            <h1 className="admin-heading">Raters</h1>
            <p className="admin-muted">Page {pageIdx + 1} (up to 50 per page, newest first)</p>
          </div>
          <div className="admin-control-group">
            <label htmlFor="raters-status-filter" className="admin-control-label">
              Status
            </label>
            <select
              id="raters-status-filter"
              className="select-input"
              value={statusFilter}
              onChange={(e) => handleStatusChange(e.target.value)}
            >
              <option value="">All statuses</option>
              <option value="complete">complete</option>
              <option value="in_progress">in_progress</option>
              <option value="partial">partial</option>
            </select>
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
          <p className="admin-muted">Loading raters...</p>
        ) : items.length === 0 ? (
          <p className="admin-muted">No raters found.</p>
        ) : (
          <div className="admin-table-scroll">
            <table className="admin-table">
              <thead>
                <tr>
                  <th scope="col">ID</th>
                  <th scope="col">Status</th>
                  <th scope="col">Started</th>
                  <th scope="col">Finished</th>
                  <th scope="col">Duration</th>
                  <th scope="col">Device</th>
                  <th scope="col">Browser</th>
                  <th scope="col">University</th>
                  <th scope="col">Department</th>
                  <th scope="col">Pos</th>
                  <th scope="col">Attention</th>
                  <th scope="col">Flags</th>
                </tr>
              </thead>
              <tbody>
                {items.map((r) => (
                  <tr
                    key={r.rater_id}
                    data-clickable="true"
                    onClick={() => router.push(`/admin/raters/${r.rater_id}`)}
                  >
                    <td>
                      <Link
                        href={`/admin/raters/${r.rater_id}`}
                        className="admin-inline-link"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {r.rater_id}
                      </Link>
                    </td>
                    <td>{r.status}</td>
                    <td>{r.started_at ? new Date(r.started_at).toLocaleString() : "—"}</td>
                    <td>{r.finished_at ? new Date(r.finished_at).toLocaleString() : "—"}</td>
                    <td>{fmtDuration(r.duration_s)}</td>
                    <td>{r.device_type}</td>
                    <td>{r.browser_family}</td>
                    <td>
                      {r.university === "other" && r.university_other
                        ? `other (${r.university_other})`
                        : r.university ?? "—"}
                    </td>
                    <td>
                      {r.department === "other" && r.department_other
                        ? `other (${r.department_other})`
                        : r.department ?? "—"}
                    </td>
                    <td>{r.current_position}</td>
                    <td>
                      {r.attention_passed === null
                        ? "—"
                        : r.attention_passed
                          ? "Pass"
                          : "Fail"}
                    </td>
                    <td>{r.flags.length > 0 ? r.flags.join(", ") : "—"}</td>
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
            onClick={handlePrevPage}
            disabled={pageIdx === 0 || loading}
          >
            Previous
          </button>
          <button
            type="button"
            className="secondary-button"
            onClick={handleNextPage}
            disabled={!hasMore || loading}
          >
            Next
          </button>
        </div>
      </FormCard>
    </>
  );
}
