import { describe, expect, it } from "vitest";
import { SLICE_GAP, slicePath } from "../src/components/chart-slice";
import { render } from "../src/testing";
import type { ChartGeometry } from "../src/components/chart";

type Arc = [number, number, number, number, number, boolean?];
function arcs(shape: Parameters<typeof slicePath>[1]): Arc[] {
  const out: Arc[] = [];
  slicePath({ beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc: (...a: Arc) => { out.push(a); } } as unknown as CanvasRenderingContext2D, shape);
  return out;
}

describe("a slice's shape", () => {
  it("is drawn for any size of slice, never past its rim and never with a broken corner", () => {
    for (const inner of [0, 61]) for (const angle of [1e-5, 0.001, 0.01, 0.06, 0.4, 1.5, Math.PI, 4, 6.2, Math.PI * 2]) {
      const list = arcs({ cx: 0, cy: 0, r: 80, inner, start: 0.3, end: 0.3 + angle });
      expect(list.length).toBeGreaterThan(0);
      for (const [x, y, r, from, to] of list) {
        expect([x, y, r, from, to].every(Number.isFinite), `${inner} ${angle}`).toBe(true);
        expect(r).toBeGreaterThanOrEqual(0);
        expect(Math.hypot(x, y) + r).toBeLessThanOrEqual(80.001);
      }
      // The rim runs forward: its corners never pass each other.
      const rim = list.find((a) => a[0] === 0 && a[2] === 80)!;
      expect(rim[4]).toBeGreaterThanOrEqual(rim[3] - 1e-9);
    }
  });

  it("leaves the same gap beside every slice that has room for it", () => {
    for (const angle of [0.5, 2, 4]) {
      const list = arcs({ cx: 0, cy: 0, r: 80, inner: 61, start: Math.PI / 2, end: Math.PI / 2 + angle });
      // The corner at the start edge (which runs to the right): its lowest reach is half a gap from the edge.
      const [, y, r] = list.at(-1)!;
      expect(y - r).toBeCloseTo(SLICE_GAP / 2, 5);
    }
  });
});

describe("pointing at a slice", () => {
  const spec = (kind: string) => `state s=[{n: "Rent", v: 1800}, {n: "Food", v: 620}]\nchart "Spending" kind=${kind} items=s x=n y=v\n`;
  const point = (kind: string) => {
    const ui = render(spec(kind), { width: 400 });
    const box = ui.find("chart").box!, p = (box.data as ChartGeometry).pie!;
    ui.hover(box.x + p.cx + (p.r + p.inner) / 2, box.y + p.cy);
    return ui;
  };
  it("reads it out in a donut's centre, in place of the total, with no tip over it", () => {
    const words = point("donut").text();
    expect(words).toContain("Rent · 74%");
    expect(words).not.toContain("Total");
    expect(words.filter((t) => t === "Rent")).toHaveLength(1);
  });
  it("shows a tip on a pie, which has no centre", () => {
    expect(point("pie").text().filter((t) => t === "Rent")).toHaveLength(2);
  });
});
