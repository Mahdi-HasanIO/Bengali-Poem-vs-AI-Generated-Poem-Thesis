"use client";

import type { ReactNode } from "react";
import { useEffect } from "react";
import { PrimaryButton } from "@/components/form";

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
  children,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  children?: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !busy) {
        onCancel();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, busy, onCancel]);

  if (!open) return null;

  return (
    <div
      className="confirm-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="confirm-dialog">
        <h2 id="confirm-dialog-title" className="admin-subheading">
          {title}
        </h2>
        <p className="note-text">{message}</p>
        {children}
        <div className="confirm-dialog__actions">
          <button
            type="button"
            className="secondary-button"
            onClick={onCancel}
            disabled={busy}
          >
            Cancel
          </button>
          {danger ? (
            <button
              type="button"
              className="admin-btn-danger"
              onClick={onConfirm}
              disabled={busy}
            >
              {busy ? "Working..." : confirmLabel}
            </button>
          ) : (
            <PrimaryButton onClick={onConfirm} disabled={busy}>
              {busy ? "Working..." : confirmLabel}
            </PrimaryButton>
          )}
        </div>
      </div>
    </div>
  );
}
