"use client";

export function LinearScale({
  name,
  value,
  onChange,
  lowLabel,
  highLabel,
  required = false,
}: {
  name: string;
  value: number | null;
  onChange: (val: number) => void;
  lowLabel: string;
  highLabel: string;
  required?: boolean;
}) {
  return (
    <div className="linear-scale">
      <div className="linear-scale__options">
        {[1, 2, 3, 4, 5].map((num) => {
          const id = `${name}-${num}`;
          return (
            <label key={num} htmlFor={id} className="linear-scale__item">
              <span>{num}</span>
              <input
                id={id}
                type="radio"
                name={name}
                value={String(num)}
                checked={value === num}
                onChange={() => onChange(num)}
                required={required}
              />
            </label>
          );
        })}
      </div>
      <div className="linear-scale__labels">
        <span>1 = {lowLabel}</span>
        <span>5 = {highLabel}</span>
      </div>
    </div>
  );
}
