"use client";

export interface RadioOption {
  value: string;
  label: string;
}

export function RadioGroup({
  name,
  options,
  value,
  onChange,
  required = false,
}: {
  name: string;
  options: readonly RadioOption[];
  value: string | null;
  onChange: (value: string) => void;
  required?: boolean;
}) {
  return (
    <div className="choice-list">
      {options.map((opt) => {
        const id = `${name}-${opt.value}`;
        return (
          <label key={opt.value} htmlFor={id} className="choice-row">
            <input
              id={id}
              type="radio"
              name={name}
              value={opt.value}
              checked={value === opt.value}
              onChange={() => onChange(opt.value)}
              required={required}
            />
            <span className="choice-row__label">{opt.label}</span>
          </label>
        );
      })}
    </div>
  );
}
