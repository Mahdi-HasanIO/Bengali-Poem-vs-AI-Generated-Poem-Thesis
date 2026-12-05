import { FormCard } from "./FormCard";

export function HeaderCard({
  title,
  descriptions = [],
  meta,
  showRequiredNote = false,
}: {
  title: string;
  descriptions?: readonly string[];
  meta?: string;
  showRequiredNote?: boolean;
}) {
  return (
    <FormCard accentTop>
      <h1 className="header-card__title">{title}</h1>
      {meta && <p className="header-card__meta">{meta}</p>}
      {descriptions.map((line, i) => (
        <p key={i} className="header-card__desc">
          {line}
        </p>
      ))}
      {showRequiredNote && <p className="header-card__required">* Required</p>}
    </FormCard>
  );
}
