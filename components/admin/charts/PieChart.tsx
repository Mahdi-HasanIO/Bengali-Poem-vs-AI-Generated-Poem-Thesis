"use client";

import { useId, useState } from "react";
import { computePieGeometry, type ChartDatum } from "@/lib/charts/math";

export function PieChart({
  title,
  data,
  size = 180,
}: {
  title: string;
  data: readonly ChartDatum[];
  size?: number;
}) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const summaryId = useId();
  const cx = 90;
  const cy = 90;
  const radius = 80;

  const { total, slices } = computePieGeometry(data, cx, cy, radius);

  if (total === 0) {
    return (
      <div className="chart-empty" aria-describedby={summaryId}>
        <p className="admin-muted">No responses yet.</p>
        <p id={summaryId} className="sr-only">
          {title}: No responses yet.
        </p>
      </div>
    );
  }

  const activeSlice = activeIndex !== null ? slices[activeIndex] ?? null : null;
  const summaryText = `${title}: ${slices
    .map((s) => `${s.label} ${s.value} (${s.percentage}%)`)
    .join(", ")}.`;

  return (
    <div className="chart-pie-wrap">
      <div className="chart-tooltip-slot" aria-live="polite">
        {activeSlice ? (
          <span className="chart-tooltip">
            {activeSlice.label}: <strong>{activeSlice.value}</strong> ({activeSlice.percentage}
            %)
          </span>
        ) : (
          <span className="chart-tooltip chart-tooltip--hint">
            Hover or tap a slice for details
          </span>
        )}
      </div>

      <div className="chart-pie-layout">
        <svg
          className="chart-pie-svg"
          width={size}
          height={size}
          viewBox="0 0 180 180"
          role="img"
          aria-label={title}
          aria-describedby={summaryId}
        >
          {slices.map((slice, idx) => {
            if (slice.value === 0) return null;
            const isSelected = activeIndex === idx;

            if (slice.isFullCircle) {
              return (
                <circle
                  key={slice.label}
                  cx={cx}
                  cy={cy}
                  r={radius}
                  fill={slice.color}
                  stroke="#ffffff"
                  strokeWidth={2}
                  opacity={activeIndex !== null && !isSelected ? 0.78 : 1}
                  data-count={slice.value}
                  data-pct={slice.percentage}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onMouseLeave={() => setActiveIndex(null)}
                  onClick={() => setActiveIndex((prev) => (prev === idx ? null : idx))}
                />
              );
            }

            return (
              <path
                key={slice.label}
                d={slice.pathData}
                fill={slice.color}
                stroke="#ffffff"
                strokeWidth={2}
                opacity={activeIndex !== null && !isSelected ? 0.78 : 1}
                data-count={slice.value}
                data-pct={slice.percentage}
                onMouseEnter={() => setActiveIndex(idx)}
                onMouseLeave={() => setActiveIndex(null)}
                onClick={() => setActiveIndex((prev) => (prev === idx ? null : idx))}
              />
            );
          })}
        </svg>

        <ul className="chart-legend" aria-label={`${title} legend`}>
          {slices.map((slice, idx) => (
            <li
              key={slice.label}
              className={`chart-legend__item ${
                activeIndex === idx ? "chart-legend__item--active" : ""
              }`}
              onMouseEnter={() => setActiveIndex(idx)}
              onMouseLeave={() => setActiveIndex(null)}
            >
              <span
                className="chart-legend__swatch"
                style={{ backgroundColor: slice.color }}
                aria-hidden="true"
              />
              <span className="chart-legend__label">{slice.label}</span>
              <span className="chart-legend__value">
                {slice.value} ({slice.percentage}%)
              </span>
            </li>
          ))}
        </ul>
      </div>

      <p id={summaryId} className="sr-only">
        {summaryText}
      </p>
      <div className="sr-only">
        <table>
          <caption>{title}</caption>
          <thead>
            <tr>
              <th scope="col">Option</th>
              <th scope="col">Count</th>
              <th scope="col">Percentage</th>
            </tr>
          </thead>
          <tbody>
            {slices.map((s) => (
              <tr key={s.label}>
                <td>{s.label}</td>
                <td>{s.value}</td>
                <td>{s.percentage}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
