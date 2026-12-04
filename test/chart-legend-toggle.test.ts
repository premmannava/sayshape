/** Pressing a pie or donut's legend entry hides its slice; pressing it again brings it back. */
import { describe, expect, it } from "vitest";
import type { ChartGeometry } from "../src/components/chart";
import { render, type Rendered } from "../src/testing";

const SPEC = (kind: string) => `state rows=[{k: "North", v: 10}, {k: "South", v: 20}, {k: "East", v: 30}, {k: "West", v: 40}]
chart "Sales" kind=${kind} items=rows x=k y=v
`;
const geo = (ui: Rendered): ChartGeometry => ui.findAll("chart")[0]!.box!.data as ChartGeometry;
const clickEntry = (ui: Rendered, i: number) => {
  const box = ui.findAll("chart")[0]!.box!;
  const hit = geo(ui).legend[i]!.hit!;
  ui.click(box.x + hit.x + hit.w / 2, box.y + hit.y + hit.h / 2);
};

describe("pie legend toggles", () => {
  it("hides a slice and brings it back, keeping every legend entry", () => {
    const ui = render(SPEC("pie"), { width: 400 });
    clickEntry(ui, 0);
    let g = geo(ui);
    expect(g.legend).toHaveLength(4);
    expect(g.legend[0]!.hidden).toBe(true);
    expect(g.pie!.slices[0]!.hidden).toBe(true);
    expect(g.pie!.slices[0]!.end - g.pie!.slices[0]!.start).toBe(0);
    expect(g.pie!.slices.reduce((a, s) => a + s.share, 0)).toBeCloseTo(1);
    expect(g.pie!.slices.map((s) => s.color)).toEqual([0, 1, 2, 3]);
    clickEntry(ui, 0);
    g = geo(ui);
    expect(g.pie!.slices.every((s) => !s.hidden)).toBe(true);
    expect(g.pie!.slices[0]!.share).toBeCloseTo(0.1);
  });

  it("never hides the last slice showing", () => {
    const ui = render(SPEC("pie"), { width: 400 });
    for (const i of [0, 1, 2, 3]) clickEntry(ui, i);
    const g = geo(ui);
    expect(g.pie!.slices.map((s) => !!s.hidden)).toEqual([true, true, true, false]);
    expect(g.pie!.slices[3]!.share).toBe(1);
  });

  it("a donut's centre total counts only the slices showing", () => {
    const ui = render(SPEC("donut"), { width: 400 });
    expect(geo(ui).pie!.total).toBe(100);
    clickEntry(ui, 3);
    expect(geo(ui).pie!.total).toBe(60);
    expect(geo(ui).pie!.center!.text).toBe("60");
  });

  it("names each entry as a button for screen readers", () => {
    const ui = render(SPEC("pie"), { width: 400 });
    clickEntry(ui, 1);
    const names = JSON.stringify(ui.accessibility());
    expect(names).toContain("Show South");
    expect(names).toContain("Hide North");
  });
});

const SERIES = (kind: string) => `state rows=[{m: "Jan", a: 10, b: 100}, {m: "Feb", a: 20, b: 200}, {m: "Mar", a: 30, b: 300}]
chart "Sales" kind=${kind} items=rows x=m y=a,b
`;

describe("series legend toggles", () => {
  it("hides a bar chart's series and fits the scale to the rest", () => {
    const ui = render(SERIES("bar"), { width: 600 });
    expect(geo(ui).max).toBeGreaterThanOrEqual(300);
    clickEntry(ui, 1);
    const g = geo(ui);
    expect(g.series[1]!.hidden).toBe(true);
    expect(g.legend[1]!.hidden).toBe(true);
    expect(g.slots.every((s) => s.bars![1] === null && s.bars![0] !== null)).toBe(true);
    expect(g.max).toBeLessThan(100);
    clickEntry(ui, 1);
    expect(geo(ui).slots.every((s) => s.bars![1] !== null)).toBe(true);
  });

  it("hides a line chart's series, never the last one", () => {
    const ui = render(SERIES("line"), { width: 600 });
    clickEntry(ui, 1);
    expect(geo(ui).seriesSegments[1]).toEqual([]);
    expect(geo(ui).max).toBeLessThan(100);
    clickEntry(ui, 0);
    expect(geo(ui).toggle).toEqual([false, true]);
    expect(JSON.stringify(ui.accessibility())).toContain("Show B");
  });
});
