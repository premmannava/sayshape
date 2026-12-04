import { describe, expect, it } from "vitest";
import { EXIT_MS, MOVE_MS } from "../src/motion";
import { render, type Rendered } from "../src/testing";
import type { Box } from "../src/types";

const moving = (spec: string, opts: Parameters<typeof render>[1] = {}) => render(spec, { animate: true, clock: true, ...opts });
const idOf = (ui: Rendered, text: string) => ui.find({ text }).node.id;
const alphaOf = (ui: Rendered, text: string) => ui.drawOps.find((d) => d.op === "fillText" && d.args[0] === text)?.globalAlpha;
function boxes(ui: Rendered): Array<[string, number, number, number, number]> {
  const out: Array<[string, number, number, number, number]> = [];
  const walk = (b: Box) => { out.push([b.node.id, b.x, b.y, b.w, b.h]); b.children.forEach(walk); };
  if (ui.sayshape.boxes) walk(ui.sayshape.boxes);
  return out;
}
const regions = (ui: Rendered) => ui.hits.map((h) => [h.box.node.id, h.box.x, h.box.y, h.box.w, h.box.h, String(h.detail)]);

const LIST = `state todos=[{id: "a", t: "Alpha"}, {id: "b", t: "Bravo"}, {id: "c", t: "Charlie"}]
column
  each items=todos as=x key={x.id}
    button "{x.t}" on=remove:x`;

describe("motion on change", () => {
  it("slides what a removal moved and fades the removed item out, painting only", () => {
    const ui = moving(LIST);
    const still = render(LIST);
    const charlie = idOf(ui, "Charlie");
    expect(ui.sayshape.movingOf(charlie)).toBeNull();
    ui.press({ text: "Alpha" });
    still.press({ text: "Alpha" });
    // Charlie starts where it was (below), on its way up to its new place.
    expect(ui.sayshape.movingOf(charlie)!.dy).toBeGreaterThan(0);
    // Alpha is drawn fading where it was, but can't be pressed or read.
    ui.clock.advance(EXIT_MS / 2);
    const fading = alphaOf(ui, "Alpha");
    expect(fading).toBeGreaterThan(0);
    expect(fading).toBeLessThan(1);
    expect(boxes(ui)).toEqual(boxes(still));
    expect(regions(ui)).toEqual(regions(still));
    expect(ui.accessibility({ full: true })).toEqual(still.accessibility({ full: true }));
    expect(ui.textLayer.lines.map((l) => l.text)).toEqual(still.textLayer.lines.map((l) => l.text));
    ui.clock.advance(MOVE_MS);
    expect(ui.sayshape.movingOf(charlie)).toBeNull();
    expect(alphaOf(ui, "Alpha")).toBeUndefined();
    // Once still, the canvas fits its content again, and no more frames are asked for.
    expect(ui.sayshape.metrics.height).toBe(still.sayshape.metrics.height);
    let frames = 0;
    ui.sayshape.on("render", () => frames++);
    ui.clock.advance(1000);
    ui.sayshape.renderNow();
    expect(frames).toBe(0);
  });

  it("moves what's below a section that opens, its children with it", () => {
    const ui = moving(`state open=false\naccordion "More" bind=open\n  text "Hidden part"\ncard\n  text "Below"\ndeck\n  slide "One"\n    text "On a slide"`);
    const card = ui.find("card").node.id, below = idOf(ui, "Below");
    ui.press("accordion");
    expect(ui.sayshape.movingOf(card)!.dy).toBeLessThan(0);
    expect(ui.sayshape.movingOf(ui.find("deck").node.id)!.dy).toBeLessThan(0);
    // Children ride with what moved rather than sliding on their own, through a slide's scaling too.
    expect(ui.sayshape.movingOf(below)).toBeNull();
    expect(ui.sayshape.movingOf(idOf(ui, "On a slide"))).toBeNull();
  });

  it("doesn't move or fade on a new spec, a streamed line or a screen change", () => {
    const ui = moving(LIST);
    const charlie = idOf(ui, "Charlie");
    ui.sayshape.setSpec(LIST.replace(`{id: "a", t: "Alpha"}, `, ""), { resetState: true });
    ui.sayshape.renderNow();
    expect(ui.sayshape.movingOf(charlie)).toBeNull();
    expect(alphaOf(ui, "Alpha")).toBeUndefined();

    // While a spec streams in, changes don't move things (lines arriving would wobble).
    const stream = moving(LIST);
    stream.sayshape.beginStream({ keepState: true });
    stream.sayshape.push(LIST + "\n");
    stream.sayshape.renderNow();
    stream.press({ text: "Alpha" });
    expect(stream.sayshape.movingOf(idOf(stream, "Charlie"))).toBeNull();
    expect(alphaOf(stream, "Alpha")).toBeUndefined();

    const screens = moving(`text "Top" if={screen == "b"}\nscreen name=a\n  text "One" if={true}\n  button "Next" on=go:b\nscreen name=b\n  text "Two"\ntext "Footer"`);
    screens.press("button");
    expect(screens.drawOps.some((d) => d.op === "fillText" && d.args[0] === "One")).toBe(false);
    expect(screens.sayshape.movingOf(idOf(screens, "Footer"))).toBeNull();

    // A drag writes every frame: what it reflows follows at once.
    const drag = moving(`state n=1\nslider bind=n min=1 max=8\neach items={range(n)} as=i\n  text "Row {i}"\ntext "End"`);
    drag.drag("slider", 400);
    expect(drag.find({ text: "Row 3" })).toBeTruthy();
    expect(drag.sayshape.movingOf(idOf(drag, "End"))).toBeNull();
  });

  it("stays still with animate: false or reduced motion, and asks for no frames", () => {
    for (const ui of [render(LIST, { clock: true }), moving(LIST, { reducedMotion: true })]) {
      const charlie = idOf(ui, "Charlie");
      ui.press({ text: "Alpha" });
      expect(ui.sayshape.movingOf(charlie)).toBeNull();
      expect(alphaOf(ui, "Alpha")).toBeUndefined();
      expect(ui.clock.pending).toBe(0);
    }
  });
});
