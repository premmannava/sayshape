import { describe, expect, it } from "vitest";
import { lightTheme, mixColors, systemDarkTheme, systemLightTheme } from "../src/theme";
import { render } from "../src/testing";

/** The fills an element drew, with the theme given. */
function fills(spec: string, theme = systemLightTheme): string[] {
  const ui = render(spec, { theme, animate: false });
  const out = ui.drawOps.filter((o) => o.op === "fill").map((o) => String(o.fillStyle));
  ui.destroy();
  return out;
}

describe("system theme: the bright blue fills what carries no text", () => {
  it("a progress bar fills in accentFill", () => {
    expect(fills(`progress value=0.6\n`)).toContain("#007AFF");
  });

  it("a chart's only series draws in series 1, the same bright blue as sliders and progress bars", () => {
    const spec = `state rows=[{m: "Jan", v: 3}, {m: "Feb", v: 5}]\nchart kind=bar items=rows x=m y=v\n`;
    const ui = render(spec, { theme: systemLightTheme });
    const starts = ui.drawOps.filter((o) => o.op === "fill").map((o) => o.gradientStops?.[0]?.color);
    expect(starts).toContain(systemLightTheme.colors.series1);
    expect(systemLightTheme.colors.series1).toBe(systemLightTheme.colors.accentFill);
    expect(fills(spec)).not.toContain(systemLightTheme.colors.accent);
  });

  it("a labelled primary button keeps the deeper accent, where its white label reads at 4.5:1", () => {
    const ops = render(`button "Save" variant=primary\n`, { theme: systemLightTheme }).drawOps;
    expect(ops.find((o) => o.op === "fill" && o.gradientStops)?.gradientStops?.at(-1)?.color).toBe(systemLightTheme.colors.accent);
  });

  it("themes without accentFill draw as before", () => {
    expect(fills(`progress value=0.6\n`, lightTheme)).toContain(lightTheme.colors.accent);
  });

  it("dark has one blue, with a dark label on it", () => {
    expect(systemDarkTheme.colors.accentFill).toBeUndefined();
    // The bar is shaded from a little lighter than the accent.
    expect(fills(`progress value=0.6\n`, systemDarkTheme)).toContain(mixColors(systemDarkTheme.colors.accent, "#ffffff", 0.1));
  });
});
