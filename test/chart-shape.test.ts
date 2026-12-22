/**
 * Changing a chart's shape by touching it (the engine's changeChartShape
 * option): which shapes are offered for which data, choosing one by pointer
 * and keyboard, how long the choice lasts, and what screen readers and saved
 * pictures get.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { shapeChoices, type ShapeInput } from "../src/components/chart";
import type { ChartGeometry } from "../src/components/chart-kit";
import { SHAPE_BUTTON_NAME, SHAPE_DETAIL } from "../src/components/chart-shape";
import { FakeCanvas, render, type Rendered } from "../src/testing";
import type { AccessibleNode } from "../src/a11y/semantics";
import type { Value } from "../src/types";
import { toData } from "../src/data";

const months = [
  { month: "Jan", revenue: 12000, cost: 8000 }, { month: "Feb", revenue: 18000, cost: 9000 },
  { month: "Mar", revenue: 15000, cost: 9500 }, { month: "Apr", revenue: 21000, cost: 11000 },
];
const regions = [
  { name: "North", sales: 420 }, { name: "South", sales: 310 }, { name: "East", sales: 280 }, { name: "West", sales: 150 },
];

const base = (over: Partial<ShapeInput>): ShapeInput => {
  const s: ShapeInput = { written: "bar", items: regions as unknown as Value, x: "name", fields: ["sales"], format: "number", layers: 0, barAcross: true, hbarFits: true, ...over };
  // Lists as the engine holds them.
  return { ...s, items: toData(s.items) };
};

describe("shapeChoices: which shapes suit the data", () => {
  it("offers bars, pie and donut for a few categories, and never bars across twice", () => {
    expect(shapeChoices(base({}))).toEqual(["bar", "pie", "donut"]);
    // Written as hbar, where kind=bar would draw across too: bar would look the same, so it isn't listed.
    expect(shapeChoices(base({ written: "hbar" }))).toEqual(["hbar", "pie", "donut"]);
  });

  it("offers bars across only where kind=bar draws upright and the rows fit", () => {
    const time = { items: months as unknown as Value, x: "month", fields: ["revenue"] };
    expect(shapeChoices(base({ ...time, barAcross: false, hbarFits: true }))).toEqual(["bar", "hbar", "line", "area"]);
    expect(shapeChoices(base({ ...time, barAcross: false, hbarFits: false }))).toEqual(["bar", "line", "area"]);
  });

  it("offers line and area only for items in time order", () => {
    expect(shapeChoices(base({ written: "line" }))).toEqual(["bar", "line", "pie", "donut"]);
    const time = shapeChoices(base({ written: "line", items: months as unknown as Value, x: "month", fields: ["revenue"], barAcross: false }));
    expect(time).toEqual(["bar", "hbar", "line", "area"]);
  });

  it("keeps several series off pie and donut", () => {
    expect(shapeChoices(base({ fields: ["sales", "cost"] }))).toEqual([]);
    expect(shapeChoices(base({ items: months as unknown as Value, x: "month", fields: ["revenue", "cost"], barAcross: false }))).toEqual(["bar", "hbar", "line", "area"]);
  });

  it("keeps negatives, percentages and too many slices off pie and donut", () => {
    const negative = [...regions, { name: "Online", sales: -40 }] as unknown as Value;
    expect(shapeChoices(base({ items: negative }))).toEqual([]);
    expect(shapeChoices(base({ format: "percent" }))).toEqual([]);
    const seven = Array.from({ length: 7 }, (_, i) => ({ name: `R${i}`, sales: 10 + i })) as unknown as Value;
    expect(shapeChoices(base({ items: seven }))).toEqual([]);
  });

  it("offers stacked only when the spec wrote it, and always keeps the written shape", () => {
    const time = { items: months as unknown as Value, x: "month", fields: ["revenue", "cost"], barAcross: false };
    expect(shapeChoices(base({ ...time }))).not.toContain("stacked");
    expect(shapeChoices(base({ ...time, written: "stacked" }))).toEqual(["bar", "hbar", "line", "area", "stacked"]);
    expect(shapeChoices(base({ written: "donut" }))).toContain("donut");
  });

  it("with layers, offers only bar and line, which draw them", () => {
    const time = { items: months as unknown as Value, x: "month", fields: ["revenue"], barAcross: false, layers: 1 };
    expect(shapeChoices(base(time))).toEqual(["bar", "line"]);
    expect(shapeChoices(base({ layers: 1, barAcross: false }))).toEqual([]);
  });

  it("offers nothing for kinds that aren't switched", () => {
    expect(shapeChoices(base({ written: "funnel" }))).toEqual([]);
    expect(shapeChoices(base({ written: "scatter" }))).toEqual([]);
  });
});

const TIME = `chart "Revenue by month" kind=bar items=months x=month y=revenue format=money\n`;
const CATS = `chart "Sales by region" kind=bar items=regions x=name y=sales\n`;

function show(spec: string, opts: { width?: number; on?: boolean; presets?: boolean } = {}): Rendered {
  const ui = render("", { width: opts.width ?? 600, changeChartShape: opts.on ?? true, presets: opts.presets ?? false });
  ui.set("months", months as unknown as Value);
  ui.set("regions", regions as unknown as Value);
  ui.setSpec(spec);
  ui.sayshape.renderNow();
  return ui;
}
const geo = (ui: Rendered, line?: number): ChartGeometry => ui.find(line ? { type: "chart", line } : "chart").box!.data as ChartGeometry;
const button = (ui: Rendered) => ui.hits.find((h) => h.box.node.type === "chart" && h.detail === SHAPE_DETAIL);
function clickButton(ui: Rendered): void {
  const b = button(ui)!.box;
  ui.click(b.x + b.w / 2, b.y + b.h / 2);
}
function choose(ui: Rendered, kind: string): void {
  clickButton(ui);
  const row = ui.popup!.regions.find((r) => r.detail === `shape:${kind}`)!;
  ui.click(row.box.x + row.box.w / 2, row.box.y + row.box.h / 2);
}
const walk = (n: AccessibleNode, out: AccessibleNode[] = []): AccessibleNode[] => { out.push(n); n.children.forEach((c) => walk(c, out)); return out; };
const figureOf = (ui: Rendered) => walk(ui.accessibility({ full: true })).find((n) => n.role === "figure")!;

describe("the change-shape button", () => {
  it("is on by default", () => {
    const ui = render(TIME, { width: 600 });
    ui.set("months", months as unknown as Value);
    ui.sayshape.renderNow();
    expect(button(ui)).toBeDefined();
    expect(walk(ui.accessibility({ full: true })).some((n) => n.name === SHAPE_BUTTON_NAME)).toBe(true);
  });

  it("changeChartShape: false removes it completely: no button, region, room or screen-reader node", () => {
    const off = show(TIME, { on: false });
    expect(button(off)).toBeUndefined();
    expect(geo(off).shapes).toBeUndefined();
    expect(walk(off.accessibility({ full: true })).some((n) => n.name === SHAPE_BUTTON_NAME)).toBe(false);
    // No room kept: the plot starts right under the title, as it did before the button existed.
    const t = off.sayshape.theme;
    expect(geo(off).plot.y).toBe(Math.round(t.text.body * 1.4) + t.space.sm + Math.ceil(Math.round(t.text.caption * 1.4) / 2));
    // Where the button wouldn't show anyway (one shape suits), off and on draw exactly the same.
    const one = `chart "Shares" kind=bar items=regions x=name y=sales format=percent\n`;
    const a = show(one, { on: false }), b = show(one);
    expect(a.drawOps).toEqual(b.drawOps);
    expect(a.hits.map((h) => [h.box.x, h.box.y, h.box.w, h.box.h, h.detail])).toEqual(b.hits.map((h) => [h.box.x, h.box.y, h.box.w, h.box.h, h.detail]));
    expect(a.accessibility()).toEqual(b.accessibility());
  });

  it("sits at the top right, clear of the title and the plot", () => {
    const ui = show(TIME);
    const d = geo(ui);
    const box = ui.find("chart").box!;
    const b = d.shapes!.button;
    expect(b.x + b.w).toBe(box.w);
    expect(b.y + b.h).toBeLessThanOrEqual(d.plot.y);
    // The title is wrapped short of it.
    const titleW = ui.drawOps.filter((o) => o.op === "fillText" && o.args[0] === "Revenue by month");
    expect(titleW.length).toBe(1);
    expect(d.shapes!.choices).toEqual(["bar", "hbar", "line", "area"]);
  });

  it("chooses a shape with the pointer, and leaves the data and the spec as they were", () => {
    const ui = show(TIME);
    const spec = ui.sayshape.spec;
    const state = JSON.stringify(ui.state);
    choose(ui, "line");
    expect(ui.popup).toBeNull();
    expect(geo(ui).kind).toBe("line");
    expect(geo(ui).slots.map((s) => s.value)).toEqual(months.map((m) => m.revenue));
    expect(ui.sayshape.spec).toBe(spec);
    expect(JSON.stringify(ui.state)).toBe(state);
    expect(ui.diagnostics.filter((d) => d.severity === "warning")).toEqual([]);
    // Back to the AI's own shape, always in the list.
    choose(ui, "bar");
    expect(geo(ui).kind).toBe("bar");
  });

  it("works from the keyboard: Tab, Enter, arrows, Enter, and Escape returns focus to the button", () => {
    const ui = show(TIME);
    ui.tab();
    expect(ui.sayshape.accessibilityTree() && walk(ui.accessibility({ full: true })).find((n) => n.name === SHAPE_BUTTON_NAME)?.focusable).toBe(true);
    expect(ui.mirror.focused).toContain(String(SHAPE_DETAIL));
    ui.key("Enter");
    expect(ui.popup?.state.highlight).toBe("bar");
    ui.key("ArrowDown");
    ui.key("ArrowDown");
    expect(ui.popup?.state.highlight).toBe("line");
    ui.key("Enter");
    expect(ui.popup).toBeNull();
    expect(geo(ui).kind).toBe("line");
    // Focus is back on the button: Space opens the list again, Escape closes it and keeps it there.
    ui.key(" ");
    expect(ui.popup).not.toBeNull();
    ui.key("Escape");
    expect(ui.popup).toBeNull();
    ui.key("Enter");
    expect(ui.popup).not.toBeNull();
  });

  it("leaves pressing the bars alone: no popup, no state change", () => {
    const ui = show(TIME);
    const bar = geo(ui).slots[1]!.bar!;
    const box = ui.find("chart").box!;
    ui.click(box.x + bar.x + bar.w / 2, box.y + bar.y + bar.h / 2);
    expect(ui.popup).toBeNull();
    expect(geo(ui).kind).toBe("bar");
  });

  it("keeps the choice through state changes and edits to other lines, and resets when its own line changes", () => {
    const ui = show(`text "Report"\n${TIME}`);
    choose(ui, "area");
    expect(geo(ui).kind).toBe("area");
    ui.set("months", [...months, { month: "May", revenue: 25000, cost: 12000 }] as unknown as Value);
    expect(geo(ui).kind).toBe("area");
    ui.setSpec(`text "Monthly report"\n${TIME}`);
    ui.sayshape.renderNow();
    expect(geo(ui).kind).toBe("area");
    // A line inserted above moves the chart; the choice moves with it.
    ui.setSpec(`text "Monthly report"\ntext "2025"\n${TIME}`);
    ui.sayshape.renderNow();
    expect(geo(ui).kind).toBe("area");
    // Its own line changed: the new spec wins.
    ui.setSpec(`text "Monthly report"\ntext "2025"\n${TIME.replace("Revenue by month", "Revenue")}`);
    ui.sayshape.renderNow();
    expect(geo(ui).kind).toBe("bar");
  });

  it("falls back to the spec's shape when the data no longer suits the choice", () => {
    const ui = show(CATS);
    choose(ui, "pie");
    expect(geo(ui).kind).toBe("pie");
    ui.set("regions", [...regions, { name: "Online", sales: -20 }] as unknown as Value);
    expect(geo(ui).kind).not.toBe("pie");
    expect(ui.sayshape.viewState(ui.find("chart").node.id)?.shape).toBeUndefined();
  });

  it("shows no button when only one shape suits, while loading or streaming, or on a message", () => {
    const one = show(`chart kind=bar items=regions x=name y=sales format=percent\n`);
    expect(button(one)).toBeUndefined();
    const empty = show(`state none=[]\nchart kind=bar items=none x=name y=sales\n`);
    expect(geo(empty).message).toBeTruthy();
    expect(button(empty)).toBeUndefined();
    const loading = show(TIME);
    loading.sayshape.setLoading(["months"]);
    loading.sayshape.renderNow();
    expect(button(loading)).toBeUndefined();
    const ui = render("", { changeChartShape: true });
    ui.set("months", months as unknown as Value);
    ui.sayshape.beginStream({ keepState: true });
    ui.sayshape.push(TIME);
    ui.sayshape.renderNow();
    expect(button(ui)).toBeUndefined();
    ui.sayshape.endStream();
    ui.sayshape.renderNow();
    expect(button(ui)).toBeDefined();
  });

  it("shows no button inside a slide", () => {
    const ui = show(`deck\n  slide "Sales"\n    ${TIME}`);
    expect(button(ui)).toBeUndefined();
  });

  it("tells screen readers the shape drawn: description, table and the button", () => {
    const ui = show(CATS);
    const before = figureOf(ui);
    expect(before.roleDescription).toBe("bar chart");
    const btn = walk(before).find((n) => n.name === SHAPE_BUTTON_NAME)!;
    expect(btn.role).toBe("button");
    expect(btn.focusable).toBe(true);
    clickButton(ui);
    const open = walk(figureOf(ui));
    expect(open.find((n) => n.role === "menu")).toBeDefined();
    expect(open.filter((n) => n.role === "menuitemradio").map((n) => [n.name, n.checked])).toEqual([["Bars", true], ["Pie", false], ["Donut", false]]);
    ui.key("Escape");
    choose(ui, "donut");
    const after = figureOf(ui);
    expect(after.roleDescription).toBe("donut chart");
    expect(after.description).toMatch(/total/);
  });

  it("works on a chart made by a report", () => {
    const ui = show(`report "Revenue" data=months\n  bar months month revenue\n`, { presets: true });
    const charts = ui.findAll("chart");
    expect(charts.length).toBe(1);
    choose(ui, "line");
    expect(geo(ui).kind).toBe("line");
    ui.set("months", [...months] as unknown as Value);
    expect(geo(ui).kind).toBe("line");
  });

  it("fits at 320 px with a long title: the title wraps short of it, nothing overlaps", () => {
    const long = `chart "Monthly recurring revenue across every region we sell in" kind=bar items=months x=month y=revenue format=money\n`;
    const ui = show(long, { width: 320 });
    const d = geo(ui);
    const box = ui.find("chart").box!;
    const b = d.shapes!.button;
    expect(d.title.length).toBeGreaterThan(1);
    const g = new FakeCanvas().getContext("2d")!;
    g.font = d.titleFont;
    const widest = Math.max(...d.title.map((l) => g.measureText(l).width));
    // A gap between the title and the button as drawn, which on a phone sits further in.
    expect(widest + ui.sayshape.theme.space.sm).toBeLessThanOrEqual(b.x);
    expect(b.x + b.w).toBeLessThanOrEqual(box.w);
    expect(d.plot.y).toBeGreaterThanOrEqual(b.y + b.h);
    // On a phone the region grows to a finger's size.
    const hit = button(ui)!;
    expect(hit.box.w).toBeGreaterThanOrEqual(44);
    expect(hit.box.h).toBeGreaterThanOrEqual(44);
    choose(ui, "line");
    expect(geo(ui).kind).toBe("line");
    // Short words fill each line right up to the room it has, so a title that overlaps the button shows.
    const full = show(`chart "${"ab ".repeat(40).trim()}" kind=bar items=months x=month y=revenue\n`, { width: 320 });
    const fd = geo(full);
    const fb = fd.shapes!.button;
    g.font = fd.titleFont;
    expect(Math.max(...fd.title.map((l) => g.measureText(l).width)) + full.sayshape.theme.space.sm).toBeLessThanOrEqual(fb.x);
  });
});

describe("picture() with a chosen shape", () => {
  const g = globalThis as { document?: unknown };
  let saved: unknown;
  let made: FakeCanvas[] = [];
  beforeEach(() => {
    made = [];
    saved = g.document;
    g.document = { createElement: () => { const c = new FakeCanvas(); made.push(c); return c; } };
  });
  afterEach(() => { g.document = saved; });

  it("shows the chosen shape and never the button", async () => {
    const ui = show(CATS);
    const plain = show(CATS.replace("kind=bar", "kind=donut"), { on: false });
    choose(ui, "donut");
    const out = (await ui.sayshape.picture()) as unknown as FakeCanvas;
    const pic = (await plain.sayshape.picture()) as unknown as FakeCanvas;
    const texts = (c: FakeCanvas) => c.takeDrawOps().filter((o) => o.op === "fillText").map((o) => String(o.args[0]));
    expect(texts(out)).toEqual(texts(pic));
    expect(made.length).toBe(2);
  });
});
