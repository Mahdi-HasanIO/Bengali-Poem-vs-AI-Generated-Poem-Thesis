import type { ReactNode } from "react";

export function FormCard({
  children,
  accentTop = false,
  className = "",
}: {
  children: ReactNode;
  accentTop?: boolean;
  className?: string;
}) {
  const classes = [
    "form-card",
    accentTop ? "header-card" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return <section className={classes}>{children}</section>;
}
