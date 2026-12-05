import type { ReactNode } from "react";
import { FormCard } from "./FormCard";

export function MessageCard({
  title,
  message,
  children,
}: {
  title?: string;
  message: string;
  children?: ReactNode;
}) {
  return (
    <FormCard accentTop>
      {title && <h1 className="header-card__title">{title}</h1>}
      <p className="note-text">{message}</p>
      {children ? <div style={{ marginTop: "16px" }}>{children}</div> : null}
    </FormCard>
  );
}
