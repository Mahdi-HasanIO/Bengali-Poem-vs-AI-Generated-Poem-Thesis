"use client";

const STAR_MEANINGS: Record<number, string> = {
  1: "1 Very weak",
  2: "2 Weak",
  3: "3 Average",
  4: "4 Good",
  5: "5 Very good",
};

export function StarRating({
  value,
  onChange,
}: {
  value: number | null;
  onChange: (rating: number) => void;
}) {
  return (
    <div>
      <div className="star-rating">
        {[1, 2, 3, 4, 5].map((num) => {
          const selected = value === num;
          const label = num === 1 ? "1 star" : `${num} stars`;
          return (
            <button
              key={num}
              type="button"
              className="star-btn"
              aria-label={label}
              aria-pressed={selected}
              onClick={() => onChange(num)}
            >
              <svg
                className="star-btn__icon"
                viewBox="0 0 24 24"
                fill={selected ? "currentColor" : "none"}
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
              </svg>
              <span>{num}</span>
            </button>
          );
        })}
      </div>
      <p className="star-meaning" aria-live="polite">
        {value !== null ? STAR_MEANINGS[value] : ""}
      </p>
    </div>
  );
}
