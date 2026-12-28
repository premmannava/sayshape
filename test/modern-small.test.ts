/** Avatar's own colors, and pagination's bubble. */
import { describe, expect, it, vi } from "vitest";
import * as glass from "../src/components/glass-pill";
import { personColors } from "../src/components/content";
import { contrastRatio } from "../src/contrast";
import { render, type Rendered } from "../src/testing";
import { darkTheme, forcedColorsTheme, lightTheme, studioDarkTheme, studioLightTheme, systemDarkTheme, systemLightTheme, type Theme } from "../src/theme";

const NAMES = ["Ada Lovelace", "Jordan Reyes", "Sam Okafor", "Priya Shah", "Lee Chen", "Maria Garcia", "Tom Berg", "Yuki Sato"];
const THEMES = [lightTheme, darkTheme, studioLightTheme, studioDarkTheme, systemLightTheme, systemDarkTheme].map((t) => [t.name, t] as const);
const forced = (theme: Theme) => forcedColorsTheme(theme, (name) => ({ Canvas: "#000000", CanvasText: "#FFFFFF", Highlight: "#1AEBFF", HighlightText: "#000000" })[name] ?? "#FFFFFF");

describe("avatar colors", () => {
  it.each(THEMES)("gives people their own colors, with initials that read on them (%s)", (_n, theme) => {
    const colors = NAMES.map((n) => personColors(theme, n)!);
    expect(new Set(colors.map((c) => c.fill)).size).toBeGreaterThan(2);
    for (const c of colors) expect(contrastRatio(c.text, c.fill)!).toBeGreaterThanOrEqual(4.5);
    expect(personColors(theme, "Ada Lovelace")).toEqual(colors[0]);
  });

  it("draws the person's color, and a tone= when one is asked for", () => {
    const own = personColors(systemLightTheme, "Ada Lovelace")!;
    const fills = (spec: string) => render(spec, { theme: systemLightTheme }).drawOps.filter((o) => o.op === "fill").map((o) => o.fillStyle);
    expect(fills(`avatar "Ada Lovelace"\n`)).toContain(own.fill);
    expect(fills(`avatar "Ada Lovelace" tone=accent\n`)).toContain(systemLightTheme.colors.accent);
  });

  it("keeps the solid circle in forced colors", () => {
    expect(personColors(forced(systemLightTheme), "Ada Lovelace")).toBeNull();
  });
});

describe("pagination bubble", () => {
  const SPEC = `state page=2\npagination bind=page pages=5\n`;
  const bubble = vi.spyOn(glass, "paintGlassBubble");
  /** The centre of the glass bubble as last painted. */
  const bubbleAt = () => {
    const r = bubble.mock.calls[bubble.mock.calls.length - 1]![1];
    return r.x + r.w / 2;
  };
  const numberAt = (ui: Rendered, n: string) => Number(ui.drawOps.find((o) => o.op === "fillText" && o.args[0] === n)!.args[1]);

  it("sits on the chosen page and follows it", () => {
    const ui = render(SPEC, { width: 400, animate: false, theme: systemLightTheme });
    expect(bubbleAt()).toBeCloseTo(numberAt(ui, "2"), 0);
    const hit = ui.hits.find((h) => h.detail === 4)!;
    ui.click(hit.box.x + hit.box.w / 2, hit.box.y + hit.box.h / 2);
    expect(ui.state.page).toBe(4);
    expect(bubbleAt()).toBeCloseTo(numberAt(ui, "4"), 0);
  });

  it("writes the chosen number in ink, on a soft ink capsule", () => {
    const ui = render(SPEC, { theme: systemLightTheme });
    const c = systemLightTheme.colors;
    expect(ui.drawOps.find((o) => o.op === "fillText" && o.args[0] === "2")!.fillStyle).toBe(c.ink);
    expect(ui.drawOps.some((o) => o.op === "fill" && o.fillStyle === c.ink)).toBe(true);
    expect(ui.drawOps.some((o) => o.fillStyle === c.accent)).toBe(false);
  });
});
