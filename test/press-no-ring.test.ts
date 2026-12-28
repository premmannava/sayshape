import { describe, expect, it } from "vitest";
import { render, type Rendered } from "../src/testing";

/**
 * The focus outline shows where the keyboard is. A press, by finger or mouse, never draws it: not when
 * it lands, and not when the browser gives the canvas focus, which for a finger comes after it lifts.
 */
const SPEC: Record<string, string> = {
  tabs: `state t="A"\ntabs bind=t\n  tab "A"\n    text "One"\n  tab "B"\n    text "Two"\n`,
  button: `button "Save" on=emit:save\n`,
  check: `state on=false\ncheck "Agree" bind=on\n`,
  switch: `state on=false\nswitch "Alerts" bind=on\n`,
  radio: `state pick="a"\nradio "Plan" bind=pick items={["a", "b"]}\n`,
  segmented: `state pick="a"\nsegmented "View" bind=pick options="a,b"\n`,
  stepper: `state n=1\nstepper "Guests" bind=n\n`,
  slider: `state n=1\nslider "Tip" bind=n min=0 max=10\n`,
  input: `state name=""\ninput "Name" bind=name\n`,
  select: `state pick="a"\nselect "Team" bind=pick items={["a", "b"]}\n`,
  "date-picker": `state due="2026-11-12"\ndate-picker "Due" bind=due\n`,
};

/** Strokes that show focus: the ring is two, a field's own border two more. */
const outlines = (ui: Rendered): number => {
  const focus = ui.sayshape.theme.colors.focus;
  const n = ui.drawOps.filter((o) => o.op === "stroke" && o.strokeStyle === focus).length;
  // A radio pressed on draws its circle in the same color, once.
  return ui.sayshape.spec.includes("\nradio ") ? Math.max(0, n - 1) : n;
};
const at = (ui: Rendered) => {
  const b = ui.sayshape.hitRegions.at(-1)!.box;
  return { clientX: b.x + b.w / 2, clientY: b.y + b.h / 2, pointerId: 1, button: 0 };
};
async function press(ui: Rendered, pointerType: "touch" | "mouse"): Promise<void> {
  const e = { ...at(ui), pointerType };
  ui.canvas.dispatch("pointermove", e);
  ui.canvas.dispatch("pointerdown", e);
  if (pointerType === "mouse") ui.canvas.dispatch("focus", {});
  ui.canvas.dispatch("pointerup", e);
  if (pointerType === "touch") {
    ui.canvas.dispatch("pointerleave", e);
    await new Promise((done) => setTimeout(done, 5));
    ui.canvas.dispatch("focus", {});
  }
  ui.sayshape.renderNow();
}

describe.each(Object.entries(SPEC))("%s", (_type, spec) => {
  for (const pointerType of ["touch", "mouse"] as const) {
    it(`draws no focus outline when pressed (${pointerType})`, async () => {
      const ui = render(spec, { width: 375, animate: false });
      const rest = outlines(ui);
      await press(ui, pointerType);
      expect(outlines(ui)).toBeLessThanOrEqual(rest);
    });
  }

  it("still draws it for the Tab key", () => {
    const ui = render(spec, { width: 375, animate: false });
    const rest = outlines(ui);
    ui.tab();
    expect(outlines(ui)).toBeGreaterThan(rest);
  });
});

it("gives a field being typed in no accent border when it was pressed, and one when Tab reached it", () => {
  const accents = (ui: Rendered) => ui.drawOps.filter((o) => o.op === "stroke" && o.strokeStyle === ui.sayshape.theme.colors.accent).length;
  const pressed = render(SPEC.input!, { width: 375, animate: false });
  pressed.press("input");
  expect(pressed.editor).toBeTruthy();
  expect(accents(pressed)).toBe(0);
  const tabbed = render(SPEC.input!, { width: 375, animate: false });
  tabbed.tab();
  expect(accents(tabbed)).toBeGreaterThan(0);
});
