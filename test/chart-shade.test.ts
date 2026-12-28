import { describe, expect, it } from "vitest";
import { render } from "../src/testing";
import { extendTheme, mixColors, systemDarkTheme, systemLightTheme, type Theme } from "../src/theme";

const PIE = `state r=[{n: "A", v: 5}, {n: "B", v: 3}]\nchart kind=donut items=r x=n y=v\n`;
const BAR = `state r=[{n: "A", v: 5}, {n: "B", v: 3}]\nchart kind=bar items=r x=n y=v\n`;
const LINE = `state r=[{n: "A", v: 5}, {n: "B", v: 3}]\nchart kind=line items=r x=n y=v\n`;
const starts = (spec: string, theme: Theme) => new Set(render(spec, { theme }).drawOps.filter((o) => o.op === "fill" && o.gradientStops).map((o) => o.gradientStops![0]!.color));

describe("shaded charts", () => {
  it("shade a person's own colors, and show none of the default ones", () => {
    const mine = { series1: "#C81E3A", series2: "#2E9BC6" };
    expect(starts(PIE, extendTheme(systemLightTheme, { colors: mine }))).toEqual(new Set(["#C81E3A", "#2E9BC6"]));
    expect(starts(PIE, extendTheme(systemDarkTheme, { colors: mine }))).toEqual(new Set(["#C81E3A", "#2E9BC6"].map((c) => mixColors(c, "#ffffff", 0.1))));
  });
  it("open in a brand's accent when that's all it gives", () => {
    expect(starts(BAR, extendTheme(systemLightTheme, { colors: { accent: "#C81E3A" } }))).toEqual(new Set(["#C81E3A"]));
  });
  it("are plain with charts: flat, in both kinds of page", () => {
    for (const t of [systemLightTheme, systemDarkTheme]) {
      const flat = extendTheme(t, { shapes: { charts: "flat" } });
      for (const spec of [PIE, BAR]) expect(starts(spec, flat).size).toBe(0);
      expect(render(LINE, { theme: flat }).diagnostics).toEqual([]);
    }
  });
});
