import type { ReactNode } from "react";

export function FormCard({
  children,
  accentTop = false,
  clickable = false,
  className = "",
}: {
  children: ReactNode;
  accentTop?: boolean;
  clickable?: boolean;
  className?: string;
}) {
  const classes = [
    "form-card",
    accentTop ? "header-card" : "",
    clickable ? "form-card--clickable" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return <section className={classes}>{children}</section>;
}
