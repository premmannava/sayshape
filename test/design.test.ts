import { describe, expect, it } from "vitest";
import { darkTheme, forcedColorsTheme, lightTheme, studioDarkTheme, studioLightTheme, type Theme } from "../src";
import { contrastRatio, worstContrast } from "../src/contrast";
import { fillOf, fillSamples, type FillName } from "../src/fills";
import { applyLook, LOOK_EXTRAS } from "../src/look";
import { pageOf, type PaletteName } from "../src/palettes";
import { FORMATS, FORMAT_NAMES } from "../src/components/card-format";
import { overImageTheme, overPaleImageTheme, blendOver, scrimAlpha, luminance } from "../src/scrim";
import { lumOf } from "../src/contrast";
import { qrModules } from "../src/qr";
import { parse } from "../src/parser";
import { coreComponents } from "../src/components";
import { Registry } from "../src/registry";
import { designGuide, guideSections, languageGuide } from "../src/prompt";
import { render } from "./teal";

const reg = new Registry([...coreComponents]);
const THEMES: Array<[string, Theme]> = [["light", lightTheme], ["dark", darkTheme], ["studio light", studioLightTheme], ["studio dark", studioDarkTheme]];
const PALETTES = Object.keys(LOOK_EXTRAS.palette) as PaletteName[], BACKDROPS = Object.keys(LOOK_EXTRAS.backdrop) as FillName[];
const TEXT = ["ink", "muted", "accent", "good", "warn", "bad"] as const;
const SHOWN = ["control", "focus", "series1", "series2", "series3", "series4", "series5", "series6"] as const;

describe.each(THEMES)("palettes and backdrops on the %s theme", (_n, theme) => {
  const reads = (t: Theme, bgs: string[]) => {
    for (const k of TEXT) expect(worstContrast(t.colors[k], bgs), k).toBeGreaterThanOrEqual(4.5);
    for (const k of SHOWN) expect(worstContrast(t.colors[k], bgs), k).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(t.colors.onAccent, t.colors.accent), "onAccent").toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(t.colors.onAccent, t.colors.accent2), "onAccent 2").toBeGreaterThanOrEqual(4.5);
  };
  it.each(PALETTES)("palette=%s reads at AA on the page and on cards, alone and with every backdrop", (palette) => {
    const t = applyLook(theme, { palette });
    reads(t, [t.colors.surface, t.colors.raised]);
    expect(pageOf(t)?.fill).toBeNull();
    for (const backdrop of BACKDROPS) {
      const b = applyLook(theme, { palette, backdrop }), page = pageOf(b)!;
      const f = fillOf(page.base, page.fill!)!;
      reads(b, [...fillSamples(f.from, f.to), b.colors.raised]);
    }
  });
  it.each(BACKDROPS)("backdrop=%s alone reads at AA everywhere on it", (backdrop) => {
    const b = applyLook(theme, { backdrop }), page = pageOf(b)!, f = fillOf(page.base, page.fill!)!;
    reads(b, [...fillSamples(f.from, f.to), b.colors.raised]);
  });
  it("dark words read over a black and a white photo with wash=light", () => {
    const t = overPaleImageTheme(theme), a = scrimAlpha(t);
    for (const level of [0, 255]) {
      const bg = luminance(...blendOver(t.colors.surface, a, level));
      for (const k of TEXT) expect((bg + 0.05) / (lumOf(t.colors[k])! + 0.05), k).toBeGreaterThanOrEqual(4.5);
    }
    expect(overImageTheme(theme)).not.toBe(t);
  });
});

describe("a look's palette and backdrop", () => {
  it("leave everything as it was when they aren't used, and a person's forced colors alone", () => {
    expect(applyLook(darkTheme, {})).toBe(darkTheme);
    expect(pageOf(applyLook(darkTheme, { mood: "bold" }))).toBeUndefined();
    const forced = forcedColorsTheme(darkTheme, (n) => (n === "Canvas" ? "#000000" : "#ffffff"));
    const t = applyLook(forced, { palette: "warm", backdrop: "dusk" });
    expect(t.colors).toEqual(forced.colors);
    expect(pageOf(t)).toBeUndefined();
  });
  it("are read from a spec, warn about a name they don't have, and keep room at the page's edge", () => {
    expect(parse(`look palette=warm backdrop=dusk\ntext "Hi"`, reg).diagnostics).toEqual([]);
    expect(parse(`look palette=teal\ntext "Hi"`, reg).diagnostics[0]!.message).toContain("warm");
    const ui = render(`look palette=warm\ntext "Hi"`, { width: 400, padding: 4 });
    expect(ui.find("text").box!.x).toBe(20);
    expect(render(`text "Hi"`, { width: 400, padding: 4 }).find("text").box!.x).toBe(4);
  });
});

describe("format", () => {
  it.each(FORMAT_NAMES)("%s keeps its shape where there is room", (format) => {
    const b = render(`card format=${format}\n  text "Maya"\n  spacer\n  text "Phoenix"`, { width: 900 }).find("card").box!;
    expect(b.w).toBeCloseTo(FORMATS[format].max, 0);
    expect(b.w / b.h).toBeCloseTo(FORMATS[format].ratio, 1);
    // The spacer took what was left: the last line sits at the bottom.
    expect(b.y + b.h - (b.children[2]!.y + b.children[2]!.h)).toBeCloseTo(b.children[0]!.y - b.y, -0.5);
  });
  it("grows rather than cut words on a narrow screen, and shapes a picture too", () => {
    const tall = render(`card format=wide\n  text "${"many words ".repeat(60)}"`, { width: 300 }).find("card").box!;
    expect(tall.h).toBeGreaterThan(tall.w);
    const p = render(`image "Hills" src=/a.jpg format=story\n  text "Hi"`, { width: 900 }).find("image").box!;
    expect(p.w / p.h).toBeCloseTo(9 / 16, 1);
  });
});

describe("qr", () => {
  it("has the standard's size for its length, finder marks, and no code for text that is too long", () => {
    expect(qrModules("https://sayshape.dev")!.length).toBe(25);
    expect(qrModules("x".repeat(200))!.length).toBe(57);
    expect(qrModules("x".repeat(400))).toBeNull();
    expect(qrModules("")).toBeNull();
    const g = qrModules("Hello")!;
    expect(g[0]!.slice(0, 8)).toEqual([true, true, true, true, true, true, true, false]);
  });
  it("writes the address under the code, and says it to a screen reader", () => {
    const ui = render(`qr "https://example.com/menu" label="Scan me"`, { width: 400 });
    expect((ui.find("qr").box!.data as { where: string[] }).where).toEqual(["example.com/menu"]);
    expect(ui.find("qr").box!.w).toBeLessThan(230);
  });
});

describe("the guide", () => {
  it.each(["full", "compact"] as const)("%s: says nothing of these until asked, then adds a short section", (mode) => {
    const usual = languageGuide(reg, { mode, look: true, pictures: true, scale: true });
    for (const word of ["palette=", "backdrop=", "wash=", "format=business", "qr "]) expect(usual).not.toContain(word);
    const asked = languageGuide(reg, { mode, look: true, pictures: true, scale: true, design: true });
    expect(guideSections(reg, { mode, design: true }).find((s) => s.name === "design")?.text).toBe(designGuide(mode));
    expect((asked.length - usual.length) / 4).toBeLessThanOrEqual(mode === "compact" ? 200 : 275);
  });
});
