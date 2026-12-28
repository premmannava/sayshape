import { describe, expect, it } from "vitest";
import { contrastRatio } from "../src/contrast";
import { capsuleRadius, quietOnTrack } from "../src/components/glass-pill";
import { render, type Rendered } from "../src/testing";
import { darkTheme, forcedColorsTheme, isDark, lightTheme, parseColor, studioDarkTheme, studioLightTheme, systemDarkTheme, systemLightTheme, type Theme } from "../src/theme";

const SPECS = {
  tabs: `state v="One"\ntabs bind=v\n  tab "One"\n  tab "Two"\n  tab "Three"\n`,
  segmented: `state v="One"\nsegmented bind=v options="One,Two,Three"\n`,
};
const shadows = (ui: Rendered) => ui.drawOps.filter((o) => o.op === "fill" && o.shadow);

describe.each(Object.entries(SPECS))("glass %s", (type, spec) => {
  it("draws one bubble, over the chosen part", () => {
    const ui = render(spec, { width: 400, animate: false });
    expect(shadows(ui)).toHaveLength(2); // its two shadows
    const hit = ui.hits.find((h) => h.box.node.type === type && h.detail === "Two")!;
    ui.click(hit.box.x + hit.box.w / 2, hit.box.y + hit.box.h / 2);
    expect(ui.state.v).toBe("Two");
    expect(shadows(ui)).toHaveLength(2);
  });

  it("is clear glass: nothing in it takes the accent", () => {
    const ui = render(spec, { width: 400, animate: false, theme: systemLightTheme });
    const [r, g, b] = parseColor(systemLightTheme.colors.accent)!;
    expect(JSON.stringify(ui.drawOps)).not.toContain(`rgba(${r}, ${g}, ${b}`);
    expect(ui.drawOps.some((o) => o.fillStyle === systemLightTheme.colors.accent)).toBe(false);
  });

  it("is a solid surface with a clear outline in forced colors", () => {
    const theme = forcedColorsTheme(systemLightTheme, (name) => ({ Canvas: "#000000", CanvasText: "#FFFFFF", Highlight: "#1AEBFF", HighlightText: "#000000" })[name] ?? "#FFFFFF");
    const ui = render(spec, { width: 400, animate: false, theme });
    expect(shadows(ui)).toHaveLength(0);
    expect(ui.drawOps.some((o) => o.op === "stroke" && o.strokeStyle === theme.colors.accent)).toBe(true);
  });
});

it.each([lightTheme, darkTheme, studioLightTheme, studioDarkTheme, systemLightTheme, systemDarkTheme].map((t) => [t.name, t] as const))(
  "a tab that isn't chosen reads on the page and on a card (%s)", (_n, theme: Theme) => {
    for (const bg of [theme.colors.surface, theme.colors.raised]) expect(contrastRatio(quietOnTrack(theme), bg)!).toBeGreaterThanOrEqual(4.5);
  });

it("keeps square corners in a sharp look, and is a capsule otherwise", () => {
  expect(capsuleRadius(systemLightTheme, 40)).toBe(20);
  expect(capsuleRadius({ ...systemLightTheme, radius: { sm: 3, md: 4, lg: 6 } }, 40)).toBe(4);
});

it.each([systemLightTheme, systemDarkTheme].map((t) => [t.name, t] as const))("over a gradient the glass is tinted away from the words, so they never read worse (%s)", (_n, theme) => {
  for (const fill of ["sky", "sunset", "dusk", "night", "accent"] as const) {
    const ui = render(`state v="One"\ncard fill=${fill}\n  tabs bind=v\n    tab "One"\n    tab "Two"\n`, { width: 400, animate: false, theme });
    const words = ui.drawOps.find((o) => o.op === "fillText" && o.args[0] === "One")!.fillStyle;
    const tint = isDark(words) ? "#FFFFFF" : "#000000";
    expect(ui.drawOps.some((o) => o.op === "fill" && o.fillStyle === tint), fill).toBe(true);
  }
});
