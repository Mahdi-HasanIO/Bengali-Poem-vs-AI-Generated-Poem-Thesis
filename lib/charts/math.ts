export const CHART_PALETTE: readonly string[] = [
  "#3C5A80", // Study slate blue (contrast ~6.9:1 on #fff)
  "#C26A1B", // Muted amber-orange (contrast ~3.7:1 graphical / strong warm contrast)
  "#2B7A78", // Muted cyan-teal (contrast ~5.0:1 on #fff)
  "#7A4E82", // Muted plum purple (contrast ~7.0:1 on #fff)
  "#A63A50", // Muted rose crimson (contrast ~6.1:1 on #fff)
  "#5F6368", // Neutral slate grey (contrast ~5.9:1 on #fff)
];

export interface ChartDatum {
  label: string;
  value: number;
  code?: string;
}

export interface PieSlice {
  label: string;
  value: number;
  percentage: number;
  color: string;
  isFullCircle: boolean;
  pathData: string;
}

/**
 * Largest-remainder (Hamilton) integer percentages summing to 100 when total > 0.
 * Returns all zeros when total === 0.
 */
export function computePiePercentages(counts: readonly number[]): number[] {
  const safe = counts.map((c) => (Number.isFinite(c) && c > 0 ? c : 0));
  const total = safe.reduce((acc, v) => acc + v, 0);
  if (total === 0) {
    return safe.map(() => 0);
  }

  const exact = safe.map((c) => (c / total) * 100);
  const floors = exact.map((e) => Math.floor(e));
  const deficit = 100 - floors.reduce((acc, f) => acc + f, 0);

  const ranked = exact
    .map((e, idx) => ({
      idx,
      count: safe[idx]!,
      remainder: e - floors[idx]!,
    }))
    .filter((item) => item.count > 0)
    .sort((a, b) => b.remainder - a.remainder || b.count - a.count || a.idx - b.idx);

  const out = [...floors];
  for (let i = 0; i < deficit && i < ranked.length; i++) {
    out[ranked[i]!.idx]! += 1;
  }
  return out;
}

function polarToCartesian(cx: number, cy: number, r: number, angleRad: number) {
  return {
    x: cx + r * Math.cos(angleRad),
    y: cy + r * Math.sin(angleRad),
  };
}

function buildSlicePath(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number
): string {
  const start = polarToCartesian(cx, cy, r, startAngle);
  const end = polarToCartesian(cx, cy, r, endAngle);
  const largeArc = endAngle - startAngle > Math.PI ? 1 : 0;
  return [
    `M ${cx.toFixed(3)} ${cy.toFixed(3)}`,
    `L ${start.x.toFixed(3)} ${start.y.toFixed(3)}`,
    `A ${r} ${r} 0 ${largeArc} 1 ${end.x.toFixed(3)} ${end.y.toFixed(3)}`,
    "Z",
  ].join(" ");
}

export function computePieGeometry(
  items: readonly ChartDatum[],
  cx = 90,
  cy = 90,
  radius = 80
): { total: number; slices: PieSlice[] } {
  const counts = items.map((d) => Math.max(0, d.value));
  const total = counts.reduce((acc, v) => acc + v, 0);
  const percentages = computePiePercentages(counts);

  if (total === 0) {
    return {
      total: 0,
      slices: items.map((item, idx) => ({
        label: item.label,
        value: 0,
        percentage: 0,
        color: CHART_PALETTE[idx % CHART_PALETTE.length]!,
        isFullCircle: false,
        pathData: "",
      })),
    };
  }

  let currentAngle = -Math.PI / 2;
  const slices: PieSlice[] = items.map((item, idx) => {
    const val = counts[idx]!;
    const color = CHART_PALETTE[idx % CHART_PALETTE.length]!;
    const pct = percentages[idx]!;

    if (val === 0) {
      return {
        label: item.label,
        value: 0,
        percentage: pct,
        color,
        isFullCircle: false,
        pathData: "",
      };
    }

    if (val === total) {
      return {
        label: item.label,
        value: val,
        percentage: 100,
        color,
        isFullCircle: true,
        pathData: "",
      };
    }

    const sweep = (val / total) * Math.PI * 2;
    const startAngle = currentAngle;
    const endAngle = currentAngle + sweep;
    currentAngle = endAngle;

    return {
      label: item.label,
      value: val,
      percentage: pct,
      color,
      isFullCircle: false,
      pathData: buildSlicePath(cx, cy, radius, startAngle, endAngle),
    };
  });

  return { total, slices };
}

export interface VerticalBarMetric {
  label: string;
  value: number;
  percentage: number;
  height: number;
  y: number;
}

export function computeVerticalBarMetrics(
  items: readonly ChartDatum[],
  plotTop: number,
  plotHeight: number,
  fixedMaxY?: number
): {
  total: number;
  maxY: number;
  ticks: number[];
  bars: VerticalBarMetric[];
} {
  const counts = items.map((d) => Math.max(0, d.value));
  const total = counts.reduce((acc, v) => acc + v, 0);
  const dataMax = counts.reduce((acc, v) => Math.max(acc, v), 0);
  const maxY =
    fixedMaxY !== undefined && fixedMaxY > 0
      ? fixedMaxY
      : dataMax > 0
        ? dataMax
        : 0;
  const percentages = computePiePercentages(counts);

  const ticks: number[] = [];
  if (maxY > 0) {
    const step = Math.max(1, Math.ceil(maxY / 4));
    for (let t = 0; t <= maxY; t += step) {
      ticks.push(t);
    }
    if (ticks[ticks.length - 1] !== maxY) {
      ticks.push(maxY);
    }
  } else {
    ticks.push(0);
  }

  const bars: VerticalBarMetric[] = items.map((item, idx) => {
    const val = counts[idx]!;
    const height = maxY > 0 ? (val / maxY) * plotHeight : 0;
    const y = plotTop + (plotHeight - height);
    return {
      label: item.label,
      value: val,
      percentage: percentages[idx]!,
      height,
      y,
    };
  });

  return { total, maxY, ticks, bars };
}
