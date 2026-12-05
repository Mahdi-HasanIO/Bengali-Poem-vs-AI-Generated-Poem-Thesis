"use client";

import { useId, useState } from "react";
import {
  CHART_PALETTE,
  computePiePercentages,
  computeVerticalBarMetrics,
  type ChartDatum,
} from "@/lib/charts/math";

export function BarChart({
  title,
  data,
  orientation = "vertical",
  lowLabel,
  highLabel,
  maxY,
  compact = false,
  color = CHART_PALETTE[0]!,
}: {
  title: string;
  data: readonly ChartDatum[];
  orientation?: "vertical" | "horizontal";
  lowLabel?: string;
  highLabel?: string;
  maxY?: number;
  compact?: boolean;
  color?: string;
}) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const summaryId = useId();

  const total = data.reduce((acc, d) => acc + Math.max(0, d.value), 0);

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

  if (orientation === "horizontal") {
    const counts = data.map((d) => Math.max(0, d.value));
    const percentages = computePiePercentages(counts);
    const maxVal = Math.max(1, ...counts);
    const activeItem = activeIndex !== null ? data[activeIndex] ?? null : null;
    const summaryText = `${title}: ${data
      .map((d, i) => `${d.label} ${counts[i]} (${percentages[i]}%)`)
      .join(", ")}.`;

    const rowHeight = 32;
    const svgHeight = Math.max(60, data.length * rowHeight + 12);
    const labelWidth = 148;
    const barMaxWidth = 220;
    const svgWidth = 460;

    return (
      <div className="chart-bar-wrap">
        <div className="chart-tooltip-slot" aria-live="polite">
          {activeItem !== null && activeIndex !== null ? (
            <span className="chart-tooltip">
              {activeItem.label}: <strong>{counts[activeIndex]}</strong> (
              {percentages[activeIndex]}%)
            </span>
          ) : (
            <span className="chart-tooltip chart-tooltip--hint">
              Hover or tap a bar for details
            </span>
          )}
        </div>

        <svg
          className="chart-bar-svg"
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          role="img"
          aria-label={title}
          aria-describedby={summaryId}
        >
          {data.map((d, idx) => {
            const count = counts[idx]!;
            const pct = percentages[idx]!;
            const width = maxVal > 0 ? (count / maxVal) * barMaxWidth : 0;
            const y = 8 + idx * rowHeight;
            const truncated =
              d.label.length > 22 ? `${d.label.slice(0, 21)}…` : d.label;

            return (
              <g key={d.label}>
                <text
                  x={labelWidth - 8}
                  y={y + 15}
                  textAnchor="end"
                  className="chart-axis-text"
                >
                  {truncated}
                </text>
                <rect
                  x={labelWidth}
                  y={y + 3}
                  width={width}
                  height={18}
                  rx={3}
                  fill={color}
                  opacity={activeIndex !== null && activeIndex !== idx ? 0.72 : 1}
                  className="chart-bar-horizontal"
                  data-count={count}
                  data-pct={pct}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onMouseLeave={() => setActiveIndex(null)}
                  onClick={() => setActiveIndex((prev) => (prev === idx ? null : idx))}
                />
                <text
                  x={labelWidth + width + 6}
                  y={y + 16}
                  textAnchor="start"
                  className="chart-value-text"
                >
                  {count} ({pct}%)
                </text>
              </g>
            );
          })}
        </svg>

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
              {data.map((d, idx) => (
                <tr key={d.label}>
                  <td>{d.label}</td>
                  <td>{counts[idx]}</td>
                  <td>{percentages[idx]}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // Vertical bar chart
  const svgWidth = compact ? 240 : 360;
  const svgHeight = compact ? 145 : 190;
  const marginLeft = compact ? 32 : 40;
  const marginRight = 14;
  const plotTop = 18;
  const plotBottom = svgHeight - 28;
  const plotHeight = plotBottom - plotTop;
  const plotWidth = svgWidth - marginLeft - marginRight;

  const { maxY: resolvedMaxY, ticks, bars } = computeVerticalBarMetrics(
    data,
    plotTop,
    plotHeight,
    maxY
  );
  const slotWidth = bars.length > 0 ? plotWidth / bars.length : plotWidth;
  const barWidth = Math.min(compact ? 28 : 42, Math.max(16, slotWidth * 0.56));
  const activeBar = activeIndex !== null ? bars[activeIndex] ?? null : null;
  const summaryText = `${title}: ${bars
    .map((b) => `${b.label}: ${b.value} (${b.percentage}%)`)
    .join(", ")}.`;

  return (
    <div className="chart-bar-wrap">
      <div className="chart-tooltip-slot" aria-live="polite">
        {activeBar ? (
          <span className="chart-tooltip">
            {activeBar.label}: <strong>{activeBar.value}</strong> ({activeBar.percentage}%)
          </span>
        ) : (
          <span className="chart-tooltip chart-tooltip--hint">
            Hover or tap a bar for details
          </span>
        )}
      </div>

      <svg
        className="chart-bar-svg"
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        role="img"
        aria-label={title}
        aria-describedby={summaryId}
      >
        {/* Horizontal gridlines + Y ticks */}
        {ticks.map((tick) => {
          const tickY =
            resolvedMaxY > 0
              ? plotTop + plotHeight - (tick / resolvedMaxY) * plotHeight
              : plotBottom;
          return (
            <g key={tick}>
              <line
                x1={marginLeft}
                y1={tickY}
                x2={svgWidth - marginRight}
                y2={tickY}
                stroke={tick === 0 ? "#bdc1c6" : "#eceff1"}
                strokeWidth={1}
              />
              <text
                x={marginLeft - 6}
                y={tickY + 4}
                textAnchor="end"
                className="chart-axis-text"
              >
                {tick}
              </text>
            </g>
          );
        })}

        {/* Vertical bars */}
        {bars.map((bar, idx) => {
          const x = marginLeft + idx * slotWidth + (slotWidth - barWidth) / 2;
          const labelX = x + barWidth / 2;
          return (
            <g key={bar.label}>
              <rect
                x={x}
                y={bar.y}
                width={barWidth}
                height={bar.height}
                rx={2}
                fill={color}
                opacity={activeIndex !== null && activeIndex !== idx ? 0.72 : 1}
                className="chart-bar-vertical"
                data-count={bar.value}
                data-pct={bar.percentage}
                onMouseEnter={() => setActiveIndex(idx)}
                onMouseLeave={() => setActiveIndex(null)}
                onClick={() => setActiveIndex((prev) => (prev === idx ? null : idx))}
              />
              {bar.value > 0 && (
                <text
                  x={labelX}
                  y={Math.max(11, bar.y - 4)}
                  textAnchor="middle"
                  className="chart-value-text"
                >
                  {bar.value}
                </text>
              )}
              <text
                x={labelX}
                y={plotBottom + 16}
                textAnchor="middle"
                className="chart-axis-text"
              >
                {bar.label}
              </text>
            </g>
          );
        })}
      </svg>

      {(lowLabel || highLabel) && (
        <div className="chart-scale-labels">
          <span>{lowLabel ? `1 = ${lowLabel}` : ""}</span>
          <span>{highLabel ? `5 = ${highLabel}` : ""}</span>
        </div>
      )}

      <p id={summaryId} className="sr-only">
        {summaryText}
      </p>
      <div className="sr-only">
        <table>
          <caption>{title}</caption>
          <thead>
            <tr>
              <th scope="col">Value</th>
              <th scope="col">Count</th>
              <th scope="col">Percentage</th>
            </tr>
          </thead>
          <tbody>
            {bars.map((b) => (
              <tr key={b.label}>
                <td>{b.label}</td>
                <td>{b.value}</td>
                <td>{b.percentage}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
