import { describe, expect, it } from "vitest";
import { render } from "../src/testing";

type Ui = ReturnType<typeof render>;
const words = (ui: Ui) => ui.drawOps.filter((o) => o.op === "fillText").map((o) => String(o.args[0]));
const step = (ui: Ui, ms: number) => { ui.clock.advance(ms); ui.sayshape.invalidate("paint"); ui.sayshape.renderNow(); };
const idle = (ui: Ui) => !(ui.sayshape as unknown as { dirty: { paint: boolean } }).dirty.paint;
const settle = (ui: Ui) => { for (let i = 0; i < 6; i++) step(ui, 200); };
const on = { animate: true, clock: true as const };
const FLOW = `state s=[{id: 1, t: "Filed", next: 2}, {id: 2, t: "Checked", next: 3}, {id: 3, t: "Paid"}]\nflow items=s label=t next=next\n`;
const PEOPLE = `state p=[{id: 1, name: "Top"}, {id: 2, parent: 1, name: "Middle"}, {id: 3, parent: 2, name: "Last"}]\n`;

describe("diagrams draw themselves once", () => {
  it.each([["flow", FLOW, "Filed", "Paid"], ["org chart", PEOPLE + "tree items=p kind=org\n", "Top", "Last"]])("%s: first level first, then still", (_n, spec, first, last) => {
    const ui = render(spec, on);
    step(ui, 100);
    expect(words(ui)).toContain(first);
    expect(words(ui)).not.toContain(last);
    step(ui, 3000);
    expect(words(ui)).toContain(last);
    expect(idle(ui)).toBe(true);
    // Without motion everything is there at once.
    expect(words(render(spec, { animate: true, reducedMotion: true }))).toContain(last);
  });
});

describe("heights glide", () => {
  it("a tree's branch unfolds and folds", () => {
    const ui = render(PEOPLE + `tree items=p open=1\ntext "After"\n`, on);
    settle(ui);
    const h = () => ui.find("tree").box!.h, before = h();
    ui.tab();
    ui.key("ArrowDown");
    ui.key("ArrowRight");
    step(ui, 60);
    const mid = h();
    settle(ui);
    expect(mid).toBeGreaterThan(before);
    expect(mid).toBeLessThan(h());
    expect(words(ui)).toContain("Last");
    ui.key("ArrowLeft");
    settle(ui);
    expect(h()).toBe(before);
    expect(idle(ui)).toBe(true);
  });
  it("tabs glide between heights when the tab changes", () => {
    const ui = render(`state v=b\ntabs bind=v\n  tab "A" value=a\n    text "One"\n    text "Two"\n    text "Three"\n  tab "B" value=b\n    text "One"\n`, on);
    settle(ui);
    const h = () => ui.find("tabs").box!.h, before = h();
    ui.press("tabs");
    step(ui, 60);
    const mid = h();
    settle(ui);
    expect(mid).toBeGreaterThan(before);
    expect(mid).toBeLessThan(h());
    expect(idle(ui)).toBe(true);
  });
});
