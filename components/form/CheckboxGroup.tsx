"use client";

export interface CheckboxOption {
  id: string;
  label: string;
}

export function CheckboxGroup({
  options,
  checked,
  onToggle,
}: {
  options: readonly CheckboxOption[];
  checked: readonly boolean[];
  onToggle: (index: number) => void;
}) {
  return (
    <div className="choice-list">
      {options.map((opt, idx) => (
        <label key={opt.id} htmlFor={opt.id} className="choice-row">
          <input
            id={opt.id}
            type="checkbox"
            checked={Boolean(checked[idx])}
            onChange={() => onToggle(idx)}
          />
          <span className="choice-row__label">{opt.label}</span>
        </label>
      ))}
    </div>
  );
}
