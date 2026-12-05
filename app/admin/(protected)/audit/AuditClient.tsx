"use client";

import { useEffect, useState } from "react";
import { FormCard } from "@/components/form";
import { formatAdminDateTime } from "@/lib/format";

interface AuditRow {
  audit_id: string;
  at: string | null;
  email: string;
  action: string;
  detail: string;
}

export function AuditClient() {
  const [cursorStack, setCursorStack] = useState<Array<string | null>>([null]);
  const [pageIdx, setPageIdx] = useState(0);
  const [items, setItems] = useState<AuditRow[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const currentCursor = cursorStack[pageIdx] ?? null;

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams();
    if (currentCursor) params.set("cursor", currentCursor);

    fetch(`/api/admin/audit?${params.toString()}`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (await res.json()) as {
          items: AuditRow[];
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
        if (active) setError(err instanceof Error ? err.message : "Failed to load audit log.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [currentCursor]);

  return (
    <>
      <FormCard accentTop>
        <h1 className="admin-heading">Audit log</h1>
        <p className="admin-muted">Page {pageIdx + 1} (up to 50 per page, newest first)</p>
      </FormCard>

      <FormCard>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        {loading ? (
          <p className="admin-muted">Loading audit log...</p>
        ) : items.length === 0 ? (
          <p className="admin-muted">No audit entries yet.</p>
        ) : (
          <div className="admin-table-scroll">
            <table className="admin-table">
              <thead>
                <tr>
                  <th scope="col">Time</th>
                  <th scope="col">Email</th>
                  <th scope="col">Action</th>
                  <th scope="col">Detail</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.audit_id}>
                    <td>{formatAdminDateTime(item.at)}</td>
                    <td>{item.email}</td>
                    <td>{item.action}</td>
                    <td>{item.detail}</td>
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
