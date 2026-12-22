/**
 * Tables that dress themselves (table-dress.ts): what a column doesn't say
 * is worked out from what it holds. A column's own format=, tone=, align= or
 * bar= wins, and dress=false turns it all off.
 */
import { describe, expect, it } from "vitest";
import { render, type Rendered } from "../src/testing";
import type { TableGeometry } from "../src/components/table";
import { statusTone } from "../src/components/table-dress";

const geo = (ui: Rendered): TableGeometry => ui.find("table").box!.data as TableGeometry;
const column = (ui: Rendered, ci: number) => geo(ui).rows.map((r) => r.cells[ci]!.full);
const clickDetail = (ui: Rendered, detail: string) => {
  const h = ui.hits.find((x) => x.detail === detail);
  expect(h, `a hit region for ${detail}`).toBeDefined();
  ui.click(h!.box.x + h!.box.w / 2, h!.box.y + h!.box.h / 2);
};
const table = (rows: string, columns: string[], props = "", title = "") =>
  render(`state rows=${rows}\ntable${title ? ` "${title}"` : ""} items=rows${props ? ` ${props}` : ""}\n${columns.map((c) => `  table-column ${c}`).join("\n")}`, { width: 600 });

const ORDERS = `[{ref: 10421, client: "Harbor", year: 2024, phone: 5550100, amount: 1200, placed: "2026-05-01", status: "Paid"}, {ref: 10422, client: "Pine", year: 2025, phone: 5550101, amount: 48500, placed: "2025-07-07", status: "Overdue"}, {ref: 10423, client: "Fern", year: 2023, phone: 5550102, amount: 300, placed: "2024-01-02", status: "Due"}, {ref: 10424, client: "Atlas", year: 2026, phone: 5550103, amount: 75, placed: "2026-02-10", status: "Shipped"}]`;
const COLS = [`"Ref" field=ref`, `"Client" field=client`, `"Year" field=year`, `"Phone" field=phone`, `"Amount" field=amount`, `"Placed" field=placed`, `"Status" field=status`];

describe("dressing columns", () => {
  it("writes numbers with separators, right-aligned, and leaves years, IDs and phone numbers as written", () => {
    const ui = table(ORDERS, COLS);
    const cols = geo(ui).columns;
    expect(column(ui, 4)).toEqual(["1,200", "48,500", "300", "75"]);
    expect(cols[4]!.align).toBe("right");
    expect(cols[4]!.format).toBe("number");
    expect(column(ui, 0)).toEqual(["10421", "10422", "10423", "10424"]);
    expect(column(ui, 2)).toEqual(["2024", "2025", "2023", "2026"]);
    expect(column(ui, 3)).toEqual(["5550100", "5550101", "5550102", "5550103"]);
    for (const ci of [0, 2, 3]) expect(cols[ci]!.format).toBe("text");
    ui.destroy();
  });

  it("writes YYYY-MM-DD text in the date format", () => {
    const ui = table(ORDERS, COLS);
    expect(column(ui, 5)).toEqual(["May 1, 2026", "Jul 7, 2025", "Jan 2, 2024", "Feb 10, 2026"]);
    ui.destroy();
  });

  it("uses money only when the header or title shows the dollar, never from a field's name", () => {
    expect(column(table(ORDERS, [`"Client" field=client`, `"Amount ($)" field=amount`]), 1)).toEqual(["$1,200", "$48,500", "$300", "$75"]);
    expect(column(table(ORDERS, [`"Client" field=client`, `"Amount" field=amount`], "", "Orders in USD"), 1)[0]).toBe("$1,200");
    // A price field in euros, or no currency at all: numbers, never a guessed currency.
    expect(column(table(ORDERS, [`"Client" field=client`, `"Price (€)" field=amount`]), 1)[0]).toBe("1,200");
    expect(column(table(ORDERS, [`"Client" field=client`, `"Price" field=amount`]), 1)[0]).toBe("1,200");
  });

  it("shows text amounts as written, lined up and sorted by their number", () => {
    const ui = table(`[{n: "a", p: "€900"}, {n: "b", p: "€1,200"}, {n: "c", p: "€35"}]`, [`"N" field=n`, `"Price" field=p`]);
    expect(column(ui, 1)).toEqual(["€900", "€1,200", "€35"]);
    expect(geo(ui).columns[1]!.align).toBe("right");
    clickDetail(ui, "sort:p");
    expect(column(ui, 1)).toEqual(["€1,200", "€900", "€35"]);
    clickDetail(ui, "sort:p");
    expect(column(ui, 1)).toEqual(["€35", "€900", "€1,200"]);
    ui.destroy();
  });

  it("draws a status column as badges, colored only for clear words", () => {
    const ui = table(ORDERS, COLS);
    expect(geo(ui).rows.map((r) => r.cells[6]!.badge)).toEqual(["good", "bad", "warn", "muted"]);
    expect(["Paid", "Done", "Due", "Late", "Overdue", "Failed", "In transit", "Open"].map(statusTone)).toEqual(["good", "good", "warn", "bad", "bad", "bad", "muted", "muted"]);
    ui.destroy();
  });

  it("finds a status column by its words when it isn't named for it, and never badges places or names", () => {
    const paid = table(`[{who: "A", paid: "Paid"}, {who: "B", paid: "Late"}]`, [`"Who" field=who`, `"Paid?" field=paid`]);
    expect(geo(paid).rows.map((r) => r.cells[1]!.badge)).toEqual(["good", "bad"]);
    const states = table(`[{city: "Austin", state: "Texas"}, {city: "Reno", state: "Nevada"}]`, [`"City" field=city`, `"State" field=state`]);
    expect(geo(states).rows.map((r) => r.cells[1]!.badge)).toEqual([undefined, undefined]);
  });

  it("never colors a rise or fall it dressed", () => {
    const ui = table(`[{n: "a", d: -5}, {n: "b", d: 3}]`, [`"N" field=n`, `"Change" field=d`]);
    const ink = ui.sayshape.theme.colors.ink, bad = ui.sayshape.theme.colors.bad;
    const drawn = ui.drawOps.find((o) => o.op === "fillText" && o.args[0] === "-5");
    expect(drawn?.fillStyle).toBe(ink);
    expect(drawn?.fillStyle).not.toBe(bad);
    ui.destroy();
  });

  it("puts bars on one main amount column with four or more rows and no negatives", () => {
    const bars = (ui: Rendered) => geo(ui).columns.map((c) => !!c.bar);
    expect(bars(table(ORDERS, [`"Client" field=client`, `"Amount ($)" field=amount`]))).toEqual([false, true]);
    // The money column, when there's one among numbers.
    expect(bars(table(ORDERS, [`"Client" field=client`, `"Ref" field=ref`, `"Amount ($)" field=amount`, `"Qty" field=year format=number`]))).toEqual([false, false, true, false]);
    // Two amounts and no money: which is the main one isn't clear, so neither.
    expect(bars(table(`[{a: 1, b: 2}, {a: 3, b: 4}, {a: 5, b: 6}, {a: 7, b: 8}]`, [`"A" field=a`, `"B" field=b`]))).toEqual([false, false]);
    // Three rows, a negative, or bar= written anywhere: none.
    expect(bars(table(`[{n: "a", v: 1}, {n: "b", v: 2}, {n: "c", v: 3}]`, [`"N" field=n`, `"V" field=v`]))).toEqual([false, false]);
    expect(bars(table(`[{n: "a", v: 1}, {n: "b", v: -2}, {n: "c", v: 3}, {n: "d", v: 4}]`, [`"N" field=n`, `"V" field=v`]))).toEqual([false, false]);
    expect(bars(table(ORDERS, [`"Client" field=client`, `"Amount ($)" field=amount bar=false`]))).toEqual([false, false]);
    // No room for one without squeezing the text: none.
    const narrow = render(`state rows=${ORDERS}\ntable items=rows\n  table-column "Client" field=client\n  table-column "Placed" field=placed\n  table-column "Amount ($)" field=amount\n  table-column "Status" field=status`, { width: 320 });
    expect(bars(narrow)).toEqual([false, false, false, false]);
  });

  it("leaves alone whatever a column says itself", () => {
    const ui = table(ORDERS, [`"Client" field=client`, `"Amount" field=amount format=text align=left`, `"Placed" field=placed format=text`, `"Status" field=status tone=client`]);
    expect(geo(ui).columns[1]!.align).toBe("left");
    expect(column(ui, 2)[0]).toBe("2026-05-01");
    expect(geo(ui).rows.map((r) => r.cells[3]!.badge)).toEqual([undefined, undefined, undefined, undefined]);
    ui.destroy();
  });

  it("sums a dressed number column in total=, but never a code column", () => {
    const ui = table(ORDERS, [`"Client" field=client`, `"Amount" field=amount`, `"Ref" field=ref`], "total=true");
    expect(geo(ui).totals!.cells.map((c) => c.full)).toEqual(["Total", "50,075", ""]);
    ui.destroy();
  });

  it("does none of it with dress=false", () => {
    const ui = table(ORDERS, COLS, "dress=false");
    expect(column(ui, 5)[0]).toBe("2026-05-01");
    expect(geo(ui).columns.every((c) => c.align === "left" && !c.bar)).toBe(true);
    expect(geo(ui).rows.every((r) => r.cells.every((c) => !c.badge))).toBe(true);
    ui.destroy();
  });
});

const MANY = (n: number) => `[${Array.from({ length: n }, (_, i) => `{id: "r${i}", name: "Row${i}", qty: ${(i * 37) % 53}}`).join(", ")}]`;
const LONG = (n: number, props = "") => `state pick="" rows=${MANY(n)}\ntable items=rows key=id${props ? ` ${props}` : ""}\n  table-column "Name" field=name\n  table-column "Qty" field=qty format=number`;

describe("long tables", () => {
  it("show their first 8 rows and Show all with the real count, over 10 rows", () => {
    const ui = render(LONG(50), { width: 600 });
    expect(geo(ui).rows).toHaveLength(8);
    expect(geo(ui).fold!.label).toBe("Show all 50");
    expect(ui.drawOps.some((o) => o.op === "fillText" && o.args[0] === "Show all 50")).toBe(true);
    const before = ui.find("table").box!.h;
    clickDetail(ui, "rows:all");
    expect(geo(ui).rows).toHaveLength(50);
    // The line stays, now to fold them again.
    expect(geo(ui).fold!.label).toBe("Show fewer");
    expect(ui.find("table").box!.h).toBeGreaterThan(before);
    // The choice is view state: app state is untouched.
    expect(ui.state).toEqual({ pick: "", rows: expect.any(Array) });
    ui.destroy();
  });

  it("show every row at 10 or fewer, and with dress=false", () => {
    expect(geo(render(LONG(10), { width: 600 })).rows).toHaveLength(10);
    expect(geo(render(LONG(50, "dress=false"), { width: 600 })).rows).toHaveLength(50);
  });

  it("sort every row, and keep totals, copied text and screen readers to every row", () => {
    const ui = render(LONG(50, "total=true"), { width: 600 });
    clickDetail(ui, "sort:qty");
    const all = Array.from({ length: 50 }, (_, i) => (i * 37) % 53).sort((a, b) => b - a);
    expect(column(ui, 1).map(Number)).toEqual(all.slice(0, 8));
    expect(geo(ui).totals!.cells[1]!.full).toBe(all.reduce((a, b) => a + b, 0).toLocaleString("en-US"));
    expect(ui.copyText()).toContain("Row49");
    const tree = JSON.stringify(ui.accessibility());
    expect(tree).toContain("Row49");
    expect(tree).toContain("Show all 50 rows");
    ui.destroy();
  });

  it("keep the totals row at the bottom of what's shown", () => {
    const ui = render(LONG(50, "total=true"), { width: 600 });
    const g = geo(ui);
    const last = g.rows[g.rows.length - 1]!;
    expect(g.totals!.y).toBe(last.y + last.h);
    expect(g.fold!.rect.y).toBeGreaterThanOrEqual(g.totals!.y + g.totals!.h);
    ui.destroy();
  });

  it("open Show all by keyboard", () => {
    const ui = render(LONG(50), { width: 600 });
    const focused = () => (ui.sayshape.focus as { detail?: unknown } | null)?.detail;
    for (let i = 0; i < 20 && focused() !== "rows:all"; i++) ui.tab();
    expect(focused()).toBe("rows:all");
    ui.key("Enter");
    expect(geo(ui).rows).toHaveLength(50);
    ui.destroy();
  });

  it("show every row when the selected row would be out of sight", () => {
    const ui = render(LONG(50, "bind=pick").replace('pick=""', 'pick="r30"'), { width: 600 });
    expect(geo(ui).rows).toHaveLength(50);
    ui.destroy();
  });
});
