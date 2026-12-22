import { describe, expect, it, vi } from "vitest";
import { render, type Rendered } from "../src/testing";
import { ENTER_MS, lineShift, movedId } from "../src/motion";

// Element ids are `line:type`, so an edit that inserts or removes a line moves
// every id below it. What the engine keeps by id (a scroll offset, focus, the
// field being typed in, a closed dialog, an entrance already played) must move
// with its element.

const teams = Array.from({ length: 4 }, (_, i) => `{id: ${i + 1}, team: "Team number ${i + 1}", a: ${i}, b: ${i}, c: ${i}, d: ${i}, e: ${i}, f: ${i}, g: ${i}}`);
const cols = ["a", "b", "c", "d", "e", "f", "g"].map((k) => `  table-column "${k.toUpperCase()} long heading" field=${k} format=number`).join("\n");
const TABLE = `table items=rows key=id\n  table-column "Team" field=team\n${cols}\n`;
const offset = (ui: Rendered) => ui.sayshape.viewState(ui.find("table").node.id)?.x ?? 0;

function scrolled(spec: string): Rendered {
  const ui = render(spec, { width: 360 });
  const box = ui.find("table").box!;
  ui.wheel(box.x + 100, box.y + 40, 0, { deltaX: 120 });
  expect(offset(ui)).toBeGreaterThan(0);
  return ui;
}

describe("a spec edit moves what is kept by element id", () => {
  it("movedId moves the line of plain, report-part and each-copy ids", () => {
    const down = (n: number) => (n === 2 ? null : n + 1);
    expect(movedId("3:table", down)).toBe("4:table");
    expect(movedId("3.2:chart", down)).toBe("4.2:chart");
    expect(movedId("3:check#k1", down)).toBe("4:check#k1");
    expect(movedId("2:text", down)).toBeNull();
    expect(movedId("root", down)).toBe("root");
  });

  it("a table's scroll offset stays with the table when a line is inserted above it", () => {
    const ui = scrolled(`state rows=[${teams.join(", ")}]\n${TABLE}`);
    const before = offset(ui);
    ui.setSpec(`state rows=[${teams.join(", ")}]\ntext "Scores"\n${TABLE}`);
    expect(ui.find("table").node.id).toBe("3:table");
    expect(offset(ui)).toBe(before);
  });

  it("keyboard focus stays on the same element, not on one that moved into its old line", () => {
    const ui = render(`button "One" on=emit:one\nbutton "Two" on=emit:two\n`);
    ui.tab();
    ui.tab();
    expect(ui.focused?.text).toBe("Two");
    ui.setSpec(`text "Above"\nbutton "One" on=emit:one\nbutton "Two" on=emit:two\n`);
    expect(ui.focused?.text).toBe("Two");
    ui.key("Enter");
    expect(ui.emitted.at(-1)?.name).toBe("two");
  });

  it("a field being typed in stays open, with its text, when a line is inserted above it", () => {
    const ui = render(`state name=""\ninput bind=name label="Name"\n`);
    ui.type({ type: "input" }, "Ada");
    expect(ui.editor?.value).toBe("Ada");
    ui.setSpec(`state name=""\ntext "Who"\ninput bind=name label="Name"\n`);
    expect(ui.sayshape.editing?.node.id).toBe("3:input");
    ui.type({ type: "input" }, " L");
    expect(ui.state.name).toBe("Ada L");
  });

  it("a field being typed in stays open when lines both above and below it change", () => {
    const ui = render(`state name=""\ntext "Who"\ninput bind=name label="Name"\ntext "Thanks"\n`);
    ui.type({ type: "input" }, "Ada");
    ui.setSpec(`state name="" age=3\ntext "Who are you"\ninput bind=name label="Name"\ntext "Thanks!"\nbutton "Send" on=emit:send\n`);
    expect(ui.sayshape.editing?.node.id).toBe("3:input");
    ui.type({ type: "input" }, " L");
    expect(ui.state.name).toBe("Ada L");
  });

  it("lineShift keeps the unchanged lines between changed ones, and moves them", () => {
    const line = lineShift("a\nb\nc\nd\ne", "a2\nx\nb\nc\nd2\ne\nf");
    expect([1, 2, 3, 4, 5].map(line)).toEqual([null, 3, 4, null, 6]);
    // Repeated lines are matched in order, never crossed.
    const twice = lineShift("t\nu\nt\nv", "w\nt\nu\nt\nz");
    expect([1, 2, 3, 4].map(twice)).toEqual([2, 3, 4, null]);
  });

  it("a field being typed in stays open, focused, when only its own line changes to the same element", () => {
    const ui = render(`state q=""\ntext "Find a deal"\ninput "Search" bind=q\ntext "Results"\n`);
    ui.type({ type: "input" }, "fle");
    ui.setSpec(`state q=""\ntext "Find a deal"\ninput "Find" bind=q\ntext "Results"\n`);
    expect(ui.sayshape.editing?.node.id).toBe("3:input");
    expect(ui.focused?.type).toBe("input");
    ui.type({ type: "input" }, "et");
    expect(ui.state.q).toBe("fleet");
  });

  it("and when lines above and below it change too", () => {
    const ui = render(`state q=""\ntext "Find a deal"\ninput "Search" bind=q\ntext "Results"\n`);
    ui.type({ type: "input" }, "fle");
    ui.setSpec(`state q="" n=2\ntext "Find a deal fast"\ninput "Find" bind=q\ntext "Results so far"\nbutton "Go" on=emit:go\n`);
    expect(ui.sayshape.editing?.node.id).toBe("3:input");
    ui.type({ type: "input" }, "et");
    expect(ui.state.q).toBe("fleet");
  });

  it("a replaced table keeps its scroll offset when it stays a table in the same place", () => {
    const ui = scrolled(`state rows=[${teams.join(", ")}]\n${TABLE}`);
    const before = offset(ui);
    ui.setSpec(`state rows=[${teams.join(", ")}]\n${TABLE.replace("key=id", "key=id total=true")}`);
    expect(offset(ui)).toBe(before);
  });

  it("a field being typed in closes when its line becomes another element", () => {
    const ui = render(`state name=""\ninput bind=name label="Name"\n`);
    ui.type({ type: "input" }, "Ada");
    ui.setSpec(`state name=""\ntext "Name: {name}"\n`);
    expect(ui.sayshape.editing).toBeNull();
    expect(ui.state.name).toBe("Ada");
  });

  it("lineShift pairs a changed line with one of the same element at the same depth, in the same place", () => {
    const one = lineShift(`card\n  input "Search" bind=q\n  text "x"`, `card\n  input "Find" bind=q\n  text "x"`);
    expect(one(2)).toBe(2);
    // Another element, another depth, or one line turned into two: changed.
    expect(lineShift(`card\n  input "S" bind=q`, `card\n  select bind=q options="a,b"`)(2)).toBeNull();
    expect(lineShift(`card\n  input "S" bind=q\nx`, `card\ninput "S" bind=q\nx`)(2)).toBeNull();
    // Counted from either end of the changed run: a new line before it doesn't break the pairing.
    const added = lineShift(`a\ninput "S" bind=q\nz`, `a\ntext "New"\ninput "F" bind=q\nz`);
    expect(added(2)).toBe(3);
  });

  it("edits applied one setSpec at a time keep everything between them, in one parse and one frame", () => {
    const middle = Array.from({ length: 12 }, (_, i) => `text "Line ${i}" enter=rise`).join("\n");
    const start = `state rows=[${teams.join(", ")}]\n${middle}\n${TABLE}button "Go" on=emit:go\n`;
    const ui = render(start, { width: 360, animate: true, clock: true });
    ui.clock.advance(ENTER_MS * 4);
    const box = ui.find("table").box!;
    ui.wheel(box.x + 100, box.y + 40, 0, { deltaX: 120 });
    for (let i = 0; i < 30 && ui.focused?.text !== "Go"; i++) ui.tab();
    expect(ui.focused?.text).toBe("Go");
    // Read after tabbing: the headers are Tab stops (the table sorts), and focusing one scrolls it into view.
    const before = offset(ui);
    expect(before).toBeGreaterThan(0);
    // A derive near the top and a chart near the bottom: one setSpec per edit, nothing drawn between.
    const one = start.replace("\n", `\nderive n={count(rows)}\n`);
    const two = one.replace(`button "Go"`, `chart kind=bar items=rows x=team y=a enter=rise\nbutton "Go"`);
    const engine = ui.sayshape as unknown as { runParse(): void; runPaint(): void };
    const parses = vi.spyOn(engine, "runParse");
    const paints = vi.spyOn(engine, "runPaint");
    ui.sayshape.setSpec(one);
    ui.sayshape.setSpec(two);
    ui.sayshape.renderNow();
    expect(parses).toHaveBeenCalledTimes(1);
    expect(paints).toHaveBeenCalledTimes(1);
    expect(offset(ui)).toBe(before);
    expect(ui.focused?.text).toBe("Go");
    for (let i = 0; i < 12; i++) expect(ui.entrance({ text: `Line ${i}` })?.progress).toBe(1);
    expect(ui.entrance({ type: "chart" })?.progress).toBe(0);
  });
});
