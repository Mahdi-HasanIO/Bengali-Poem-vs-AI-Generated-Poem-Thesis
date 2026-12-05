import type { ReactNode } from "react";
import { FormCard } from "./FormCard";

export function QuestionCard({
  title,
  required = false,
  asFieldset = false,
  fieldId,
  hint,
  hintId,
  error,
  errorId,
  children,
}: {
  title: string;
  required?: boolean;
  asFieldset?: boolean;
  fieldId?: string;
  hint?: string;
  hintId?: string;
  error?: string | null;
  errorId?: string;
  children: ReactNode;
}) {
  const describedBy = [hint && hintId ? hintId : null, error && errorId ? errorId : null]
    .filter(Boolean)
    .join(" ") || undefined;

  if (asFieldset) {
    return (
      <FormCard>
        <fieldset className="question-fieldset" aria-describedby={describedBy}>
          <legend className="question-title">
            {title}
            {required && (
              <span className="required-mark" aria-hidden="true">
                *
              </span>
            )}
          </legend>
          {children}
          {hint && (
            <p id={hintId} className="field-hint">
              {hint}
            </p>
          )}
          {error && (
            <p id={errorId} className="field-error" role="alert">
              {error}
            </p>
          )}
        </fieldset>
      </FormCard>
    );
  }

  return (
    <FormCard>
      <label htmlFor={fieldId} className="question-title">
        {title}
        {required && (
          <span className="required-mark" aria-hidden="true">
            *
          </span>
        )}
      </label>
      {children}
      {hint && (
        <p id={hintId} className="field-hint">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="field-error" role="alert">
          {error}
        </p>
      )}
    </FormCard>
  );
}
