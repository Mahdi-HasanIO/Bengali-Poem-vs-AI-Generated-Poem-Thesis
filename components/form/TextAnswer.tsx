"use client";

export function TextAnswer({
  id,
  value,
  onChange,
  multiline = false,
  maxLength = 500,
  placeholder,
  ariaDescribedBy,
  ariaInvalid = false,
  autoComplete = "off",
}: {
  id: string;
  value: string;
  onChange: (val: string) => void;
  multiline?: boolean;
  maxLength?: number;
  placeholder?: string;
  ariaDescribedBy?: string;
  ariaInvalid?: boolean;
  autoComplete?: string;
}) {
  if (multiline) {
    return (
      <span className="field-underline-wrap">
        <textarea
          id={id}
          className="textarea-input"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          maxLength={maxLength}
          placeholder={placeholder}
          aria-describedby={ariaDescribedBy}
          aria-invalid={ariaInvalid}
          rows={3}
        />
      </span>
    );
  }

  return (
    <span className="field-underline-wrap">
      <input
        id={id}
        type="text"
        className="text-input"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={maxLength}
        placeholder={placeholder}
        aria-describedby={ariaDescribedBy}
        aria-invalid={ariaInvalid}
        autoComplete={autoComplete}
      />
    </span>
  );
}
