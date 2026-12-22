/**
 * Taking a row out is a "what if" for the whole screen: everything that reads
 * the list (figures, filters, derive lines, meters, charts, table totals)
 * works as if the row weren't there, while the list itself, the app's state,
 * emit: values and writes keep every row. One line at the top says what's out.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { render, type Rendered } from "../src/testing";
import { FakeCanvas } from "../src/testing/canvas";
import { SHAPE_DETAIL } from "../src/components/chart-shape";
import { TAKE_OUT, type Block } from "../src/components/chart-blocks";
import type { ChartGeometry } from "../src/components/chart-kit";

const COSTS = [
  ["Cabinets", "Kitchen", 8200], ["Countertops", "Kitchen", 3100], ["Sink", "Kitchen", 850], ["Backsplash", "Kitchen", 1300],
  ["Tile", "Bathroom", 2400], ["Vanity", "Bathroom", 1450], ["Shower", "Bathroom", 3200], ["Toilet", "Bathroom", 600],
  ["Flooring", "Living room", 3900], ["Paint", "Living room", 1800], ["Lighting", "Living room", 1150], ["Trim", "Living room", 300],
  ["Closet", "Bedroom", 900], ["Windows", "Bedroom", 260], ["Outlets", "Bedroom", 200],
].map(([item, room, amount]) => ({ item: item as string, room: room as string, amount: amount as number }));

export const RENOVATION = `state costs=${JSON.stringify(COSTS)}
state budget=35000 cushion=10 item="" amount=0
derive planned={sum(costs, 'amount')}
derive withCushion={round(planned * (1 + cushion / 100))}
derive left={budget - withCushion}
card
  text "Renovation" style=title
  row
    stat label="Kitchen" value={sum(filter(costs, 'room', 'Kitchen'), 'amount')}
    stat label="Planned" value={planned}
    stat label="With cushion" value={withCushion}
    stat label="Left" value={left}
  meter value={withCushion} max={budget}
  chart "By room" kind=hbar items={group(costs, 'room', 'amount')} x=room y=amount format=money
  table items=costs total=true
    table-column field=item
    table-column field=room
    table-column field=amount format=money
  row
    input "Item" bind=item
    input "Amount" bind=amount kind=number
    button "Add" on=add:costs:{{item: item, room: 'Kitchen', amount: amount}}
  button "Send plan" on=emit:plan:{costs}`;

const geo = (ui: Rendered): ChartGeometry => ui.find("chart").box!.data as ChartGeometry;
const texts = (ui: Rendered) => ui.drawOps.filter((o) => o.op === "fillText").map((o) => String(o.args[0]));
const at = (ui: Rendered, detail: string) => {
  const h = ui.hits.find((x) => x.detail === detail);
  if (!h) throw new Error(`no region ${detail}`);
  ui.click(h.box.x + h.box.w / 2, h.box.y + h.box.h / 2);
};
const blocks = (ui: Rendered): Block[] => geo(ui).blocks?.blocks ?? [];
function takeOut(ui: Rendered, name: string): void {
  if (!geo(ui).blocks) {
    at(ui, SHAPE_DETAIL);
    const row = ui.popup!.regions.find((r) => r.detail === "shape:blocks")!;
    ui.click(row.box.x + row.box.w / 2, row.box.y + row.box.h / 2);
  }
  const b = blocks(ui).find((k) => k.name === name);
  if (!b) throw new Error(`no block ${name}`);
  at(ui, `block:${b.id}`);
  at(ui, TAKE_OUT);
}
/** The four stats' values, as drawn. */
const figures = (ui: Rendered) => ["Kitchen", "Planned", "With cushion", "Left"].map((label) => {
  const node = ui.accessibility({ full: true });
  const all = JSON.stringify(node);
  const m = new RegExp(`${label}[^"]*?([\\d,]+)"`).exec(all);
  return m ? Number(m[1]!.replace(/,/g, "")) : NaN;
});
const derived = (ui: Rendered) => ui.sayshape.state.derivedSnapshot();
const kitchenBar = (ui: Rendered) => geo(ui).slots.find((s) => s.label === "Kitchen")!.value;
const totalCell = (ui: Rendered) => (ui.find("table").box!.data as { totals?: { cells: Array<{ full: string }> } }).totals!.cells[2]!.full;

describe("taking a row out", () => {
  for (const width of [320, 600]) {
    it(`changes everything that reads the list, at ${width}px`, () => {
      const ui = render(RENOVATION, { width });
      const before = JSON.stringify(ui.state);
      expect(derived(ui)).toMatchObject({ planned: 29610, withCushion: 32571, left: 2429 });
      takeOut(ui, "Cabinets");
      expect(derived(ui)).toMatchObject({ planned: 21410, withCushion: 23551, left: 11449 });
      expect(figures(ui)).toEqual([5250, 21410, 23551, 11449]);
      expect(kitchenBar(ui)).toBe(5250);
      expect(totalCell(ui)).toBe("$21,410");
      // The list itself never changes.
      expect(JSON.stringify(ui.state)).toBe(before);
      // One line at the top says so, for eyes and screen readers.
      expect(texts(ui)).toContain("Without Cabinets");
      expect(texts(ui)).toContain("Put back");
      expect(JSON.stringify(ui.accessibility({ full: true }))).toContain("Without Cabinets");
      const line = ui.hits.find((h) => h.detail === "whatif:back")!;
      expect(line.box.y).toBeLessThan(ui.find({ type: "text" }).box!.y);
      ui.destroy();
    });
  }

  it("keeps the row in tables, faded and struck through, out of the total", () => {
    const ui = render(RENOVATION, { width: 600 });
    takeOut(ui, "Cabinets");
    expect(texts(ui)).toContain("Cabinets");
    const rows = (ui.find("table").box!.data as { rows: Array<{ out?: boolean; cells: Array<{ full: string }> }> }).rows;
    const cab = rows.find((r) => r.cells[0]!.full === "Cabinets")!;
    expect(cab.out).toBe(true);
    expect(rows.filter((r) => r.out)).toHaveLength(1);
    // Struck through: a line drawn across its text.
    const y = ui.drawOps.find((o) => o.op === "fillText" && o.args[0] === "Cabinets")!.args[2] as number;
    expect(ui.drawOps.some((o) => o.op === "fillRect" && Math.abs((o.args[1] as number) - y) < 8 && (o.args[2] as number) > 20 && (o.args[3] as number) <= 2)).toBe(true);
    ui.destroy();
  });

  it("puts it back from the line at the top", () => {
    const ui = render(RENOVATION, { width: 600 });
    takeOut(ui, "Cabinets");
    at(ui, "whatif:back");
    expect(derived(ui)).toMatchObject({ planned: 29610, withCushion: 32571, left: 2429 });
    expect(figures(ui)).toEqual([13450, 29610, 32571, 2429]);
    expect(kitchenBar(ui)).toBe(13450);
    expect(texts(ui)).not.toContain("Without Cabinets");
    expect(ui.hits.some((h) => h.detail === "whatif:back")).toBe(false);
    ui.destroy();
  });

  it("takes several out at once, and puts them all back", () => {
    const ui = render(RENOVATION, { width: 600 });
    takeOut(ui, "Cabinets");
    takeOut(ui, "Shower");
    expect(texts(ui)).toContain("Without Cabinets and 1 more");
    takeOut(ui, "Flooring");
    expect(texts(ui)).toContain("Without Cabinets and 2 more");
    expect(texts(ui)).toContain("Put all back");
    expect(derived(ui)).toMatchObject({ planned: 29610 - 8200 - 3200 - 3900 });
    at(ui, "whatif:back");
    expect(derived(ui)).toMatchObject({ planned: 29610 });
    ui.destroy();
  });

  it("sends every row to the app: emit: and actions read the whole list", () => {
    const ui = render(RENOVATION, { width: 600 });
    takeOut(ui, "Cabinets");
    ui.press({ type: "button", text: "Send plan" });
    const sent = ui.emitted.at(-1)!;
    expect(sent.name).toBe("plan");
    expect(sent.value).toHaveLength(15);
    ui.destroy();
  });

  it("counts a row a form adds while one is out", () => {
    const ui = render(RENOVATION, { width: 600 });
    takeOut(ui, "Cabinets");
    ui.set("item", "Fridge");
    ui.set("amount", 1000);
    ui.press({ type: "button", text: "Add" });
    expect((ui.state.costs as unknown[]).length).toBe(16);
    expect(derived(ui)).toMatchObject({ planned: 22410 });
    expect(texts(ui)).toContain("Without Cabinets");
    ui.destroy();
  });

  it("says what's out in copied text", () => {
    const ui = render(RENOVATION, { width: 600 });
    takeOut(ui, "Cabinets");
    expect(ui.sayshape.copyText()).toContain("Without Cabinets");
    ui.destroy();
  });

  it("forgets a row the list no longer holds", () => {
    const ui = render(RENOVATION, { width: 600 });
    takeOut(ui, "Cabinets");
    ui.set("costs", COSTS.slice(1));
    expect(texts(ui)).not.toContain("Without Cabinets");
    expect(derived(ui)).toMatchObject({ planned: 29610 - 8200 });
    ui.destroy();
  });
});

describe("picture() with a row out", () => {
  const g = globalThis as { document?: unknown };
  let saved: unknown;
  beforeEach(() => {
    saved = g.document;
    g.document = { createElement: () => new FakeCanvas() };
  });
  afterEach(() => { g.document = saved; });

  it("says what's left out, without Put back", async () => {
    const ui = render(RENOVATION, { width: 600 });
    takeOut(ui, "Cabinets");
    const pic = (await ui.sayshape.picture()) as unknown as FakeCanvas;
    const drawn = pic.takeDrawOps().filter((o) => o.op === "fillText").map((o) => String(o.args[0]));
    expect(drawn).toContain("Without Cabinets");
    expect(drawn).not.toContain("Put back");
    expect(drawn).toContain("$21,410");
    ui.destroy();
  });
});

describe("pressing while a row is out", () => {
  it("chooses the option drawn where it's pressed", () => {
    const ui = render(`${RENOVATION}\nstate pick=""\nselect "Item" items=costs value=item label=item bind=pick`, { width: 600 });
    takeOut(ui, "Cabinets");
    ui.press({ type: "select" });
    const first = ui.popup!.regions.find((r) => String(r.detail).startsWith("opt:"))!;
    ui.click(first.box.x + first.box.w / 2, first.box.y + first.box.h / 2);
    expect(ui.state.pick).toBe("Countertops");
    ui.destroy();
  });
});

describe("what the what if never does", () => {
  it("can't be written by a spec", () => {
    const ui = render(`text "Hi"\n#what-if`, { width: 600 });
    expect(texts(ui)).not.toContain("Put back");
    ui.destroy();
  });

  it("keeps each copies on their own rows, so what they write reaches the right item", () => {
    const ui = render(`${RENOVATION}\nstate done=[]\neach items=costs as=c\n  check "{c.item}" bind=c.done`, { width: 600 });
    takeOut(ui, "Cabinets");
    // Every row is still listed, Cabinets too.
    expect(ui.findAll({ type: "check" })).toHaveLength(15);
    ui.press({ type: "check", text: "Sink" });
    const costs = ui.state.costs as Array<{ item: string; done?: boolean }>;
    expect(costs.find((c) => c.item === "Sink")!.done).toBe(true);
    expect(costs.filter((c) => c.done)).toHaveLength(1);
    expect(costs).toHaveLength(15);
    // Changing another row keeps Cabinets out.
    expect(texts(ui)).toContain("Without Cabinets");
    ui.destroy();
  });
});
