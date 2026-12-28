import { describe, expect, it } from "vitest";
import { render, type Rendered } from "../src/testing";

const filler = Array.from({ length: 14 }, (_, i) => `text "Line ${i}"`).join("\n");
const SELECT = `state team="b"\nselect "Team" bind=team items={["a", "b", "c"]}\n${filler}\n`;
const DIALOG = `state show=false n=5\nbutton "Open" on=set:show:true\n${filler}\ndialog "Delete it?" bind=show\n  text "This can't be undone."\n  slider "Amount" bind=n min=0 max=10\n  button "Yes" on=emit:yes\n`;
const VIEW = { top: 0, bottom: 560 };
const phone = { width: 375, sheets: true, viewport: VIEW };

const at = (x: number, y: number) => ({ clientX: x, clientY: y, pointerId: 1, pointerType: "touch", button: 0 });
/** A finger from y down (or up) by dy, as a phone sends it. Returns whether the page was kept from scrolling. */
function pull(ui: Rendered, x: number, y: number, dy: number, end = "pointerup"): boolean {
  const c = ui.canvas, touch = (py: number) => ({ touches: [{ clientX: x, clientY: py }], cancelable: true });
  c.dispatch("pointerdown", at(x, y));
  c.dispatch("touchstart", touch(y));
  let kept = true;
  for (let i = 1; i <= 5; i++) { c.dispatch("pointermove", at(x, y + (dy * i) / 5)); kept = c.dispatch("touchmove", touch(y + (dy * i) / 5)) && kept; ui.sayshape.renderNow(); }
  c.dispatch(end, at(x, y + dy));
  c.dispatch("touchend", { touches: [] });
  ui.sayshape.renderNow();
  return kept;
}
const area = (ui: Rendered) => ui.sayshape.openPopupInfo?.area ?? null;

describe("a list as a bottom sheet", () => {
  it("sits at the bottom of what's in sight, across the screen, and a tap still chooses", () => {
    const ui = render(SELECT, phone);
    ui.press("select");
    const a = area(ui)!;
    expect(a.y + a.h).toBe(VIEW.bottom - 8);
    expect([a.x, a.w]).toEqual([8, 375 - 16]);
    const first = ui.sayshape.openPopupInfo!.regions[0]!.box;
    ui.click(first.x + 40, first.y + first.h / 2);
    expect(ui.state.team).toBe("a");
    expect(area(ui)).toBeNull();
  });

  it("closes when it's pulled down far enough, choosing nothing, and never scrolls the page", () => {
    const ui = render(SELECT, phone);
    ui.press("select");
    const a = area(ui)!;
    expect(pull(ui, 180, a.y + 20, 30)).toBe(true);
    expect(area(ui)).not.toBeNull();
    pull(ui, 180, a.y + 20, 200, "pointercancel");
    expect(area(ui)).not.toBeNull();
    pull(ui, 180, a.y + 20, 200);
    expect(area(ui)).toBeNull();
    expect(ui.state.team).toBe("b");
  });

  it("with motion, slides out before it closes", () => {
    const ui = render(SELECT, { ...phone, animate: true, clock: true });
    ui.press("select");
    ui.clock.advance(400);
    pull(ui, 180, area(ui)!.y + 20, 200);
    expect(area(ui)).not.toBeNull();
    ui.clock.advance(400);
    ui.sayshape.renderNow();
    expect(area(ui)).toBeNull();
  });

  it("opens in place where there's no room for a sheet, or with sheets off", () => {
    for (const o of [{ ...phone, viewport: { top: 0, bottom: 200 } }, { ...phone, sheets: false }]) {
      const ui = render(SELECT, o);
      ui.press("select");
      expect(area(ui)!.x).toBeGreaterThan(8);
    }
  });
});

describe("a dialog as a bottom sheet", () => {
  const open = (o = phone) => { const ui = render(DIALOG, o); ui.press({ type: "button", text: "Open" }); return ui; };
  const box = (ui: Rendered) => ui.hits.find((h) => h.box.node.type === "dialog")!.box;

  it("a pull on its words closes it; one on its slider moves the slider instead", () => {
    const ui = open();
    const slider = ui.hits.find((h) => h.box.node.type === "slider")!.box;
    pull(ui, slider.x + slider.w / 2, slider.y + 10, 200);
    expect(ui.state.show).toBe(true);
    pull(ui, 60, box(ui).y + 10, 200);
    expect(ui.state.show).toBe(false);
  });

  it("a pull that starts on a button closes it without pressing the button", () => {
    const ui = open();
    const yes = ui.hits.find((h) => h.box.node.type === "button")!.box;
    pull(ui, yes.x + yes.w / 2, yes.y + 10, 200);
    expect(ui.state.show).toBe(false);
    expect(ui.emitted).toEqual([]);
  });

  it("goes to the middle, as before, when it's too tall for a sheet", () => {
    const ui = open({ ...phone, viewport: { top: 0, bottom: 260 } });
    expect(ui.state.show).toBe(true);
    expect(box(ui).y).toBeGreaterThanOrEqual(0);
  });
});
