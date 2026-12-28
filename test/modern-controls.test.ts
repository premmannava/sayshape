import { describe, expect, it } from "vitest";
import { contrastRatio } from "../src/contrast";
import { DIALOG_TINT, dialogTheme, POPUP_TINT, popupTheme } from "../src/glass";
import { blendOver } from "../src/scrim";
import { render, type Rendered } from "../src/testing";
import { darkTheme, lightTheme, systemDarkTheme, systemLightTheme } from "../src/theme";

const type = (ui: Rendered, t: string) => ui.hits.filter((h) => h.box.node.type === t);

describe("accordion", () => {
  const spec = `state open=false\naccordion "Returns" bind=open\n  text "Free returns within 30 days, unworn."\n  button "Start one" on=emit:start\ntext "Below"\n`;
  it("slides open: its height grows a frame at a time, and what's below moves with it", () => {
    const ui = render(spec, { width: 360, animate: true, clock: true });
    const h = () => ui.find("accordion").box!.h;
    const shut = h();
    const header = type(ui, "accordion")[0]!.box;
    ui.click(header.x + 20, header.y + 10);
    const heights: number[] = [];
    for (let i = 0; i < 8; i++) { ui.clock.advance(60); ui.sayshape.invalidate("paint"); ui.sayshape.renderNow(); heights.push(h()); }
    const open = heights.at(-1)!;
    expect(open).toBeGreaterThan(shut + 60);
    expect(heights[0]!).toBeGreaterThan(shut);
    expect(heights[0]!).toBeLessThan(open);
    expect([...heights].sort((a, b) => a - b)).toEqual(heights);
  });

  it("opens at once with motion off, and what's inside can be pressed", () => {
    const ui = render(spec, { width: 360 });
    const header = type(ui, "accordion")[0]!.box;
    ui.click(header.x + 20, header.y + 10);
    ui.press("button");
    expect(ui.emitted.map((e) => e.name)).toEqual(["start"]);
  });
});

describe("carousel", () => {
  const spec = `state page=0\ncarousel bind=page\n${["One", "Two", "Three"].map((t) => `  card\n    text "${t}"`).join("\n")}\n`;
  const swipe = (ui: Rendered, dx: number, cancel = false) => {
    const b = ui.find("carousel").box!, y = b.y + 20, x = b.x + b.w / 2;
    const at = (px: number) => ({ clientX: px, clientY: y, pointerId: 1, pointerType: "touch", button: 0 });
    ui.canvas.dispatch("pointerdown", at(x));
    ui.canvas.dispatch("pointermove", at(x + dx / 2));
    ui.canvas.dispatch("pointermove", at(x + dx));
    ui.canvas.dispatch(cancel ? "pointercancel" : "pointerup", at(x + dx));
    ui.sayshape.renderNow();
  };
  it("turns the page with a swipe, stops at the ends, and ignores a short or cancelled one", () => {
    const ui = render(spec, { width: 360 });
    swipe(ui, -20);
    expect(ui.state.page).toBe(0);
    swipe(ui, -120, true);
    expect(ui.state.page).toBe(0);
    swipe(ui, 120);
    expect(ui.state.page).toBe(0);
    swipe(ui, -120);
    expect(ui.state.page).toBe(1);
    swipe(ui, 120);
    expect(ui.state.page).toBe(0);
  });
});

it("a slider held down shows its value, unless its label already does", () => {
  const held = (label: string) => {
    const ui = render(`state n=40\nslider "${label}" bind=n\n`, { width: 360 });
    const b = type(ui, "slider")[0]!.box;
    ui.canvas.dispatch("pointerdown", { clientX: b.x + b.w * 0.4, clientY: b.y + b.h / 2, pointerId: 1, pointerType: "touch", button: 0 });
    ui.sayshape.renderNow();
    return ui.drawOps.filter((o) => o.op === "fillText" && o.args[0] === String(ui.state.n)).length;
  };
  expect(held("Budget")).toBe(1);
  expect(held("Budget: {n}")).toBe(0);
});

it.each([lightTheme, darkTheme, systemLightTheme, systemDarkTheme].map((t) => [t.name, t] as const))("words on floating glass read over anything behind it (%s)", (_n, theme) => {
  const worst = (tint: string, alpha: number, text: string) => Math.min(...[0, 255].map((l) => { const [r, g, b] = blendOver(tint, alpha, l); return contrastRatio(text, `rgb(${r}, ${g}, ${b})`)!; }));
  const popup = popupTheme(theme).colors, dialog = dialogTheme(theme).colors;
  for (const k of ["ink", "muted", "accent", "bad"] as const) expect(worst(popup.raised, POPUP_TINT, popup[k]), k).toBeGreaterThanOrEqual(4.5);
  for (const k of ["ink", "muted"] as const) expect(worst(dialog.raised, DIALOG_TINT, dialog[k]), k).toBeGreaterThanOrEqual(4.5);
  // A Delete button in a dialog stays the theme's own red.
  expect(dialog.bad).toBe(theme.colors.bad);
});
