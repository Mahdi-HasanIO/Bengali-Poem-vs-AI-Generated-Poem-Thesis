import type { FormOption } from "@/lib/data/schemas";

/**
 * Formats an ISO timestamp as "5 Dec 2026, 3:23 PM" (unambiguous day-month-year).
 */
export function formatAdminDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const datePart = d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const timePart = d.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
  return `${datePart}, ${timePart}`;
}

export function formatAdminOptionLabel(
  code: string | null | undefined,
  options: readonly FormOption[],
  otherText?: string | null
): string {
  if (!code) return "—";
  const match = options.find((o) => o.code === code);
  const label = match?.label ?? code;
  if (code === "other" && otherText && otherText.trim().length > 0) {
    return `${label}: ${otherText.trim()}`;
  }
  return label;
}
