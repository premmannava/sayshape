import { contrastRatio } from "../src/contrast";
import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { darkTheme, lightTheme, parseColor, systemDarkTheme, systemLightTheme, type Theme } from "../src/theme";
import { render } from "../src/testing";
import type { DrawOp } from "../src/testing/canvas";
import { buttonRadius } from "../src/components/input";

const FIXTURE = new URL("./fixtures/default-controls.json", import.meta.url);

/** The specs whose drawing in the default themes must not change. */
const SPECS: Record<string, string> = {
  primary: `button "Save" on=emit:save\n`,
  secondary: `button "Back" variant=secondary on=emit:back\n`,
  danger: `button "Delete" variant=danger on=emit:delete\n`,
  disabled: `button "Wait" disabled=true\n`,
  iconOnly: `button icon=trash label="Remove" variant=secondary on=emit:remove\n`,
  small: `button "Small" size=sm on=emit:s\n`,
  switchOn: `state a=true\nswitch "Email me" bind=a detail="Order updates only"\n`,
  switchOff: `state a=false\nswitch "Email me" bind=a\n`,
  checkOn: `state a=true\ncheck "I agree" bind=a\n`,
  checkOff: `state a=false\ncheck "I agree" bind=a\n`,
  radio: `state s="m"\nradio "Small" bind=s value=s\nradio "Medium" bind=s value=m\n`,
  slider: `state v=40\nslider "Up to {v}" bind=v\n`,
  segmented: `state view="Chart"\nsegmented bind=view options="Chart,Table,Map"\n`,
  menu: `menu "Actions" variant=primary\n  menu-item "Edit" on=emit:edit\n`,
  menuDots: `menu\n  menu-item "Edit" on=emit:edit\n`,
};

interface Capture { ops: DrawOp[]; arcs: number[][] }

/**
 * What a spec draws: every drawing call, and every arc and arcTo (a rounded
 * corner's radius is its last argument), which drawOps alone don't show.
 */
function capture(spec: string, theme: Theme, width = 360): Capture {
  const ui = render(spec, { theme, animate: false, width });
  const arcs: number[][] = [];
  const g = ui.canvas.getContext("2d") as unknown as Record<string, unknown>;
  const keep = (...args: number[]) => { arcs.push(args.map((n) => Math.round(n * 100) / 100)); };
  g.arcTo = keep;
  g.arc = keep;
  ui.sayshape.invalidate("paint");
  ui.sayshape.renderNow();
  const ops = ui.drawOps;
  ui.destroy();
  return { ops: JSON.parse(JSON.stringify(ops)) as DrawOp[], arcs };
}

function baseline(): Record<string, Capture> {
  const out: Record<string, Capture> = {};
  for (const [name, spec] of Object.entries(SPECS)) {
    out[`light:${name}`] = capture(spec, lightTheme);
    out[`dark:${name}`] = capture(spec, darkTheme);
  }
  return out;
}

describe("default themes draw controls exactly as before", () => {
  it("matches the recorded drawing of every control", () => {
    const now = baseline();
    if (process.env.UPDATE_CONTROLS) writeFileSync(FIXTURE, JSON.stringify(now, null, 1) + "\n");
    const was = JSON.parse(readFileSync(FIXTURE, "utf8")) as Record<string, Capture>;
    for (const name of Object.keys(was)) expect(now[name], name).toEqual(was[name]);
  });
});

const fillsOf = (cap: Capture) => cap.ops.filter((o) => o.op === "fill").map((o) => o.fillStyle);
const FILL = systemLightTheme.colors.accentFill!;
const ACCENT = systemLightTheme.colors.accent;

describe("pill buttons", () => {
  // Only the trait, so the check holds whatever corners the theme draws.
  const pills: Theme = { ...lightTheme, shapes: { buttons: "pill" } };
  const half = (lightTheme.control.height - 1) / 2;

  it("draws a button as a capsule: every corner's radius is half its height", () => {
    const cap = capture(`button "Save" on=emit:save\n`, pills);
    expect(cap.arcs).toHaveLength(4);
    for (const arc of cap.arcs) expect(arc[4]).toBe(half);
  });

  it("draws an icon-only button as a circle and a menu's trigger as a capsule", () => {
    // On a phone an icon-only button is a 44 px tap target.
    const icon = capture(`button icon=trash label="Remove" variant=secondary on=emit:remove\n`, pills);
    expect(icon.arcs.slice(0, 4).map((a) => a[4])).toEqual([21.5, 21.5, 21.5, 21.5]);
    const menu = capture(`menu "Actions" variant=primary\n  menu-item "Edit" on=emit:edit\n`, pills);
    expect(menu.arcs.slice(0, 4).map((a) => a[4])).toEqual([half, half, half, half]);
  });

  it("is the system theme's shape", () => {
    expect(buttonRadius(systemLightTheme, 43)).toBe(21.5);
    expect(buttonRadius(lightTheme, 43)).toBe(lightTheme.radius.md);
  });

  it("keeps whole labels in rows squeezed to their least widths", () => {
    const labels = ["Save", "Discard", "Share"];
    const spec = `row\n${labels.map((l) => `  button "${l}" variant=secondary on=emit:x\n`).join("")}`;
    for (const width of [240, 280]) {
      const ui = render(spec, { theme: systemLightTheme, animate: false, width });
      expect(ui.text(), `at ${width}`).toEqual(labels);
      ui.destroy();
    }
  });
});

describe("system theme: accentFill on fills that carry no text", () => {
  it("a primary button fills with the deeper accent, which its white label reads on", () => {
    const cap = capture(`button "Save" on=emit:save\n`, systemLightTheme);
    const fills = fillsOf(cap);
    // Brighter at the top, but only as far as the label still reads on.
    const stops = cap.ops.find((o) => o.op === "fill")!.gradientStops!.map((s) => s.color);
    expect(stops.at(-1)).toBe(ACCENT);
    for (const s of stops) expect(contrastRatio("#FFFFFF", s)!).toBeGreaterThanOrEqual(4.5);
    expect(fills).not.toContain(FILL);
  });

  it("a checked box, a switch that's on, a chosen radio and a slider fill with #007AFF", () => {
    expect(FILL).toBe("#007AFF");
    for (const spec of [
      `state a=true\ncheck "I agree" bind=a\n`,
      `state a=true\nswitch "Email me" bind=a\n`,
      `state s="m"\nradio "Medium" bind=s value=m\n`,
      `state v=40\nslider "Amount" bind=v\n`,
    ]) {
      const fills = fillsOf(capture(spec, systemLightTheme));
      expect(fills, spec).toContain(FILL);
      expect(fills, spec).not.toContain(ACCENT);
    }
  });

  it("dark, with no accentFill, fills with its one accent", () => {
    expect(fillsOf(capture(`state a=true\ncheck "I agree" bind=a\n`, systemDarkTheme))).toContain(systemDarkTheme.colors.accent);
  });
});

describe("native-style controls", () => {
  it("draws a 51 × 31 switch with a round white knob in a soft shadow", () => {
    const spec = `state a=true\nswitch "Email me" bind=a\n`;
    // Only the traits, so the track's corners are arcs whatever corners the theme draws.
    const cap = capture(spec, { ...systemLightTheme, shapes: { buttons: "pill", controls: "native" } });
    const knob = cap.ops.filter((o) => o.op === "fill" && o.fillStyle === systemLightTheme.colors.raised && o.shadow);
    expect(knob).toHaveLength(2);
    expect(Math.max(...knob.map((o) => o.shadow!.blur))).toBe(8);
    // The track's corners are half its 31 px height; the knob is two half circles, 31 - 4 across.
    expect(cap.arcs.slice(0, 4).map((a) => a[4])).toEqual([15.5, 15.5, 15.5, 15.5]);
    expect(cap.arcs.filter((a) => a.length === 5 && a[2] === 13.5).length).toBeGreaterThan(0);
    const ui = render(spec, { theme: systemLightTheme, animate: false });
    expect(ui.find("switch").box!.h).toBeGreaterThanOrEqual(31);
    ui.destroy();
  });

  it("outlines a switch that's off in the control color, for 3:1 against its card", () => {
    const cap = capture(`state a=false\nswitch "Email me" bind=a\n`, systemLightTheme);
    expect(cap.ops.some((o) => o.op === "stroke" && o.strokeStyle === systemLightTheme.colors.control)).toBe(true);
    expect(fillsOf(cap)).not.toContain(FILL);
  });

  it("draws the chosen segment as a glass bubble in a soft shadow, every label in ink", () => {
    const cap = capture(`state view="Chart"\nsegmented bind=view options="Chart,Table,Map"\n`, systemLightTheme);
    const thumb = cap.ops.filter((o) => o.op === "fill" && o.fillStyle === systemLightTheme.colors.raised && o.shadow);
    expect(thumb).toHaveLength(2);
    expect(Math.max(...thumb.map((o) => o.shadow!.blur))).toBe(10);
    const labels = cap.ops.filter((o) => o.op === "fillText");
    expect(labels.map((o) => o.fillStyle)).toEqual(Array(3).fill(systemLightTheme.colors.ink));
    expect(labels.find((o) => o.args[0] === "Chart")!.font).toMatch(/600/);
    expect(labels.find((o) => o.args[0] === "Table")!.font).toMatch(/500/);
  });

  it("lights the dark bubble with the ink, brightest at the top", () => {
    const ops = capture(`state view="Chart"\nsegmented bind=view options="Chart,Table"\n`, systemDarkTheme).ops.filter((o) => o.op === "fill");
    const at = ops.findIndex((o) => o.shadow);
    expect(ops.filter((o) => o.shadow)).toHaveLength(2);
    const [r, g, b] = parseColor(systemDarkTheme.colors.ink)!;
    expect(ops[at + 2]!.fillStyle).toBe(`rgba(${r}, ${g}, ${b}, 0.22)`);
  });

  it("still switches, chooses and ticks, and reads the same to a screen reader", () => {
    const spec = `state a=false view="Chart" b=false\nswitch "Email me" bind=a\nsegmented bind=view options="Chart,Table" label="View"\ncheck "Agree" bind=b\n`;
    const ui = render(spec, { theme: systemLightTheme, animate: false });
    const plain = render(spec, { theme: lightTheme, animate: false });
    for (const r of [ui, plain]) {
      r.press("switch");
      const table = r.hits.find((h) => h.box.node.type === "segmented" && h.detail === "Table")!;
      r.click(table.box.x + table.box.w / 2, table.box.y + table.box.h / 2);
      r.press("check");
      expect(r.state).toMatchObject({ a: true, view: "Table", b: true });
    }
    expect(ui.accessibility()).toEqual(plain.accessibility());
    ui.destroy();
    plain.destroy();
  });
});

describe("a capsule button's focus ring", () => {
  const ringOf = (theme: Theme) => {
    const ui = render(`button "Save" on=emit:save\n`, { theme, animate: false });
    const hit = ui.hits.find((h) => h.box.node.type === "button")!;
    const out = { ringRadius: hit.ringRadius, h: ui.findAll("button")[0]!.box!.h };
    ui.destroy();
    return out;
  };
  it("follows the capsule under buttons: pill", () => {
    const { ringRadius, h } = ringOf(systemLightTheme);
    expect(ringRadius).toBe(h / 2);
  });
  it("is left to the engine in the default themes", () => {
    expect(ringOf(lightTheme).ringRadius).toBeUndefined();
  });
});
