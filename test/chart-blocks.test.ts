/**
 * Blocks: the chart shape menu's choice that splits each bar into the rows it
 * totals (chart-blocks.ts). Offered only when the rows can be traced with
 * certainty; everything it does is view state.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { render, type Rendered } from "../src/testing";
import { FakeCanvas } from "../src/testing/canvas";
import { SHAPE_DETAIL } from "../src/components/chart-shape";
import { TAKE_OUT, type Block } from "../src/components/chart-blocks";
import { PUT_BACK } from "../src/components/what-if";
import type { ChartGeometry } from "../src/components/chart-kit";

const ORDERS = `[{customer: "Harbor", region: "West", amount: 1200}, {customer: "Pine", region: "West", amount: 300}, {customer: "Fern", region: "West", amount: 100}, {customer: "Atlas", region: "East", amount: 800}, {customer: "Birch", region: "East", amount: 50}, {customer: "Cedar", region: "South", amount: 400}]`;
const SPEC = (chart: string, extra = "") => `state orders=${ORDERS}\n${extra}${chart}`;
const HBAR = SPEC(`chart "Sales by region" kind=hbar items={group(orders, 'region', 'amount')} x=region y=amount format=money`);

const geo = (ui: Rendered): ChartGeometry => ui.find("chart").box!.data as ChartGeometry;
const choices = (ui: Rendered) => geo(ui).shapes?.choices ?? [];
const at = (ui: Rendered, detail: string) => {
  const h = ui.hits.find((x) => x.detail === detail);
  if (!h) throw new Error(`no region ${detail}`);
  ui.click(h.box.x + h.box.w / 2, h.box.y + h.box.h / 2);
};
function choose(ui: Rendered, choice: string): void {
  at(ui, SHAPE_DETAIL);
  const row = ui.popup!.regions.find((r) => r.detail === `shape:${choice}`)!;
  ui.click(row.box.x + row.box.w / 2, row.box.y + row.box.h / 2);
}
const blocks = (ui: Rendered): Block[] => geo(ui).blocks?.blocks ?? [];
const blockOf = (ui: Rendered, name: string) => blocks(ui).find((b) => b.name === name)!;
const texts = (ui: Rendered) => ui.drawOps.filter((o) => o.op === "fillText").map((o) => String(o.args[0]));

describe("offering blocks", () => {
  it("offers them for bars that total rows with group()", () => {
    const ui = render(HBAR, { width: 600 });
    expect(choices(ui)).toContain("blocks");
    ui.destroy();
  });

  it("follows derive lines and filter, sort and take, and counts too", () => {
    for (const spec of [
      SPEC(`chart kind=bar items=byRegion x=region y=amount`, `derive byRegion={group(orders, 'region', 'amount')}\n`),
      SPEC(`chart kind=bar items=top x=region y=amount`, `derive byRegion={group(orders, 'region', 'amount')}\nderive top={take(sort(byRegion, 'amount', 'desc'), 2)}\n`),
      SPEC(`chart kind=hbar items={filter(group(orders, 'region', 'amount', 'sum'), 'region', 'West')} x=region y=amount`),
      SPEC(`chart kind=bar items={group(orders, 'region')} x=region y=count`),
    ]) {
      const ui = render(spec, { width: 600 });
      expect(ui.diagnostics, spec).toEqual([]);
      expect(choices(ui), spec).toContain("blocks");
      ui.destroy();
    }
  });

  it("doesn't offer them when the rows can't be traced or don't qualify", () => {
    for (const spec of [
      // Totals typed in, not worked out from rows.
      `state sales=[{region: "West", amount: 1600}, {region: "East", amount: 850}]\nchart kind=bar items=sales x=region y=amount`,
      // An average isn't made of its rows' areas.
      SPEC(`chart kind=bar items={group(orders, 'region', 'amount', 'avg')} x=region y=amount`),
      // Not a bar chart.
      SPEC(`chart kind=line items={group(orders, 'region', 'amount')} x=region y=amount`),
      // Two y fields.
      SPEC(`chart kind=bar items={group(orders, 'region', 'amount')} x=region y=amount,count`),
      // Some other function in between.
      SPEC(`chart kind=bar items={slice(group(orders, 'region', 'amount'), 0, 2)} x=region y=amount`),
      // A negative value.
      `state orders=[{c: "A", r: "W", v: 5}, {c: "B", r: "W", v: -2}]\nchart kind=bar items={group(orders, 'r', 'v')} x=r y=v`,
      // Every bar a single row.
      `state orders=[{c: "A", r: "W", v: 5}, {c: "B", r: "E", v: 2}]\nchart kind=bar items={group(orders, 'r', 'v')} x=r y=v`,
    ]) {
      const ui = render(spec, { width: 600 });
      expect(choices(ui), spec).not.toContain("blocks");
      ui.destroy();
    }
  });

  it("doesn't offer them over 500 rows", () => {
    const rows = Array.from({ length: 501 }, (_, i) => `{n: "R${i}", g: "${i % 3}", v: ${i + 1}}`).join(", ");
    const ui = render(`state rows=[${rows}]\nchart kind=bar items={group(rows, 'g', 'v')} x=g y=v`, { width: 600 });
    expect(choices(ui)).not.toContain("blocks");
    ui.destroy();
  });
});

describe("blocks", () => {
  for (const width of [320, 600]) {
    it(`split each bar into its rows, filling it exactly, at ${width}px`, () => {
      const ui = render(HBAR, { width });
      const before = ui.find("chart").box!.h;
      choose(ui, "blocks");
      const g = geo(ui);
      expect(blocks(ui).map((b) => b.name).sort()).toEqual(["Atlas", "Birch", "Cedar", "Fern", "Harbor", "Pine"]);
      g.slots.forEach((slot, i) => {
        const mine = blocks(ui).filter((b) => b.slot === i);
        const area = mine.reduce((a, b) => a + b.rect.w * b.rect.h, 0);
        expect(area).toBeCloseTo(slot.bar!.w * slot.bar!.h, 3);
        // Each block's area matches its value's share of the bar.
        for (const b of mine) expect((b.rect.w * b.rect.h) / area).toBeCloseTo(b.share, 3);
      });
      // Thicker bars: the chart grows, and goes back when another shape is chosen.
      expect(ui.find("chart").box!.h).toBeGreaterThan(before);
      choose(ui, "hbar");
      expect(geo(ui).blocks).toBeUndefined();
      expect(ui.find("chart").box!.h).toBe(before);
      ui.destroy();
    });
  }

  it("work on upright bars too", () => {
    const ui = render(SPEC(`chart kind=bar items={group(orders, 'region', 'amount')} x=region y=amount labels="Amount"\n  chart-rule y=500`), { width: 600 });
    choose(ui, "blocks");
    expect(geo(ui).kind).toBe("bar");
    expect(blocks(ui).length).toBe(6);
    ui.destroy();
  });

  it("name rows by the text field that tells them apart best, or Row N", () => {
    const ui = render(`state t=[{r: "W", v: 2}, {r: "W", v: 3}, {r: "E", v: 1}]\nchart kind=bar items={group(t, 'r', 'v')} x=r y=v`, { width: 600 });
    choose(ui, "blocks");
    expect(blocks(ui).map((b) => b.name).sort()).toEqual(["Row 1", "Row 2", "Row 3"]);
    ui.destroy();
  });

  it("name rows from the whole list, preferring name fields, skipping dates and repeats, then codes", () => {
    // Filtered to one region, "note" would tell its rows apart; across the list it mostly repeats, and customer is a name field.
    const rows = `[{when: "2026-01-02", note: "x", customer: "Ada", region: "W", v: 2}, {when: "2026-01-03", note: "y", customer: "Bo", region: "W", v: 3}, {when: "2026-01-04", note: "x", customer: "Cy", region: "E", v: 1}, {when: "2026-01-05", note: "x", customer: "Di", region: "E", v: 4}]`;
    let ui = render(`state t=${rows} r="W"\nchart kind=bar items={group(filter(t, 'region', r), 'region', 'v')} x=region y=v`, { width: 600 });
    choose(ui, "blocks");
    expect(blocks(ui).map((b) => b.name).sort()).toEqual(["Ada", "Bo"]);
    ui.destroy();
    ui = render(`state t=[{ticket: 8800, month: "Jan", s: "W", v: 2}, {ticket: 8801, month: "Feb", s: "W", v: 3}, {ticket: 8802, month: "Mar", s: "E", v: 1}]\nchart kind=bar items={group(t, 's', 'v')} x=s y=v`, { width: 600 });
    choose(ui, "blocks");
    expect(blocks(ui).map((b) => b.name).sort()).toEqual(["Ticket 8800", "Ticket 8801", "Ticket 8802"]);
    ui.destroy();
  });

  it("offer Take out behind a choice between a list and a filter of it", () => {
    const ui = render(SPEC(`chart kind=hbar items={group(rep == 'All' ? orders : filter(orders, 'region', rep), 'region', 'amount')} x=region y=amount`, `state rep="All"\n`), { width: 600 });
    choose(ui, "blocks");
    at(ui, `block:${blockOf(ui, "Harbor").id}`);
    expect(ui.hits.some((h) => h.detail === TAKE_OUT)).toBe(true);
    ui.destroy();
  });

  it("fold blocks too small to see into one", () => {
    const rows = [`{n: "Big", g: "A", v: 100000}`, ...Array.from({ length: 30 }, (_, i) => `{n: "S${i}", g: "A", v: 1}`), `{n: "B", g: "B", v: 5}`].join(", ");
    const ui = render(`state rows=[${rows}]\nchart kind=hbar items={group(rows, 'g', 'v')} x=g y=v`, { width: 600 });
    choose(ui, "blocks");
    const folded = blocks(ui).find((b) => b.folded);
    expect(folded?.name).toMatch(/^\+\d+ smaller$/);
    // In the bar that was folded, every block left on its own can be seen.
    for (const b of blocks(ui)) if (b.slot === folded!.slot && b.row >= 0) expect(Math.min(b.rect.w, b.rect.h)).toBeGreaterThanOrEqual(6);
    ui.destroy();
  });

  it("tell a hovered or focused block's name, value and share of the bar", () => {
    const ui = render(HBAR, { width: 600 });
    choose(ui, "blocks");
    const harbor = blockOf(ui, "Harbor");
    const box = ui.find("chart").box!;
    ui.hover(box.x + harbor.rect.x + harbor.rect.w / 2, box.y + harbor.rect.y + harbor.rect.h / 2);
    ui.sayshape.renderNow();
    expect(texts(ui)).toContain("Harbor");
    expect(texts(ui).some((t) => /\$1,200 · 75% of West/.test(t))).toBe(true);
    ui.leave();
    // By keyboard: one Tab stop for the blocks, the arrows move between them.
    for (let i = 0; i < 6 && !String(ui.sayshape.focus?.detail ?? "").startsWith("block:"); i++) ui.tab();
    const first = String(ui.sayshape.focus?.detail);
    expect(first).toMatch(/^block:/);
    ui.key("ArrowRight");
    expect(String(ui.sayshape.focus?.detail)).not.toBe(first);
    ui.sayshape.renderNow();
    expect(texts(ui).some((t) => / of (West|East|South)$/.test(t))).toBe(true);
    ui.destroy();
  });

  it("take a block's row out of the screen, say so at the top, and put it back, without changing the data", () => {
    const spec = SPEC(`chart "Sales by region" kind=hbar items={group(orders, 'region', 'amount')} x=region y=amount format=money\ntext "Total {sum(orders, 'amount')}"`);
    const ui = render(spec, { width: 600 });
    const state = JSON.stringify(ui.state);
    choose(ui, "blocks");
    at(ui, `block:${blockOf(ui, "Harbor").id}`);
    expect(texts(ui).some((t) => t.startsWith("Harbor:"))).toBe(true);
    at(ui, TAKE_OUT);
    const west = geo(ui).slots.find((s) => s.label === "West")!;
    expect(west.value).toBe(400);
    expect(texts(ui)).toContain("Without Harbor");
    expect(texts(ui)).toContain("$400");
    expect(blocks(ui).some((b) => b.name === "Harbor")).toBe(false);
    // The data stays as it is; totals elsewhere follow the what if (test/what-if.test.ts).
    expect(JSON.stringify(ui.state)).toBe(state);
    expect(texts(ui)).toContain("Total 1650");
    // Focus moves to Put back at the top, which brings it back.
    expect(ui.sayshape.focus?.detail).toBe(PUT_BACK);
    ui.key("Enter");
    expect(texts(ui)).toContain("Total 2850");
    expect(geo(ui).slots.find((s) => s.label === "West")!.value).toBe(1600);
    expect(texts(ui)).not.toContain("Without Harbor");
    ui.destroy();
  });

  it("are described to screen readers", () => {
    const ui = render(HBAR, { width: 600 });
    choose(ui, "blocks");
    const tree = JSON.stringify(ui.accessibility({ full: true }));
    expect(tree).toMatch(/Harbor, \$1,200 · 75% of West/);
    expect(tree).toMatch(/Now: Blocks/);
    ui.destroy();
  });

  it("move apart once, and at once with motion off", () => {
    const ui = render(HBAR, { width: 600, animate: false });
    choose(ui, "blocks");
    const raised = ui.sayshape.theme.colors.raised;
    expect(ui.drawOps.some((o) => o.op === "strokeRect" && o.strokeStyle === raised)).toBe(true);
    ui.destroy();
  });

  it("are dropped when the data no longer allows them", () => {
    const ui = render(HBAR, { width: 600 });
    choose(ui, "blocks");
    ui.set("orders", [{ customer: "A", region: "W", amount: 5 }, { customer: "B", region: "E", amount: 3 }]);
    ui.sayshape.renderNow();
    expect(geo(ui).blocks).toBeUndefined();
    ui.destroy();
  });
});

describe("picture() with blocks", () => {
  const g = globalThis as { document?: unknown };
  let saved: unknown;
  beforeEach(() => {
    saved = g.document;
    g.document = { createElement: () => new FakeCanvas() };
  });
  afterEach(() => { g.document = saved; });

  it("shows the current view without controls", async () => {
    const ui = render(HBAR, { width: 600 });
    choose(ui, "blocks");
    at(ui, `block:${blockOf(ui, "Harbor").id}`);
    at(ui, TAKE_OUT);
    at(ui, `block:${blockOf(ui, "Atlas").id}`);
    const pic = (await ui.sayshape.picture()) as unknown as FakeCanvas;
    const drawn = pic.takeDrawOps().filter((o) => o.op === "fillText").map((o) => String(o.args[0]));
    expect(drawn).toContain("Without Harbor");
    expect(drawn).not.toContain("Put back");
    expect(drawn).not.toContain("Take out");
    expect(drawn.some((t) => t.startsWith("Atlas:"))).toBe(false);
    ui.destroy();
  });
});
