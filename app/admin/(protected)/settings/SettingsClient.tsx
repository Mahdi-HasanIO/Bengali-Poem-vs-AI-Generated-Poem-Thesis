"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { FormCard, PrimaryButton } from "@/components/form";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog";

interface StudyConfigView {
  study_open: boolean;
  data_is_demo: boolean;
  consent_version: string;
  data_version: string;
  pairs_page1: number;
  pairs_page2: number;
  page1_per_type: number;
  per_type_total: number;
  cap_per_pair: number;
  max_per_llm: number;
  reservation_hours: number;
  id_min_length: number;
  id_max_length: number;
  attention_rule: string;
  targets: { minimum: number; target: number; maximum: number };
  updated_at: string | null;
}

export function SettingsClient() {
  const router = useRouter();
  const [config, setConfig] = useState<StudyConfigView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [expiring, setExpiring] = useState(false);
  const [expiryMessage, setExpiryMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/settings")
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (await res.json()) as { config: StudyConfigView };
      })
      .then((json) => {
        if (active) setConfig(json.config);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load settings.");
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleConfirmToggle() {
    if (!config || toggling) return;
    setToggling(true);
    setError(null);
    try {
      const nextOpen = !config.study_open;
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ study_open: nextOpen }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as { config: StudyConfigView };
      setConfig(json.config);
      setConfirmOpen(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update study_open.");
    } finally {
      setToggling(false);
    }
  }

  async function handleRunExpiry() {
    if (expiring) return;
    setExpiring(true);
    setExpiryMessage(null);
    setError(null);
    try {
      const res = await fetch("/api/admin/expire", { method: "POST" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as { released: number };
      setExpiryMessage(`Expiry check complete. Released ${json.released} expired sessions.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run expiry check.");
    } finally {
      setExpiring(false);
    }
  }

  if (!config && !error) {
    return (
      <FormCard>
        <h1 className="admin-heading">Settings</h1>
        <p className="admin-muted">Loading settings...</p>
      </FormCard>
    );
  }

  const rows: Array<[string, string]> = config
    ? [
        ["study_open", String(config.study_open)],
        ["data_is_demo", String(config.data_is_demo)],
        ["consent_version", config.consent_version],
        ["data_version", config.data_version],
        ["pairs_page1 / pairs_page2", `${config.pairs_page1} / ${config.pairs_page2}`],
        ["page1_per_type / per_type_total", `${config.page1_per_type} / ${config.per_type_total}`],
        ["cap_per_pair", String(config.cap_per_pair)],
        ["max_per_llm", String(config.max_per_llm)],
        ["reservation_hours", String(config.reservation_hours)],
        ["id_min_length / id_max_length", `${config.id_min_length} / ${config.id_max_length}`],
        ["attention_rule", config.attention_rule],
        [
          "targets",
          `${config.targets.minimum} / ${config.targets.target} / ${config.targets.maximum}`,
        ],
        [
          "updated_at",
          config.updated_at ? new Date(config.updated_at).toLocaleString() : "—",
        ],
      ]
    : [];

  return (
    <>
      <FormCard accentTop>
        <h1 className="admin-heading">Settings</h1>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}

        {config && (
          <div className="admin-controls-row" style={{ marginTop: "12px" }}>
            <PrimaryButton onClick={() => setConfirmOpen(true)}>
              {config.study_open ? "Close study" : "Open study"}
            </PrimaryButton>
            <button
              type="button"
              className="secondary-button"
              onClick={handleRunExpiry}
              disabled={expiring}
            >
              {expiring ? "Checking..." : "Run expiry check now"}
            </button>
          </div>
        )}
        {expiryMessage && (
          <p className="note-text" style={{ marginTop: "10px" }} role="status">
            {expiryMessage}
          </p>
        )}
      </FormCard>

      {config && (
        <FormCard>
          <h2 className="admin-subheading">Current configuration</h2>
          <div className="admin-table-scroll">
            <table className="admin-table">
              <thead>
                <tr>
                  <th scope="col">Setting</th>
                  <th scope="col">Value</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(([key, val]) => (
                  <tr key={key}>
                    <th scope="row">{key}</th>
                    <td>{val}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </FormCard>
      )}

      {config && (
        <ConfirmDialog
          open={confirmOpen}
          title={config.study_open ? "Close study" : "Open study"}
          message={
            config.study_open
              ? "Closing the study immediately prevents new and returning participants from entering. Are you sure?"
              : "Opening the study allows participants to start and submit responses. Continue?"
          }
          confirmLabel={config.study_open ? "Close study" : "Open study"}
          danger={config.study_open}
          busy={toggling}
          onConfirm={() => void handleConfirmToggle()}
          onCancel={() => setConfirmOpen(false)}
        />
      )}
    </>
  );
}
