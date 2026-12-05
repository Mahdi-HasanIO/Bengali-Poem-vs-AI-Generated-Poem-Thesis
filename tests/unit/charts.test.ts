import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BarChart, PieChart } from "@/components/admin/charts";
import {
  computePiePercentages,
  computeVerticalBarMetrics,
} from "@/lib/charts/math";

describe("chart math and SVG components", () => {
  it("rounds pie percentages via largest-remainder so non-zero totals sum to 100", () => {
    expect(computePiePercentages([1, 1, 1])).toEqual([34, 33, 33]);
    expect(computePiePercentages([1, 1, 1]).reduce((a, b) => a + b, 0)).toBe(100);

    const six = computePiePercentages([1, 2, 3, 4, 5, 6]);
    expect(six.reduce((a, b) => a + b, 0)).toBe(100);

    expect(computePiePercentages([7, 0, 0])).toEqual([100, 0, 0]);
    expect(computePiePercentages([0, 0, 0])).toEqual([0, 0, 0]);
  });

  it("renders PieChart with slices, 100%-summing legend, and text summary", () => {
    const html = renderToStaticMarkup(
      createElement(PieChart, {
        title: "Your age",
        data: [
          { label: "18-20", value: 1 },
          { label: "21-23", value: 1 },
          { label: "24-26", value: 1 },
        ],
      })
    );
    expect(html).toContain("<svg");
    expect(html).toContain("<path");
    expect(html).toContain("34%");
    expect(html).toContain("33%");
    expect(html).toContain("class=\"sr-only\"");
    expect(html).toContain("Your age: 18-20 1 (34%), 21-23 1 (33%), 24-26 1 (33%).");
  });

  it("renders PieChart single-option as a full circle and all-zero as 'No responses yet.'", () => {
    const singleHtml = renderToStaticMarkup(
      createElement(PieChart, {
        title: "First language",
        data: [
          { label: "Bangla", value: 12 },
          { label: "Other", value: 0 },
        ],
      })
    );
    expect(singleHtml).toContain("<circle");
    expect(singleHtml).toContain("12 (100%)");
    expect(singleHtml).toContain("First language: Bangla 12 (100%), Other 0 (0%).");

    const zeroHtml = renderToStaticMarkup(
      createElement(PieChart, {
        title: "Empty pie",
        data: [
          { label: "A", value: 0 },
          { label: "B", value: 0 },
        ],
      })
    );
    expect(zeroHtml).toContain("No responses yet.");
    expect(zeroHtml).not.toContain("<svg");
    expect(zeroHtml).toContain("Empty pie: No responses yet.");
  });

  it("computes exact vertical bar heights and renders scale BarChart with end labels and summary", () => {
    const metrics = computeVerticalBarMetrics(
      [
        { label: "1", value: 0 },
        { label: "2", value: 2 },
        { label: "3", value: 4 },
        { label: "4", value: 8 },
        { label: "5", value: 4 },
      ],
      18,
      144
    );
    expect(metrics.maxY).toBe(8);
    expect(metrics.bars.map((b) => b.height)).toEqual([0, 36, 72, 144, 72]);

    const html = renderToStaticMarkup(
      createElement(BarChart, {
        title: "Poetry reading",
        data: [
          { label: "1", value: 0 },
          { label: "2", value: 2 },
          { label: "3", value: 4 },
          { label: "4", value: 8 },
          { label: "5", value: 4 },
        ],
        lowLabel: "Never",
        highLabel: "Very often",
      })
    );
    expect(html).toContain("<svg");
    expect(html).toContain('height="144"');
    expect(html).toContain('height="72"');
    expect(html).toContain('height="36"');
    expect(html).toContain("1 = Never");
    expect(html).toContain("5 = Very often");
    expect(html).toContain("Poetry reading: 1: 0 (0%)");
  });

  it("handles shared maxY, single-option, horizontal, and all-zero BarChart cases", () => {
    const sharedMetrics = computeVerticalBarMetrics(
      [
        { label: "1", value: 5 },
        { label: "2", value: 0 },
      ],
      18,
      100,
      10
    );
    expect(sharedMetrics.bars[0]!.height).toBe(50);

    const zeroBarHtml = renderToStaticMarkup(
      createElement(BarChart, {
        title: "Empty scale",
        data: [
          { label: "1", value: 0 },
          { label: "2", value: 0 },
        ],
      })
    );
    expect(zeroBarHtml).toContain("No responses yet.");
    expect(zeroBarHtml).toContain("Empty scale: No responses yet.");

    const singleBarHtml = renderToStaticMarkup(
      createElement(BarChart, {
        title: "Single bar",
        data: [
          { label: "1", value: 0 },
          { label: "2", value: 5 },
          { label: "3", value: 0 },
        ],
      })
    );
    expect(singleBarHtml).toContain("Single bar: 1: 0 (0%), 2: 5 (100%), 3: 0 (0%).");

    const horizHtml = renderToStaticMarkup(
      createElement(BarChart, {
        title: "Many options",
        orientation: "horizontal",
        data: Array.from({ length: 7 }, (_, i) => ({
          label: `Option ${i + 1}`,
          value: i + 1,
        })),
      })
    );
    expect(horizHtml).toContain("<svg");
    expect(horizHtml).toContain("Many options: Option 1 1");
  });
});
