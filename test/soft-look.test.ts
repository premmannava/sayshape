import { describe, expect, it } from "vitest";
import { buttonTop, iconTile, noticeColors, outlineFree } from "../src/components/soft";
import { contrastRatio } from "../src/contrast";
import { ICON_NAMES } from "../src/icons";
import { render } from "../src/testing";
import { extendTheme, forcedColorsTheme, lightTheme, systemDarkTheme, systemLightTheme, type Theme } from "../src/theme";

const BRAND = "#7A1FA2";
const themes: Array<[string, Theme]> = [
  ["light", systemLightTheme], ["dark", systemDarkTheme],
  ["branded light", extendTheme(systemLightTheme, { colors: { accent: BRAND } })],
];
const lines = (spec: string, theme: Theme) => render(spec, { theme }).drawOps.filter((o) => o.op === "stroke" && o.strokeStyle === theme.colors.line).length;

describe.each(themes)("the soft look, %s", (_n, theme) => {
  const c = theme.colors;
  it("keeps words and icons readable on its shades", () => {
    for (const color of [c.accent, c.bad]) expect(contrastRatio(c.onAccent, buttonTop(theme, color, c.onAccent))!).toBeGreaterThanOrEqual(4.5);
    for (const icon of ICON_NAMES) { const t = iconTile(theme, icon); expect(contrastRatio(t.ink, t.top)!, icon).toBeGreaterThanOrEqual(3); }
    for (const tone of [c.accent, c.good, c.warnFill, c.bad]) {
      const n = noticeColors(theme, tone);
      expect(contrastRatio(c.ink, n.fill)!).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(n.quiet, n.fill)!).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(theme.colors.onAccent, tone)!, tone).toBeGreaterThanOrEqual(3);
    }
  });
  it("draws cards without an outline, and a card in a card in a color of its own", () => {
    expect(lines(`card\n  text "Hi"\n`, theme)).toBe(0);
    const fills = new Set(render(`card\n  card\n    text "Hi"\n`, { theme }).drawOps.filter((o) => o.op === "fill").map((o) => o.fillStyle));
    expect(fills.size).toBeGreaterThanOrEqual(2);
  });
});

const CHART = `state p=[{id: 1, name: "Ana Ruiz", role: "COO"}, {id: 2, parent: 1, name: "Ben Okafor", role: "Claims"}]\n`;
const words = (spec: string, theme: Theme, width = 600) => render(spec, { theme, width }).drawOps.filter((o) => o.op === "fillText").map((o) => String(o.args[0]));

describe("the rest of the soft look", () => {
  it("draws accordions and flow steps without outlines", () => {
    for (const t of [systemLightTheme, systemDarkTheme]) {
      expect(lines(`accordion "Returns"\n  text "30 days"\n`, t)).toBe(0);
      expect(lines(`state s=[{id: 1, t: "Filed", next: 2}, {id: 2, t: "Paid"}]\nflow items=s label=t next=next\n`, t)).toBe(0);
    }
  });
  it("puts initials on people in trees, and never on folders or in other looks", () => {
    expect(words(CHART + `tree items=p detail=role kind=org\n`, systemLightTheme)).toContain("AR");
    expect(words(CHART + `tree items=p detail=role open=2\n`, systemLightTheme)).toEqual(expect.arrayContaining(["AR", "BO"]));
    expect(words(CHART + `tree items=p detail=role open=2\n`, lightTheme)).not.toContain("AR");
    const folders = `state p=[{id: 1, name: "Claims files", size: "2 GB"}, {id: 2, parent: 1, name: "Q3 Reports", size: "1 GB"}]\ntree items=p detail=size open=2\n`;
    expect(words(folders, systemLightTheme)).not.toContain("CF");
  });
});

describe("where outlines stay", () => {
  it("a page the same color as its cards, Hairline chats, and Windows Contrast Themes", () => {
    const flatPage = extendTheme(systemLightTheme, { colors: { surface: "#FFFFFF" } });
    const chat = { ...systemLightTheme, surfaces: "lines" as const };
    const forced = forcedColorsTheme(systemLightTheme, (n) => (n === "Canvas" ? "#000000" : "#FFFFFF"));
    for (const t of [flatPage, chat, forced]) { expect(outlineFree(t)).toBe(false); expect(lines(`card\n  text "Hi"\n`, t)).toBeGreaterThan(0); }
  });
  it("and the look can be turned off", () => {
    expect(lines(`card\n  text "Hi"\n`, extendTheme(systemLightTheme, { shapes: { depth: "flat" } }))).toBeGreaterThan(0);
  });
});
