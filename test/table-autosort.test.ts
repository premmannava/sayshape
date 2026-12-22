/**
 * Every table sorts by itself: with no sort= or direction=, pressing a
 * header sorts by that column (numbers and dates largest or newest first,
 * text A to Z), again reverses it, and a third time restores the list's
 * order. The choice is view state: app state and the spec never change.
 */
import { describe, expect, it } from "vitest";
import { render, type Rendered } from "../src/testing";
import type { TableGeometry } from "../src/components/table";

const geo = (ui: Rendered): TableGeometry => ui.find("table").box!.data as TableGeometry;
const column = (ui: Rendered, ci: number) => geo(ui).rows.map((r) => r.cells[ci]!.full);
const clickDetail = (ui: Rendered, detail: string) => {
  const h = ui.hits.find((x) => x.detail === detail);
  expect(h, `a hit region for ${detail}`).toBeDefined();
  ui.click(h!.box.x + h!.box.w / 2, h!.box.y + h!.box.h / 2);
};
const sortHits = (ui: Rendered) => ui.hits.filter((h) => typeof h.detail === "string" && h.detail.startsWith("sort:"));

const ROWS = `state picked="" rows=[{id: "a", name: "Cedar", amount: 120, due: "2026-03-01"}, {id: "b", name: "alder", amount: 4500, due: "2026-11-20"}, {id: "c", name: "Birch", amount: null, due: ""}, {id: "d", name: "", amount: 90, due: "2025-12-31"}]`;
const TABLE = `${ROWS}
table items=rows key=id bind=picked on=notify:picked
  table-column "Name" field=name
  table-column "Amount" field=amount format=money
  table-column "Due" field=due format=date`;

describe("a table sorts by itself", () => {
  for (const width of [320, 600]) {
    it(`sorts numbers largest first, then smallest, then back, at ${width}px`, () => {
      const ui = render(TABLE, { width });
      const state = JSON.stringify(ui.state);
      expect(column(ui, 0)).toEqual(["Cedar", "alder", "Birch", ""]);
      clickDetail(ui, "sort:amount");
      expect(column(ui, 0)).toEqual(["alder", "Cedar", "", "Birch"]);
      clickDetail(ui, "sort:amount");
      // Blanks stay last either way.
      expect(column(ui, 0)).toEqual(["", "Cedar", "alder", "Birch"]);
      clickDetail(ui, "sort:amount");
      expect(column(ui, 0)).toEqual(["Cedar", "alder", "Birch", ""]);
      // Only view state changed.
      expect(JSON.stringify(ui.state)).toBe(state);
      ui.destroy();
    });
  }

  it("sorts text A to Z first, blanks last", () => {
    const ui = render(TABLE, { width: 600 });
    clickDetail(ui, "sort:name");
    expect(column(ui, 0)).toEqual(["alder", "Birch", "Cedar", ""]);
    clickDetail(ui, "sort:name");
    expect(column(ui, 0)).toEqual(["Cedar", "Birch", "alder", ""]);
    ui.destroy();
  });

  it("sorts dates newest first, by their value", () => {
    const ui = render(TABLE, { width: 600 });
    clickDetail(ui, "sort:due");
    expect(column(ui, 0)).toEqual(["alder", "Cedar", "", "Birch"]);
    ui.destroy();
  });

  it("starts high for a text column whose values are numbers or dates", () => {
    // dress=false: a plain text column (dressed, it would be a date column; see table-dress.test.ts).
    const ui = render(`state rows=[{d: "2024-01-02"}, {d: "2026-05-01"}, {d: "2025-07-07"}]\ntable items=rows dress=false\n  table-column "When" field=d`, { width: 600 });
    clickDetail(ui, "sort:d");
    expect(column(ui, 0)).toEqual(["2026-05-01", "2025-07-07", "2024-01-02"]);
    ui.destroy();
  });

  it("shows an arrow on the sorted column only", () => {
    const ui = render(TABLE, { width: 600 });
    const c = ui.sayshape.theme.colors;
    const arrows = () => ui.drawOps.filter((o) => o.op === "stroke" && (o.strokeStyle === c.ink || o.strokeStyle === c.muted)).length;
    ui.leave();
    ui.sayshape.renderNow();
    expect(geo(ui).columns.map((c) => c.sorted)).toEqual([null, null, null]);
    const atRest = arrows();
    clickDetail(ui, "sort:amount");
    ui.leave();
    ui.sayshape.renderNow();
    expect(geo(ui).columns.map((c) => c.sorted)).toEqual([null, "desc", null]);
    expect(arrows()).toBe(atRest + 1);
    ui.destroy();
  });

  it("keeps the totals row at the bottom and selection on the right row", () => {
    const ui = render(TABLE.replace("on=notify:picked", "on=notify:picked total=true"), { width: 600 });
    clickDetail(ui, "sort:amount");
    const g = geo(ui);
    expect(g.totals!.y).toBeGreaterThan(Math.max(...g.rows.map((r) => r.y)));
    expect(g.totals!.cells[1]!.full).toBe("$4,710");
    // The first row shown is now alder (b): pressing it selects b, and on= runs.
    clickDetail(ui, g.rows[0]!.detail!);
    expect(ui.state.picked).toBe("b");
    expect(ui.announcements.map((a) => a.text).join(" ")).toMatch(/picked/);
    ui.destroy();
  });

  it("sorts by keyboard, and tells screen readers the order", () => {
    const ui = render(TABLE, { width: 600 });
    ui.tab();
    expect(ui.sayshape.focus?.detail).toBe("sort:name");
    ui.key("Enter");
    expect(column(ui, 0)[0]).toBe("alder");
    const head = JSON.stringify(ui.accessibility());
    expect(head).toMatch(/ascending/);
    ui.destroy();
  });

  it("sorts every row, not only those in sight", () => {
    const many = Array.from({ length: 40 }, (_, i) => `{n: "R${i}", v: ${(i * 37) % 41}}`).join(", ");
    const ui = render(`state rows=[${many}]\ntable items=rows\n  table-column "N" field=n\n  table-column "V" field=v format=number`, { width: 600 });
    // Sorted while folded to its first rows, those are the top of every row; then all of them, in order.
    clickDetail(ui, "sort:v");
    expect(column(ui, 1).map(Number)).toEqual([40, 39, 38, 37, 36, 35, 34, 33]);
    clickDetail(ui, "rows:all");
    const vs = column(ui, 1).map(Number);
    expect(vs).toHaveLength(40);
    expect([...vs].sort((a, b) => b - a)).toEqual(vs);
    ui.destroy();
  });
});

describe("when a table doesn't sort by itself", () => {
  it("behaves exactly as before with sort= and direction=", () => {
    const ui = render(`${ROWS} by="" dir="asc"\ntable items=rows sort=by direction=dir\n  table-column "Name" field=name\n  table-column "Amount" field=amount format=money`, { width: 600 });
    clickDetail(ui, "sort:amount");
    expect(ui.state.by).toBe("amount");
    expect(ui.state.dir).toBe("asc");
    // Today's order: smallest first, missing last; empty text is a value there.
    expect(column(ui, 0)).toEqual(["", "Cedar", "alder", "Birch"]);
    ui.destroy();
  });

  it("leaves direction= alone, as before", () => {
    const ui = render(`${ROWS} dir="desc"\ntable items=rows direction=dir\n  table-column "Name" field=name`, { width: 600 });
    expect(sortHits(ui)).toEqual([]);
    ui.destroy();
  });

  it("is off with sortable=false", () => {
    const ui = render(`${ROWS}\ntable items=rows sortable=false\n  table-column "Name" field=name`, { width: 600 });
    expect(sortHits(ui)).toEqual([]);
    expect(ui.diagnostics).toEqual([]);
    ui.destroy();
  });

  it("is off for one page of a longer list, directly or through derive lines", () => {
    for (const spec of [
      `${ROWS}\ntable items={slice(rows, 0, 2)}\n  table-column "Name" field=name`,
      `${ROWS}\nderive page={slice(rows, 0, 2)}\ntable items=page\n  table-column "Name" field=name`,
      `${ROWS}\nderive page={slice(rows, 0, 2)}\nderive shown={filter(page, 'amount', 90)}\ntable items={shown}\n  table-column "Name" field=name`,
    ]) {
      const ui = render(spec, { width: 600 });
      expect(ui.diagnostics).toEqual([]);
      expect(sortHits(ui), spec).toEqual([]);
      ui.destroy();
    }
  });

  it("still sorts a list cut with take()", () => {
    const ui = render(`${ROWS}\ntable items={take(rows, 3)}\n  table-column "Name" field=name`, { width: 600 });
    expect(sortHits(ui)).toHaveLength(1);
    ui.destroy();
  });

  it("is off for a single row", () => {
    const ui = render(`state rows=[{n: "Only"}]\ntable items=rows\n  table-column "N" field=n`, { width: 600 });
    expect(sortHits(ui)).toEqual([]);
    ui.destroy();
  });

  it("is off inside a slide", () => {
    const ui = render(`${ROWS} at=0\ndeck bind=at\n  slide "Numbers"\n    table items=rows\n      table-column "Name" field=name`, { width: 600 });
    expect(ui.diagnostics).toEqual([]);
    expect(sortHits(ui)).toEqual([]);
    ui.destroy();
  });
});
