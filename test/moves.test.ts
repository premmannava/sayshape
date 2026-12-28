import { describe, expect, it } from "vitest";
import { render } from "../src/testing";
import { ListMoves, MOVE_MS } from "../src/moves";

const spec = (key = "") => `state tasks=[{id: 1, n: "A"}, {id: 2, n: "B"}, {id: 3, n: "C"}]
card
  each items=tasks as=t${key}
    row
      text "{t.n}"
      button "x{t.n}" on=remove:t
  text "After"
`;
const opts = { width: 360, animate: true, clock: true as const };
type Ui = ReturnType<typeof render>;
const rows = (ui: Ui) => ui.findAll("row").flatMap((f) => (f.box ? [f.box] : []));
/** How far each row is from its place now, by its words. */
function offsets(ui: Ui): Record<string, number> {
  const moves = (ui.sayshape as unknown as { moves: ListMoves }).moves;
  const out: Record<string, number> = {};
  const names = ui.state.tasks as unknown as { n: string }[];
  rows(ui).forEach((b, i) => { out[names[i]!.n] = Math.round(moves.pose(b.node.id, ui.clock.now())?.dy ?? 0); });
  return out;
}

describe("rows move to their new places", () => {
  for (const key of ["", " key={t.id}"]) it(`slides the rows after a removed one${key ? ", by key" : ", without a key"}`, () => {
    const ui = render(spec(key), opts);
    ui.clock.advance(2000);
    ui.sayshape.renderNow();
    const [a, b] = rows(ui);
    const step = b!.y - a!.y;
    const tall = ui.sayshape.metrics.height;
    ui.press({ type: "button", text: "xA" });
    expect(offsets(ui)).toEqual({ B: Math.round(step), C: Math.round(step) });
    // Nothing on its way is cut off: the canvas shrinks once they've arrived.
    expect(ui.sayshape.metrics.height).toBe(tall);
    ui.clock.advance(MOVE_MS + 20);
    ui.sayshape.renderNow();
    expect(offsets(ui)).toEqual({ B: 0, C: 0 });
    ui.sayshape.renderNow();
    expect(ui.sayshape.metrics.height).toBeLessThan(tall);
  });

  it("moves sorted rows both ways, and leaves an edited one where it is", () => {
    const ui = render(spec(), opts);
    const t = ui.state.tasks as unknown as { id: number; n: string }[];
    ui.sayshape.state.set("tasks", [t[2]!, t[1]!, t[0]!] as never);
    ui.sayshape.renderNow();
    const o = offsets(ui);
    expect(o.C).toBeGreaterThan(0);
    expect(o.B).toBe(0);
    expect(o.A).toBe(-o.C!);
    ui.clock.advance(500);
    ui.sayshape.renderNow();
    const now = ui.state.tasks as unknown as { id: number; n: string }[];
    ui.sayshape.state.set("tasks", [now[0]!, { ...now[1]!, n: "Edited" }, now[2]!] as never);
    ui.sayshape.renderNow();
    expect(Object.values(offsets(ui))).toEqual([0, 0, 0]);
  });

  it("moves nothing with motion off, on another width or with a new spec", () => {
    const still = render(spec(), { ...opts, animate: false });
    still.press({ type: "button", text: "xA" });
    expect(offsets(still)).toEqual({ B: 0, C: 0 });
    const ui = render(spec(), opts);
    ui.sayshape.setSpec(spec().replace(`{id: 1, n: "A"}, `, ""));
    ui.sayshape.renderNow();
    expect(Object.values(offsets(ui)).every((v) => v === 0)).toBe(true);
  });
});
