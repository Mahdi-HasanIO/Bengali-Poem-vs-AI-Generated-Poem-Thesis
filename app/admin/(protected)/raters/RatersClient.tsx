"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormCard, TextAnswer } from "@/components/form";
import type { AdminRole } from "@/lib/auth/admin";
import type { FormOption } from "@/lib/data/schemas";
import { formatAdminDateTime, formatAdminOptionLabel } from "@/lib/format";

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

export function RatersClient({
  role,
  universities,
  departments,
}: {
  role: AdminRole;
  universities: readonly FormOption[];
  departments: readonly FormOption[];
}) {
  const router = useRouter();
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [cursorStack, setCursorStack] = useState<Array<string | null>>([null]);
  const [pageIdx, setPageIdx] = useState(0);
  const [items, setItems] = useState<RaterRow[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);

  const currentCursor = cursorStack[pageIdx] ?? null;

  const fetchCurrentPage = useCallback(async () => {
    const params = new URLSearchParams();
    if (currentCursor) params.set("cursor", currentCursor);
    if (statusFilter) params.set("status", statusFilter);

    const res = await fetch(`/api/admin/raters?${params.toString()}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = (await res.json()) as {
      items: RaterRow[];
      next_cursor: string | null;
      has_more: boolean;
    };
    setItems(json.items);
    setNextCursor(json.next_cursor);
    setHasMore(json.has_more);
    setSelectedIds([]);
    setError(null);
  }, [currentCursor, statusFilter]);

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
        setSelectedIds([]);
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

  useEffect(() => {
    if (!openMenuId) return;
    function handleClose(e: MouseEvent | KeyboardEvent) {
      if (e instanceof KeyboardEvent && e.key !== "Escape") return;
      setOpenMenuId(null);
    }
    document.addEventListener("click", handleClose);
    document.addEventListener("keydown", handleClose);
    return () => {
      document.removeEventListener("click", handleClose);
      document.removeEventListener("keydown", handleClose);
    };
  }, [openMenuId]);

  function handleStatusChange(nextStatus: string) {
    setLoading(true);
    setStatusFilter(nextStatus);
    setCursorStack([null]);
    setPageIdx(0);
    setSelectedIds([]);
    setOpenMenuId(null);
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

  function toggleRowSelection(raterId: string) {
    setSelectedIds((prev) =>
      prev.includes(raterId) ? prev.filter((id) => id !== raterId) : [...prev, raterId]
    );
  }

  function toggleSelectAll() {
    if (items.length === 0) return;
    if (selectedIds.length === items.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(items.map((r) => r.rater_id));
    }
  }

  async function handleExcludeChange(raterIds: readonly string[], excluded: boolean) {
    if (raterIds.length === 0 || bulkBusy) return;
    setBulkBusy(true);
    setError(null);
    setOpenMenuId(null);
    try {
      const res = await fetch("/api/admin/raters/bulk-exclude", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ raterIds, excluded }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as {
        updated: Array<{ rater_id: string; flags: string[] }>;
      };
      const flagMap = new Map(json.updated.map((u) => [u.rater_id, u.flags]));
      setItems((prev) =>
        prev.map((row) =>
          flagMap.has(row.rater_id) ? { ...row, flags: flagMap.get(row.rater_id)! } : row
        )
      );
      setSelectedIds([]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update rater exclusion."
      );
    } finally {
      setBulkBusy(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTargetId || deleting || deleteConfirmText.trim() !== deleteTargetId) return;
    setDeleting(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/raters/${encodeURIComponent(deleteTargetId)}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm_rater_id: deleteConfirmText.trim() }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { message?: string } | null;
        throw new Error(body?.message || `HTTP ${res.status}`);
      }
      setDeleteTargetId(null);
      setDeleteConfirmText("");
      await fetchCurrentPage();
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete rater.");
    } finally {
      setDeleting(false);
    }
  }

  const allSelected = items.length > 0 && selectedIds.length === items.length;
  const anySelectedExcluded = items.some(
    (r) => selectedIds.includes(r.rater_id) && r.flags.includes("test")
  );
  const anySelectedIncluded = items.some(
    (r) => selectedIds.includes(r.rater_id) && !r.flags.includes("test")
  );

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
            <span className="field-underline-wrap">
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

        {selectedIds.length > 0 && (
          <div className="raters-bulk-bar" role="region" aria-label="Bulk actions">
            <span className="raters-bulk-bar__count">{selectedIds.length} selected</span>
            <div className="admin-controls-row">
              {anySelectedIncluded && (
                <button
                  type="button"
                  className="secondary-button"
                  disabled={bulkBusy}
                  onClick={() => void handleExcludeChange(selectedIds, true)}
                >
                  {bulkBusy ? "Saving..." : "Exclude selected"}
                </button>
              )}
              {anySelectedExcluded && (
                <button
                  type="button"
                  className="secondary-button"
                  disabled={bulkBusy}
                  onClick={() => void handleExcludeChange(selectedIds, false)}
                >
                  {bulkBusy ? "Saving..." : "Restore selected"}
                </button>
              )}
              <button
                type="button"
                className="secondary-button"
                disabled={bulkBusy}
                onClick={() => setSelectedIds([])}
              >
                Clear
              </button>
            </div>
          </div>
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
                  <th scope="col" className="raters-checkbox-col">
                    <input
                      type="checkbox"
                      aria-label="Select all raters on this page"
                      checked={allSelected}
                      onChange={toggleSelectAll}
                    />
                  </th>
                  <th scope="col">ID</th>
                  <th scope="col">Status</th>
                  <th scope="col">Started</th>
                  <th scope="col">Finished</th>
                  <th scope="col">Duration</th>
                  <th scope="col">Device</th>
                  <th scope="col">Browser</th>
                  <th scope="col">University</th>
                  <th scope="col">Department</th>
                  <th scope="col">Progress</th>
                  <th scope="col">Attention</th>
                  <th scope="col">Flags</th>
                  <th scope="col" className="raters-actions-col">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {items.map((r, rowIdx) => {
                  const isExcluded = r.flags.includes("test");
                  const isChecked = selectedIds.includes(r.rater_id);
                  const isMenuOpen = openMenuId === r.rater_id;
                  const openUp = items.length >= 3 && rowIdx >= items.length - 2;
                  return (
                    <tr
                      key={r.rater_id}
                      data-clickable="true"
                      className={isExcluded ? "raters-row--excluded" : undefined}
                      onClick={() => router.push(`/admin/raters/${r.rater_id}`)}
                    >
                      <td
                        className="raters-checkbox-col"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          aria-label={`Select rater ${r.rater_id}`}
                          checked={isChecked}
                          onChange={() => toggleRowSelection(r.rater_id)}
                        />
                      </td>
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
                      <td>{formatAdminDateTime(r.started_at)}</td>
                      <td>{formatAdminDateTime(r.finished_at)}</td>
                      <td>{fmtDuration(r.duration_s)}</td>
                      <td>{r.device_type}</td>
                      <td>{r.browser_family}</td>
                      <td>
                        {formatAdminOptionLabel(
                          r.university,
                          universities,
                          r.university_other
                        )}
                      </td>
                      <td>
                        {formatAdminOptionLabel(
                          r.department,
                          departments,
                          r.department_other
                        )}
                      </td>
                      <td>{`${r.current_position}/14`}</td>
                      <td>
                        {r.attention_passed === null
                          ? "—"
                          : r.attention_passed
                            ? "Pass"
                            : "Fail"}
                      </td>
                      <td>
                        {r.flags.length === 0 ? (
                          "—"
                        ) : (
                          <span>
                            {r.flags
                              .map((f) => (f === "test" ? "Excluded (test)" : f))
                              .join(", ")}
                          </span>
                        )}
                      </td>
                      <td
                        className="raters-actions-col"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="row-actions-wrap">
                          <button
                            type="button"
                            className="row-actions-btn"
                            aria-label={`Actions for ${r.rater_id}`}
                            aria-haspopup="menu"
                            aria-expanded={isMenuOpen}
                            onClick={(e) => {
                              e.stopPropagation();
                              setOpenMenuId((prev) =>
                                prev === r.rater_id ? null : r.rater_id
                              );
                            }}
                          >
                            ⋯
                          </button>

                          {isMenuOpen && (
                            <div
                              className={`row-actions-menu${openUp ? " row-actions-menu--up" : ""}`}
                              role="menu"
                              aria-label={`Actions for ${r.rater_id}`}
                            >
                              <button
                                type="button"
                                role="menuitem"
                                className="row-actions-menu__item"
                                onClick={() =>
                                  void handleExcludeChange([r.rater_id], !isExcluded)
                                }
                              >
                                {isExcluded ? "Restore" : "Exclude"}
                              </button>
                              {role === "superadmin" && (
                                <button
                                  type="button"
                                  role="menuitem"
                                  className="row-actions-menu__item row-actions-menu__item--danger"
                                  onClick={() => {
                                    setOpenMenuId(null);
                                    setDeleteTargetId(r.rater_id);
                                    setDeleteConfirmText("");
                                  }}
                                >
                                  Delete permanently
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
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

      {deleteTargetId && (
        <div
          className="confirm-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-rater-title"
          aria-describedby="delete-rater-desc"
        >
          <div className="confirm-dialog">
            <h2 id="delete-rater-title" className="admin-heading">
              Delete rater permanently
            </h2>
            <p id="delete-rater-desc" className="note-text">
              This permanently removes <strong>{deleteTargetId}</strong> and all of their
              responses, updates coverage and summary counters, and cannot be undone.
            </p>
            <div style={{ marginTop: "12px" }}>
              <label htmlFor="delete-rater-confirm-input" className="admin-control-label">
                Type <strong>{deleteTargetId}</strong> to confirm
              </label>
              <div style={{ marginTop: "6px" }}>
                <TextAnswer
                  id="delete-rater-confirm-input"
                  value={deleteConfirmText}
                  onChange={setDeleteConfirmText}
                  maxLength={32}
                  placeholder={deleteTargetId}
                />
              </div>
            </div>
            <div className="confirm-dialog__actions">
              <button
                type="button"
                className="secondary-button"
                onClick={() => {
                  setDeleteTargetId(null);
                  setDeleteConfirmText("");
                }}
                disabled={deleting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="admin-btn-danger"
                disabled={deleting || deleteConfirmText.trim() !== deleteTargetId}
                onClick={() => void handleConfirmDelete()}
              >
                {deleting ? "Deleting..." : "Delete permanently"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
