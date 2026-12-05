"use client";

import { useCallback, useEffect, useState } from "react";
import { FormCard, PrimaryButton } from "@/components/form";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import { formatAdminDateTime } from "@/lib/format";

interface AdminItem {
  email: string;
  role: "admin";
  added_by: string;
  added_at: string | null;
  last_login_at: string | null;
}

export function AdminsClient() {
  const [superadminEmail, setSuperadminEmail] = useState<string | null>(null);
  const [admins, setAdmins] = useState<AdminItem[]>([]);
  const [newEmail, setNewEmail] = useState("");
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [removingEmail, setRemovingEmail] = useState<string | null>(null);
  const [removingBusy, setRemovingBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshAdmins = useCallback(async () => {
    const res = await fetch("/api/admin/admins");
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { message?: string } | null;
      throw new Error(body?.message ?? `HTTP ${res.status}`);
    }
    const json = (await res.json()) as {
      superadmin_email: string | null;
      admins: AdminItem[];
    };
    setSuperadminEmail(json.superadmin_email);
    setAdmins(json.admins);
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/admins")
      .then(async (res) => {
        if (!res.ok) {
          const body = (await res.json().catch(() => null)) as { message?: string } | null;
          throw new Error(body?.message ?? `HTTP ${res.status}`);
        }
        return (await res.json()) as {
          superadmin_email: string | null;
          admins: AdminItem[];
        };
      })
      .then((json) => {
        if (!active) return;
        setSuperadminEmail(json.superadmin_email);
        setAdmins(json.admins);
        setError(null);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load admins.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleAddAdmin(e: React.FormEvent) {
    e.preventDefault();
    if (adding || !newEmail.trim()) return;
    setAdding(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/admins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: newEmail.trim() }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { message?: string } | null;
        throw new Error(body?.message ?? `HTTP ${res.status}`);
      }
      setNewEmail("");
      await refreshAdmins();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add admin.");
    } finally {
      setAdding(false);
    }
  }

  async function handleConfirmRemove() {
    if (!removingEmail || removingBusy) return;
    setRemovingBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/admins", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: removingEmail }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { message?: string } | null;
        throw new Error(body?.message ?? `HTTP ${res.status}`);
      }
      setRemovingEmail(null);
      await refreshAdmins();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove admin.");
    } finally {
      setRemovingBusy(false);
    }
  }

  return (
    <>
      <FormCard accentTop>
        <h1 className="admin-heading">Admins</h1>
        <form onSubmit={handleAddAdmin} style={{ marginTop: "12px" }}>
          <div className="admin-controls-row">
            <div className="admin-control-group" style={{ flex: "1 1 260px" }}>
              <label htmlFor="add-admin-email" className="admin-control-label">
                Add admin email
              </label>
              <input
                id="add-admin-email"
                type="email"
                className="text-input"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                maxLength={254}
                placeholder="researcher@example.com"
                required
              />
            </div>
            <PrimaryButton type="submit" disabled={adding}>
              {adding ? "Adding..." : "Add admin"}
            </PrimaryButton>
          </div>
          <p className="field-hint">
            The person must sign in with a Google account that uses this exact email.
          </p>
        </form>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
      </FormCard>

      <FormCard>
        {loading ? (
          <p className="admin-muted">Loading admins...</p>
        ) : (
          <div className="admin-table-scroll">
            <table className="admin-table">
              <thead>
                <tr>
                  <th scope="col">Email</th>
                  <th scope="col">Role</th>
                  <th scope="col">Added</th>
                  <th scope="col">Last login</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {superadminEmail && (
                  <tr>
                    <td>{superadminEmail}</td>
                    <td>Superadmin</td>
                    <td>—</td>
                    <td>—</td>
                    <td>—</td>
                  </tr>
                )}
                {admins.map((a) => (
                  <tr key={a.email}>
                    <td>{a.email}</td>
                    <td>Admin</td>
                    <td>{formatAdminDateTime(a.added_at)}</td>
                    <td>
                      {a.last_login_at
                        ? formatAdminDateTime(a.last_login_at)
                        : "Never"}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="admin-btn-danger"
                        onClick={() => setRemovingEmail(a.email)}
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </FormCard>

      <ConfirmDialog
        open={removingEmail !== null}
        title="Remove admin"
        message={`Remove ${removingEmail ?? ""} from the admin allowlist and revoke their session?`}
        confirmLabel="Remove"
        danger
        busy={removingBusy}
        onConfirm={() => void handleConfirmRemove()}
        onCancel={() => setRemovingEmail(null)}
      />
    </>
  );
}
