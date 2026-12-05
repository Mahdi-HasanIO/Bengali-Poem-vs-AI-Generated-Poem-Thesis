import { FormCard } from "./FormCard";

export function PoemCard({
  title,
  text,
}: {
  title: string;
  text: string;
}) {
  return (
    <FormCard>
      <h2 className="poem-card__title">{title}</h2>
      <div className="poem-card__body" lang="bn">
        {text}
      </div>
    </FormCard>
  );
}
