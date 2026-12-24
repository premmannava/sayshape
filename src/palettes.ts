/**
 * Color sets a spec can choose by name (look palette=warm) and the gradients
 * a whole page can sit on (look backdrop=dusk). Opt-in: nothing here is used
 * unless a spec asks, and the guide names them only with GuideOptions.design.
 *
 * A spec still never holds a color: it names a set kept here, each with a
 * light and a dark side (the host theme's own side is used). Text is lifted
 * until it reads at AA on the page and on cards, and lines, controls and
 * chart colors until they show at 3:1.
 */
import { contrastRatio, liftUntil, worstContrast } from "./contrast";
import { fillOf, fillSamples, type FillName } from "./fills";
import { isForcedColors, SCRIM_CONTRAST } from "./scrim";
import { isDarkTheme, mixColors, type DeepPartial, type Theme } from "./theme";

export const PALETTE_OPTIONS = {
  warm: "terracotta and amber on cream: food, homes, handmade",
  bold: "violet and hot pink: launches, events, music",
  soft: "dusty rose and lavender: weddings, beauty, wellness",
  cool: "clear blues: travel, finance, health",
  gold: "gold on ivory or black: invitations, fine dining, awards",
  mono: "black and white with one orange: editorial, architecture",
} as const;
export type PaletteName = keyof typeof PALETTE_OPTIONS;

export const BACKDROP_OPTIONS = {
  sky: "pale to clear blue",
  sunset: "amber into rose",
  dusk: "violet into blue",
  night: "deep navy into violet, dark whatever the app's theme",
  accent: "the interface's own main color",
} as const satisfies Record<FillName, string>;

interface Side { surface: string; raised: string; ink: string; muted: string; accent: string; accent2?: string; series: readonly [string, string, string, string, string, string] }

const PALETTES: Record<PaletteName, { light: Side; dark: Side }> = {
  warm: {
    light: { surface: "#FBF3E9", raised: "#FFFCF8", ink: "#33211A", muted: "#79594A", accent: "#B4461F", series: ["#B4461F", "#C98A16", "#7A3B69", "#4F6FA8", "#D0705A", "#8A6A4F"] },
    dark: { surface: "#1C1310", raised: "#2A1D18", ink: "#FBEFE6", muted: "#CDB3A3", accent: "#FF9A62", series: ["#FF9A62", "#F2C14E", "#D08BC0", "#8FAEE6", "#F07F7A", "#C9A88D"] },
  },
  bold: {
    light: { surface: "#FFFFFF", raised: "#F7F4FF", ink: "#160F33", muted: "#5D5579", accent: "#5B21D6", accent2: "#C2187A", series: ["#5B21D6", "#E0218A", "#1D6FF2", "#F06A1D", "#9A3CE0", "#B8860B"] },
    dark: { surface: "#0E0A1F", raised: "#1B1436", ink: "#F5F1FF", muted: "#B9AFD9", accent: "#B79CFF", accent2: "#FF85C2", series: ["#B79CFF", "#FF6FB5", "#5FA8FF", "#FF9A52", "#E07BFF", "#FFD24A"] },
  },
  soft: {
    light: { surface: "#FBF4F7", raised: "#FFFDFE", ink: "#3A2B39", muted: "#775F73", accent: "#9C4A78", series: ["#B55F8D", "#8573C9", "#C98A5E", "#5F8FC4", "#CC6E78", "#8C7A8A"] },
    dark: { surface: "#1B161D", raised: "#28202A", ink: "#F8EEF5", muted: "#C6B2C2", accent: "#F2B2D1", series: ["#F2B2D1", "#BFB0F5", "#F0C09A", "#9CC4EE", "#F2A3A8", "#C9B8C7"] },
  },
  cool: {
    light: { surface: "#F2F7FD", raised: "#FFFFFF", ink: "#12233A", muted: "#51657F", accent: "#1C5DBD", series: ["#1C5DBD", "#2A93C9", "#6A5AD0", "#D9772B", "#5C7896", "#B3569A"] },
    dark: { surface: "#0B1320", raised: "#152134", ink: "#EAF2FC", muted: "#A8BAD1", accent: "#82B8FF", series: ["#82B8FF", "#5CD0F5", "#A99BFF", "#FFB067", "#9DB3CC", "#EE93CF"] },
  },
  gold: {
    light: { surface: "#FBF7EE", raised: "#FFFDF8", ink: "#231D11", muted: "#6B5F48", accent: "#84600F", series: ["#A57A1A", "#5B4A2A", "#B5562E", "#6A5A8C", "#C99A3B", "#7C7264"] },
    dark: { surface: "#12100B", raised: "#1F1B12", ink: "#F7F0DF", muted: "#C2B596", accent: "#E6C26E", series: ["#E6C26E", "#F5E3B5", "#E58F62", "#B5A3DC", "#C79A45", "#A89F8C"] },
  },
  mono: {
    light: { surface: "#FFFFFF", raised: "#F6F6F6", ink: "#111111", muted: "#5F5F5F", accent: "#111111", series: ["#111111", "#D9480F", "#767676", "#4A4A4A", "#8C8C8C", "#2E2E2E"] },
    dark: { surface: "#0F0F0F", raised: "#1C1C1C", ink: "#F4F4F4", muted: "#ADADAD", accent: "#F4F4F4", series: ["#F4F4F4", "#FF8A4C", "#A3A3A3", "#D0D0D0", "#7D7D7D", "#BDBDBD"] },
  },
};

/** The page gradients, clearer than a card's: sky stays blue and sunset warm whatever the accent. A host's own (Theme.fills) win. */
const PALETTE_FILLS = {
  light: { sky: { from: "#BBD9F7", to: "#E6EDFB" }, sunset: { from: "#FFD3A1", to: "#F7B3B5" }, dusk: { from: "#CDBDF2", to: "#B5C4F3" }, night: { from: "#1B2140", to: "#3A2458" } },
  dark: { sky: { from: "#14427A", to: "#1D6BA3" }, sunset: { from: "#B2481B", to: "#8A1F55" }, dusk: { from: "#4A2C8F", to: "#27479A" }, night: { from: "#0B1030", to: "#2A1647" } },
} as const;

const UI = 3;

/** The tokens a color set lays over a theme, for the theme's own side (light or dark); null in a forced-colors theme. */
export function palettePatch(theme: Theme, name: PaletteName): DeepPartial<Theme> | null {
  if (isForcedColors(theme)) return null;
  const side = isDarkTheme(theme) ? "dark" : "light";
  const p = PALETTES[name][side], c = theme.colors;
  const bgs = [p.surface, p.raised];
  const text = (color: string) => liftUntil(color, p.ink, bgs, SCRIM_CONTRAST);
  const show = (color: string) => liftUntil(color, p.ink, bgs, UI);
  const accent = text(p.accent), accent2 = p.accent2 ? text(p.accent2) : accent;
  const onAccent = ["#FFFFFF", "#000000", p.surface].reduce((a, b) => (worstContrast(b, [accent, accent2]) > worstContrast(a, [accent, accent2]) ? b : a));
  const colors: Partial<Theme["colors"]> = {
    surface: p.surface, raised: p.raised, ink: p.ink, muted: text(p.muted),
    line: mixColors(p.surface, p.ink, 0.14) ?? c.line,
    control: show(mixColors(p.surface, p.ink, 0.45) ?? c.control),
    accent, accent2, onAccent, focus: show(p.accent),
    // What they mean stays the app's: only as far as needed to read on these colors.
    good: text(c.good), warn: text(c.warn), bad: text(c.bad), warnFill: show(c.warnFill),
  };
  if (c.accentFill !== undefined) colors.accentFill = accent;
  p.series.forEach((s, i) => { (colors as Record<string, string>)[`series${i + 1}`] = show(s); });
  return { colors, fills: { ...PALETTE_FILLS[side] } };
}

/** How the page behind a theme's elements is painted: a named gradient, or null for the theme's flat surface. */
const pages = new WeakMap<Theme, { base: Theme; fill: FillName | null }>();

/** What to paint behind everything for this theme, or undefined when the canvas stays clear (as without a palette or a backdrop). */
export function pageOf(theme: Theme): { base: Theme; fill: FillName | null } | undefined {
  return pages.get(theme);
}

/** Marks a theme's page as painted in its own flat color (a palette with no backdrop). */
export function paintsPage(theme: Theme): Theme {
  if (!isForcedColors(theme)) pages.set(theme, { base: theme, fill: null });
  return theme;
}

/**
 * The theme on a page gradient: words, lines and chart colors that read on
 * every part of it and on the cards, which stay a clear step apart from it.
 * Unchanged in a forced-colors theme, or one whose colors can't be mixed.
 */
export function onBackdrop(theme: Theme, name: FillName): Theme {
  // The accent's gradient is always worked out from the accent.
  const base: Theme = name === "accent" ? theme : { ...theme, fills: { ...PALETTE_FILLS[isDarkTheme(theme) ? "dark" : "light"], ...theme.fills } };
  const fill = fillOf(base, name);
  const mid = fill && mixColors(fill.from, fill.to, 0.5);
  if (!fill || !mid) return theme;
  const c = theme.colors, ink = fill.text;
  const samples = fillSamples(fill.from, fill.to);
  // Cards step away from the text, so what's on them reads at least as well as on the page.
  const darkPage = (contrastRatio(ink, "#000000") ?? 0) > (contrastRatio(ink, "#FFFFFF") ?? 0);
  const raised = mixColors(mid, darkPage ? "#000000" : "#FFFFFF", darkPage ? 0.28 : 0.6) ?? mid;
  const bgs = [...samples, raised];
  const lift = (color: string, min: number) => liftUntil(color, ink, bgs, min);
  const accent = lift(c.accent, SCRIM_CONTRAST);
  const onAccent = (contrastRatio(mid, accent) ?? 0) >= (contrastRatio(ink, accent) ?? 0) ? mid : ink;
  const colors: Theme["colors"] = {
    ...c, surface: mid, raised: theme.surfaces === "lines" ? mid : raised, ink,
    muted: lift(mixColors(mid, ink, 0.6) ?? ink, SCRIM_CONTRAST),
    line: lift(mixColors(mid, ink, 0.18) ?? ink, 1.3), control: lift(mixColors(mid, ink, 0.45) ?? ink, UI),
    accent, accent2: accent, onAccent: (contrastRatio(onAccent, accent) ?? 0) >= 4.5 ? onAccent : (contrastRatio("#FFFFFF", accent) ?? 0) >= (contrastRatio("#000000", accent) ?? 0) ? "#FFFFFF" : "#000000",
    good: lift(c.good, SCRIM_CONTRAST), warn: lift(c.warn, SCRIM_CONTRAST), bad: lift(c.bad, SCRIM_CONTRAST),
    warnFill: lift(c.warnFill, UI), focus: lift(c.focus, UI),
    series1: lift(c.series1, UI), series2: lift(c.series2, UI), series3: lift(c.series3, UI),
    series4: lift(c.series4, UI), series5: lift(c.series5, UI), series6: lift(c.series6, UI),
  };
  if (colors.accentFill !== undefined) colors.accentFill = accent;
  const out: Theme = { ...theme, colors };
  pages.set(out, { base, fill: name });
  return out;
}
