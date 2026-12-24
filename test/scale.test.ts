import { describe, expect, it } from "vitest";
import { chartTheme, textTheme } from "../src/scale";
import type { ChartGeometry } from "../src/components/chart-kit";
import { render } from "../src/testing";
import { lightTheme } from "../src/theme";
import type { Box } from "../src/types";

const MONTHS = `state months=[{m: "Jan", v: 4}, {m: "Feb", v: 7}, {m: "Mar", v: 5}]`;
const KINDS = `state kinds=[{n: "Direct", v: 60}, {n: "Partners", v: 30}, {n: "Online", v: 8}, {n: "Other", v: 2}]`;
const only = (type: string, spec: string, width = 900): Box => {
  const ui = render(spec, { width });
  expect(ui.diagnostics).toEqual([]);
  return ui.find({ type }).box!;
};
const chart = (line: string, width?: number) => only("chart", `${MONTHS}\n${KINDS}\nchart ${line}`, width);
const geometry = (line: string, width?: number) => chart(line, width).data as ChartGeometry;
const PIE = "kind=pie items=kinds x=n y=v", BAR = "kind=bar items=months x=m y=v", ACROSS = "kind=bar items=kinds x=n y=v";

describe("scale= and bars=", () => {
  it("leave an element without them on the theme it had", () => {
    const node = { props: {} } as never;
    expect(chartTheme(lightTheme, node)).toBe(lightTheme);
    expect(textTheme(lightTheme, node)).toBe(lightTheme);
    expect(geometry(PIE).pie!.r).toBe(80);
    expect(geometry(PIE).pie!.inside).toBeUndefined();
    expect(geometry(BAR).slots[0]!.bar!.w).toBe(44);
  });
  it("draw a pie larger, step by step, with words on the slices that hold them", () => {
    const sizes = ["", " scale=lg", " scale=xl", " scale=full"].map((s) => geometry(PIE + s).pie!.r * 2);
    expect(sizes).toEqual([160, 260, 380, 560]);
    const inside = geometry(`${PIE} scale=xl`).pie!.inside!;
    expect(inside[0]!.lines).toEqual(["Direct", "60%"]);
    expect(inside.length).toBeLessThan(4); // Not on the 2% slice.
  });
  it("grow a pie's legend with it, keeping its names and numbers whole", () => {
    const px = (s: string, w?: number) => Number(/(\d+)px/.exec(geometry(PIE + s, w).legendFont)![1]);
    expect(px("")).toBeLessThan(px(" scale=lg"));
    expect(px(" scale=lg")).toBeLessThan(px(" scale=xl"));
    for (const w of [340, 600, 900, 1400]) {
      const g = geometry(`${PIE} scale=xl`, w);
      expect(g.legend.map((l) => l.shownLabel)).toEqual(["Direct", "Partners", "Online", "Other"]);
      expect(Math.max(...g.legend.map((l) => l.detailX!))).toBeLessThanOrEqual(w);
    }
    expect(geometry(PIE).legend[0]!.swatch.w).toBe(10);
  });
  it("never draw a pie wider than its box", () => {
    for (const w of [240, 320, 360]) expect(geometry(`${PIE} scale=full`, w).pie!.r * 2).toBeLessThanOrEqual(chart(`${PIE} scale=full`, w).w);
  });
  it("make plots taller and bars thinner or thicker", () => {
    expect(geometry(`${BAR} scale=xl`).plot.h).toBeGreaterThan(geometry(BAR).plot.h * 1.7);
    const w = (s: string) => geometry(BAR + s).slots[0]!.bar!.w;
    expect(w(" bars=thin")).toBeLessThan(w(""));
    expect(w(" bars=thick")).toBeGreaterThan(w("") * 1.8);
    const h = (s: string) => geometry(ACROSS + s).slots[0]!.bar!.h;
    expect(h(" bars=thin")).toBeLessThan(h(""));
    expect(h(" bars=thick")).toBeGreaterThan(h("") * 1.7);
  });
  it("never turn bars that lay across upright", () => {
    const items = Array.from({ length: 11 }, (_, i) => `{n: "Item ${"abcdefghijk"[i]}", v: ${i + 1}}`).join(", ");
    for (const s of ["", " bars=thick", " scale=full bars=thick"]) {
      const c = only("chart", `state l=[${items}]\nchart kind=bar items=l x=n y=v${s}`);
      expect([s, (c.data as ChartGeometry).kind]).toEqual([s, "hbar"]);
    }
  });
  it("keep every bar of a group inside its slot", () => {
    for (const bars of ["thin", "thick"]) {
      const g = only("chart", `state l=[{m: "Jan", a: 1, b: 2, c: 3}, {m: "Feb", a: 2, b: 3, c: 1}]\nchart kind=bar items=l x=m y=a,b,c bars=${bars}`, 320).data as ChartGeometry;
      const last = g.slots[0]!.bars!.at(-1)!, next = g.slots[1]!.bars![0]!;
      expect(last.x + last.w).toBeLessThan(next.x);
      expect(last.w).toBeGreaterThanOrEqual(3);
    }
  });
  it("keep a ring's words clear of its rims, never on a small slice but not a larger one, and its legend's names whole", () => {
    const spec = (scale: string) => `state s=[{n: "Direct", v: 42}, {n: "Search", v: 25}, {n: "Social", v: 18}, {n: "Email", v: 9}, {n: "Other", v: 6}]\nchart kind=donut items=s x=n y=v scale=${scale}`;
    for (const [scale, w] of [["lg", 440], ["xl", 440], ["full", 760], ["full", 1100]] as const) {
      const g = only("chart", spec(scale), w).data as ChartGeometry;
      const words = g.pie!.inside ?? [];
      expect(words.map((p) => p.color)).toEqual([0, 1, 2, 3, 4].slice(0, words.length));
      for (const p of words) expect(Math.hypot(p.x - g.pie!.cx, p.y - g.pie!.cy)).toBeLessThan(g.pie!.r);
      expect(g.legend!.map((l) => l.shownLabel)).toEqual(["Direct", "Search", "Social", "Email", "Other"]);
    }
  });
  it("make words larger, and step back where the longest doesn't fit", () => {
    const size = (s: string, w?: number) => Number(/(\d+)px/.exec((only("text", `text "Congratulations everyone" style=display${s}`, w).data as { font: string }).font)![1]);
    expect(size(" scale=xl")).toBeGreaterThan(size("") * 2);
    const phone = size(" scale=full", 320);
    expect(phone).toBeLessThan(size(" scale=full"));
    expect(phone).toBeGreaterThanOrEqual(size("", 320));
  });
});
