import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { coreComponents } from "../src/components";
import { barPath, continuousRectPath, roundRectPath, themedRectPath, traceThemedRect, CORNER_SMOOTHING } from "../src/corners";
import { darkTheme, lightTheme, systemLightTheme, type Theme } from "../src/theme";
import { render } from "../src/testing";
import { FakeCanvas } from "../src/testing/canvas";

const components = [...coreComponents];

const SCREENS = [
  `state name="" pick="a"\ncard\n  text "Hello" style=title\n  button "Save" variant=primary\n  button "Cancel"\n  input bind=name placeholder="Name"\n  select items=["a", "b", "c"] bind=pick\n  progress value=0.4\n  badge "New" tone=good\n  callout "Heads up" tone=warn\n`,
  `state rows=[{m: "Jan", v: 3}, {m: "Feb", v: -5}, {m: "Mar", v: 8}]\nchart "Sales" kind=bar items=rows x=m y=v\n`,
  `state rows=[{m: "Jan", a: 3, b: 4}, {m: "Feb", a: 5, b: 2}]\nchart "Revenue" kind=stacked items=rows x=m y=a,b\n`,
  `state rows=[{step: "Revenue", amt: 480000}, {step: "Costs", amt: -190000}, {step: "Other", amt: 22000}]\nchart "Net" kind=waterfall items=rows x=step y=amt\n`,
  `skeleton lines=3\n`,
];

const PATH_OPS = new Set(["beginPath", "moveTo", "lineTo", "arc", "arcTo", "bezierCurveTo", "quadraticCurveTo", "ellipse", "roundRect", "rect", "closePath"]);

/** Renders a spec, also keeping every path call the engine makes (the recording canvas keeps only what marks pixels). */
function renderPaths(spec: string, opts: Parameters<typeof render>[1]): { ui: ReturnType<typeof render>; paths: Array<[string, ...unknown[]]> } {
  const paths: Array<[string, ...unknown[]]> = [];
  const original = FakeCanvas.prototype.getContext;
  const spy = vi.spyOn(FakeCanvas.prototype, "getContext").mockImplementation(function (this: FakeCanvas, kind: string) {
    const inner = original.call(this, kind);
    if (!inner) return inner;
    return new Proxy(inner, {
      get(t, k) {
        const v = Reflect.get(t, k) as unknown;
        if (typeof k === "string" && PATH_OPS.has(k) && typeof v === "function") {
          return (...a: unknown[]) => { paths.push([k, ...a]); return (v as (...a: unknown[]) => unknown)(...a); };
        }
        return v;
      },
      set(t, k, v) { return Reflect.set(t, k, v); },
    });
  });
  try {
    return { ui: render(spec, opts), paths };
  } finally {
    spy.mockRestore();
  }
}

const round = (a: unknown) => (typeof a === "number" ? Math.round(a * 1000) / 1000 : typeof a === "object" ? null : a);

const CORNER_OPS = new Set(["arc", "arcTo", "bezierCurveTo", "roundRect"]);

/**
 * The corner-drawing calls of the screens, as one hash: the same hash means the same corners.
 * To record it afresh (only when a default theme's corners are meant to change), print
 * fingerprint(lightTheme) and fingerprint(darkTheme) and paste them below.
 */
function fingerprint(theme: Theme): string {
  const h = createHash("sha256");
  for (const spec of SCREENS) {
    // With the chart shape button off, which must draw exactly as before it existed: the hashes were recorded then.
    const { ui, paths } = renderPaths(spec, { theme, animate: false, components, width: 480, changeChartShape: false });
    h.update(JSON.stringify(paths.filter(([op]) => CORNER_OPS.has(op)).map(([op, ...a]) => [op, a.map(round)])));
    ui.destroy();
  }
  return h.digest("hex");
}

/** A recorder for path calls. */
function recorder(): { g: CanvasRenderingContext2D; ops: Array<[string, ...number[]]> } {
  const ops: Array<[string, ...number[]]> = [];
  const g = new Proxy({}, { get: (_t, k) => (...a: number[]) => { ops.push([String(k), ...a]); } }) as unknown as CanvasRenderingContext2D;
  return { g, ops };
}

/** The points a path passes through and its bézier control points, in order. */
function points(ops: Array<[string, ...number[]]>): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const [op, ...a] of ops) {
    if (op === "moveTo" || op === "lineTo") out.push([a[0]!, a[1]!]);
    else if (op === "bezierCurveTo") out.push([a[0]!, a[1]!], [a[2]!, a[3]!], [a[4]!, a[5]!]);
    else if (op === "arcTo") out.push([a[0]!, a[1]!], [a[2]!, a[3]!]);
    else if (op === "arc") {
      const [cx, cy, r, s, e] = a as [number, number, number, number, number];
      out.push([cx + r * Math.cos(s), cy + r * Math.sin(s)], [cx + r * Math.cos(e), cy + r * Math.sin(e)]);
    }
  }
  return out;
}

describe("continuous corners", () => {
  it("default themes draw exactly as before (circular corners, through arcTo)", () => {
    // Recorded from the drawing with circular corners (again when charts were redrawn, and when alerts got their icon); any change to a default theme's drawing breaks it.
    expect(fingerprint(lightTheme)).toBe(LIGHT_BEFORE);
    expect(fingerprint(darkTheme)).toBe(DARK_BEFORE);
  });

  it("default themes take the circular path, call for call", () => {
    const a = recorder();
    themedRectPath(a.g, lightTheme, 10, 20, 100, 40, 8);
    expect(a.ops).toEqual([
      ["beginPath"], ["moveTo", 18, 20],
      ["arcTo", 110, 20, 110, 60, 8], ["arcTo", 110, 60, 10, 60, 8],
      ["arcTo", 10, 60, 10, 20, 8], ["arcTo", 10, 20, 110, 20, 8], ["closePath"],
    ]);
    const b = recorder();
    traceThemedRect(b.g, darkTheme, 10, 20, 100, 40, 9);
    expect(b.ops).toEqual([["roundRect", 10, 20, 100, 40, 9]]);
    const c = recorder();
    barPath(c.g, 0, 0, 20, 50, 7, true);
    expect(c.ops).toEqual([
      ["beginPath"], ["moveTo", 0, 50], ["lineTo", 0, 7], ["arcTo", 0, 0, 7, 0, 7],
      ["lineTo", 13, 0], ["arcTo", 20, 0, 20, 7, 7], ["lineTo", 20, 50], ["closePath"],
    ]);
  });

  it("default themes never draw a bézier corner on a card", () => {
    const { paths } = renderPaths(`card\n  text "Hi"\n`, { theme: lightTheme });
    expect(paths.some((o) => o[0] === "bezierCurveTo")).toBe(false);
    expect(paths.some((o) => o[0] === "arcTo")).toBe(true);
  });

  it("the system theme draws a card's corners as béziers around an arc", () => {
    const { paths } = renderPaths(`card\n  text "Hi"\n`, { theme: systemLightTheme });
    expect(paths.filter((o) => o[0] === "bezierCurveTo").length).toBeGreaterThanOrEqual(8);
  });

  it("is the one trait: a system theme without it draws circular corners", () => {
    const plain = { ...systemLightTheme, shapes: { ...systemLightTheme.shapes, corners: undefined } };
    const { paths } = renderPaths(`card\n  text "Hi"\n`, { theme: plain });
    expect(paths.some((o) => o[0] === "bezierCurveTo")).toBe(false);
  });

  it("leaves layout, hit regions and the accessibility tree alone", () => {
    const plain = { ...systemLightTheme, shapes: { ...systemLightTheme.shapes, corners: undefined } };
    for (const spec of SCREENS) {
      const a = render(spec, { theme: systemLightTheme, animate: false, components, width: 480 });
      const b = render(spec, { theme: plain, animate: false, components, width: 480 });
      expect(a.findAll({}).length).toBeGreaterThan(0);
      if (spec !== SCREENS[4]) expect(a.hits.length).toBeGreaterThan(0);
      expect(a.hits.map((h) => h.box)).toEqual(b.hits.map((h) => h.box));
      expect(a.accessibility()).toEqual(b.accessibility());
      expect(a.findAll({}).map((f) => f.box)).toEqual(b.findAll({}).map((f) => f.box));
    }
  });

  it("runs the curve about 1.6 radii along each edge, on a box with room", () => {
    const { g, ops } = recorder();
    continuousRectPath(g, 0, 0, 200, 100, 12);
    expect(ops[1]).toEqual(["moveTo", 12 * (1 + CORNER_SMOOTHING), 0]);
    expect(ops.filter((o) => o[0] === "bezierCurveTo")).toHaveLength(8);
    expect(ops.filter((o) => o[0] === "arc")).toHaveLength(4);
    // Each arc starts where the bézier before it ends.
    ops.forEach((o, i) => {
      if (o[0] !== "arc") return;
      const [, cx, cy, r, s] = o as [string, number, number, number, number];
      const prev = ops[i - 1]!;
      expect(cx + r * Math.cos(s)).toBeCloseTo(prev[5]!, 6);
      expect(cy + r * Math.sin(s)).toBeCloseTo(prev[6]!, 6);
    });
  });

  it("keeps capsules true capsules and squares square", () => {
    for (const [w, h, r] of [[100, 24, 12], [100, 24, 99], [30, 30, 15], [80, 40, 0]] as const) {
      const a = recorder(), b = recorder();
      continuousRectPath(a.g, 0, 0, w, h, r);
      roundRectPath(b.g, 0, 0, w, h, r);
      expect(a.ops).toEqual(b.ops);
    }
  });

  it("never draws outside its box, crosses itself or makes NaN, at any size", () => {
    for (const w of [0, 1, 3, 7, 13, 24, 40, 64, 200]) {
      for (const h of [0, 1, 3, 7, 13, 24, 40, 64, 200]) {
        for (const r of [0, 1, 4, 8, 12, 20, 40, 500]) {
          const { g, ops } = recorder();
          continuousRectPath(g, 10, 20, w, h, r);
          const pts = points(ops);
          for (const [x, y] of pts) {
            expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
            expect(x).toBeGreaterThanOrEqual(10 - 1e-9);
            expect(x).toBeLessThanOrEqual(10 + w + 1e-9);
            expect(y).toBeGreaterThanOrEqual(20 - 1e-9);
            expect(y).toBeLessThanOrEqual(20 + h + 1e-9);
          }
          // Walking around the box, every point turns the same way around its centre (no doubling back).
          if (ops.some((o) => o[0] === "bezierCurveTo")) {
            const cx = 10 + w / 2, cy = 20 + h / 2;
            const angles = pts.map(([x, y]) => Math.atan2(y - cy, x - cx));
            let total = 0;
            for (let i = 1; i < angles.length; i++) {
              let d = angles[i]! - angles[i - 1]!;
              while (d > Math.PI) d -= 2 * Math.PI;
              while (d <= -Math.PI) d += 2 * Math.PI;
              expect(d).toBeGreaterThanOrEqual(-1e-9);
              total += d;
            }
            expect(total).toBeLessThanOrEqual(2 * Math.PI + 1e-6);
          }
        }
      }
    }
  });

  it("rounds a bar's free end only, and falls back to circular where it's too short", () => {
    const up = recorder();
    barPath(up.g, 0, 0, 20, 100, 7, true, "continuous");
    expect(up.ops.filter((o) => o[0] === "bezierCurveTo")).toHaveLength(4);
    for (const [x, y] of points(up.ops)) {
      expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
      expect(y).toBeGreaterThanOrEqual(0);
    }
    for (const [w, h] of [[14, 3], [2, 50], [14, 7], [0, 0]] as const) {
      const a = recorder();
      barPath(a.g, 0, 0, w, h, Math.min(7, w / 2, h), false, "continuous");
      for (const [x, y] of points(a.ops)) expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
    }
    const plain = recorder(), none = recorder();
    barPath(plain.g, 0, 0, 20, 100, 7, true);
    barPath(none.g, 0, 0, 20, 100, 7, true, undefined);
    expect(plain.ops.some((o) => o[0] === "bezierCurveTo")).toBe(false);
    expect(plain.ops).toEqual(none.ops);
  });

  it("follows the theme through a look line, slides and a phone-width canvas", () => {
    const chart = `chart "Sales" kind=bar items=rows x=m y=v`;
    const cases: Array<[string, number]> = [
      [`look mood=bold shape=soft density=airy\nstate rows=[{m: "Jan", v: 3}, {m: "Feb", v: 5}]\ncard\n  text "Hi"\n  ${chart}\n`, 480],
      [`state page=0 rows=[{m: "Jan", v: 3}, {m: "Feb", v: 5}]\ndeck bind=page\n  slide "Sales"\n    card\n      ${chart}\n`, 800],
      [`state rows=[{m: "Jan", v: 3}, {m: "Feb", v: 5}]\ncard\n  text "Hi"\n  ${chart}\n`, 360],
    ];
    for (const [spec, width] of cases) {
      const curved = renderPaths(spec, { theme: systemLightTheme, animate: false, width });
      expect(curved.ui.diagnostics).toEqual([]);
      const plain = renderPaths(spec, { theme: { ...systemLightTheme, shapes: {} }, animate: false, width });
      const beziers = (p: typeof curved.paths) => p.filter((o) => o[0] === "bezierCurveTo").length;
      // A card's four corners and two bars' two corners each, at least.
      expect(beziers(curved.paths)).toBeGreaterThanOrEqual(8 + 2 * 4);
      expect(beziers(plain.paths)).toBe(0);
    }
  });

  it("a bar chart under the system theme still draws its bars, with continuous ends", () => {
    const { ui, paths } = renderPaths(SCREENS[1]!, { theme: systemLightTheme, animate: false });
    expect(ui.diagnostics).toEqual([]);
    const plain = render(SCREENS[1]!, { theme: { ...systemLightTheme, shapes: {} }, animate: false });
    // One fill per bar, as many as with circular corners, in the same colors.
    const fills = (ops: typeof ui.drawOps) => ops.filter((o) => o.op === "fill").map((o) => o.fillStyle);
    expect(fills(ui.drawOps).length).toBeGreaterThanOrEqual(3);
    expect(fills(ui.drawOps)).toEqual(fills(plain.drawOps));
    expect(paths.filter((o) => o[0] === "bezierCurveTo").length).toBeGreaterThan(0);
    expect(ui.text()).toContain("Feb");
  });
});

const LIGHT_BEFORE = "57b821e38ba1f905adab88b118ad3763afccdaa58f800c4ad0ad264c91b00e86";
const DARK_BEFORE = "57b821e38ba1f905adab88b118ad3763afccdaa58f800c4ad0ad264c91b00e86";
