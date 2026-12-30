/**
 * Design tokens. Components never use literal colors or sizes: they read
 * everything from the theme, which is what keeps model-generated screens
 * on-brand.
 */
import type { FillName } from "./fills";

export interface Theme {
  name: string;
  colors: {
    /** The base the interface sits on: the page, and inset fields such as inputs. */
    surface: string;
    /**
     * Lifted surfaces: cards, lists and popups. The same as surface in light
     * themes (cards are set apart by a border and a soft shadow); a step
     * lighter in dark ones, so elevation reads as layered charcoal.
     */
    raised: string;
    ink: string;
    muted: string;
    line: string;
    /**
     * The outline that shows where a control is: a field's border, an
     * unchecked box or radio, a switch that's off. At least 3:1 against
     * surface and raised (WCAG 1.4.11), where line is a quiet divider.
     */
    control: string;
    accent: string;
    /**
     * Where accent gradients end: the hero card's wash, a primary button, a
     * progress fill. The same as accent for a flat theme, which then paints
     * those in the accent alone.
     */
    accent2: string;
    /**
     * The accent for fills that carry no text: a switch that's on, a checked
     * box, a radio's dot, a slider's track, a progress bar, a carousel's dots,
     * a chart's only series. Only needs 3:1 (WCAG 1.4.11), so it can be
     * brighter than the accent, which text and labelled buttons also use.
     * Missing: the accent (read it through accentFillOf).
     */
    accentFill?: string;
    onAccent: string;
    good: string;
    warn: string;
    /** A brighter warn for fills only (rating stars, meter and progress bars); warn stays the color for text. */
    warnFill: string;
    bad: string;
    focus: string;
    debug: string;
    /** The soft shadow under cards and raised controls, so surfaces sit above the page instead of being outlined on it. */
    shadow: string;
    /** The dimming over the screen behind an open dialog: dark in every theme, so the dialog stands out. */
    scrim: string;
    /**
     * Series for lines and bars. The first uses the accent; then blue, ochre,
     * violet, rose and olive in the default themes: calm, but clearly different
     * hues, each at least 3:1 against surface and raised, away from the good and
     * bad hues, and apart from one another for color-blind viewers too
     * (test/theme.test.ts checks all of it). Pie and donut charts soften
     * these same colors for broader segments.
     */
    series1: string;
    series2: string;
    series3: string;
    series4: string;
    series5: string;
    series6: string;
  };
  space: { xs: number; sm: number; md: number; lg: number; xl: number };
  radius: { sm: number; md: number; lg: number };
  /**
   * family: everything's face; mono: code. display: headings (text
   * style=title and display), when a look's type= gives them a face of their
   * own (src/look.ts). Missing: headings use family.
   */
  font: { family: string; mono: string; display?: string };
  text: { caption: number; body: number; lead: number; title: number; display: number };
  /** height: a control's height. small: a small button's (size=small); missing, round(height * 0.8). */
  control: { height: number; small?: number };
  /**
   * Set by the chat density (src/look.ts), the default in chat hosts: a
   * list-item puts its title, detail and trailing value on one line where
   * they fit. Missing: the detail goes under the title.
   */
  listInline?: boolean;
  /** Default gaps between the children of column, row and grid, set by the chat density. Missing: 8, 10 and 14. */
  gaps?: { column: number; row: number; grid: number };
  /**
   * How cards, lists and tables are set apart. raised (missing): a fill and a
   * soft shadow. lines: no fill or shadow, a 1px line stroke (the default in
   * chats and for host tokens). Popups and dialogs keep their fill and shadow
   * either way.
   */
  surfaces?: "raised" | "lines";
  /** Sizes of parts that aren't type, spacing or controls. Missing: DEFAULT_SIZES (read them through sizesOf). */
  sizes?: Partial<ThemeSizes>;
  /**
   * Overrides for a canvas narrower than PHONE_WIDTH, laid over the theme
   * when the engine draws on a phone. Sizes only, never colors.
   */
  phone?: { text?: Partial<Theme["text"]>; control?: Partial<Theme["control"]>; space?: Partial<Theme["space"]>; sizes?: Partial<ThemeSizes> };
  /** Set by the compact scale (src/look.ts), never by a host: it has been applied, so applying it again does nothing. */
  scale?: "compact";
  /**
   * A host's opt-out from natural card heights: cards side by side in a row
   * or grid share a height unless the spec writes stretch=false (the look
   * before stretch= existed). Missing: they keep their own heights.
   */
  stretchCards?: boolean;
  /**
   * For slides: the type, spacing, corners and control
   * height inside a slide, which is laid out 960 px wide and then scaled to
   * fit its space, so these are larger than the screen's. Missing: slides
   * scale the screen's own tokens up.
   */
  slide?: {
    space: { xs: number; sm: number; md: number; lg: number; xl: number };
    radius: { sm: number; md: number; lg: number };
    text: { caption: number; body: number; lead: number; title: number; display: number };
    control: { height: number };
    /** A slide's own title: the opening slide's (layout=title), and every other slide's. */
    heading: { cover: number; slide: number };
  };
  /**
   * For slides: what a host sets for every deck. logo is
   * an image address (from the page's own origin or imageHosts) drawn small in
   * each slide's bottom left corner; square draws slides without their rounded
   * frame, for pictures that fill a page. still is set by a deck with
   * motion=none, never by a host. brand is the brand's colors as given, before
   * they're moved to read as text: an infographic fills with the first two.
   */
  deck?: { logo?: string; square?: boolean; still?: boolean; brand?: readonly string[] };
  /**
   * For slides: set on the theme inside a slide, never by
   * a host: how much larger than the screen's its type is. Elements with sizes
   * of their own (a stat's figure) draw that much larger there.
   */
  zoom?: number;
  /**
   * Set by a look line's mood= (src/look.ts), never by a host: how strongly
   * elements use the accent. bold: a hero card's wash is stronger, so its
   * gradient shows. Missing: the host's own.
   */
  mood?: "quiet" | "bold";
  /**
   * For hosts: the two ends of a named fill (card fill=sky), light or dark as
   * this theme is. Missing: worked out from the theme's own colors
   * (src/fills.ts). Words on it are always chosen to read at AA, so a host
   * gives only the gradient.
   */
  fills?: Partial<Record<FillName, { from: string; to: string }>>;
  /**
   * How shapes are drawn, one trait at a time; each missing trait draws as
   * the default themes do. Only the system theme sets them today.
   * corners: continuous rounds every corner along a smooth curve (a
   * squircle) instead of a circular arc. buttons: pill makes buttons fully
   * rounded at the ends. controls: native draws switches as a knob over a
   * filling track and segmented controls with a raised thumb. lists: inset sets a list's rows on one grouped card.
   */
  shapes?: ThemeShapes;
}

export interface ThemeShapes {
  corners?: "continuous";
  buttons?: "pill";
  controls?: "native";
  lists?: "inset";
  /** Bars and slices ease from a color to a deeper shade of it, and lines glow a little on dark pages. "flat" (or none) draws plain colors. */
  charts?: "shaded" | "flat";
  /** Cards, lists and tables without outlines, shaded buttons, icons on color tiles (src/components/soft.ts). "flat" (or none) outlines them. */
  depth?: "soft" | "flat";
}

/**
 * The sizes of parts that aren't type, spacing or controls: list rows,
 * accordion headers, stat labels and pills, badges, field labels and text,
 * segmented controls, callouts, empty states, the shortest chart plot.
 */
export interface ThemeSizes {
  /** A list row's padding, across and down. */
  listPadX: number;
  listPadY: number;
  /** A list row's icon, and the gap after it. */
  listIcon: number;
  listIconGap: number;
  /** An accordion section's header height. */
  accordionHeader: number;
  /** A stat's label size; its line height is 4 more. */
  statLabel: number;
  /** The height of a stat's change pill. */
  pill: number;
  /** The height of a badge, and of a list row's trailing pill. */
  badge: number;
  /** A field's label size, and the gap under it. */
  label: number;
  labelGap: number;
  /** A field's text padding across, and its text size (16 on phones keeps iOS from zooming in). */
  fieldPadX: number;
  fieldText: number;
  /** A segmented control's height, and each option's padding across. */
  segmented: number;
  segmentedPadX: number;
  /** A callout's action button height, and its icon. */
  calloutAction: number;
  calloutIcon: number;
  /** An empty state's icon, its button's height, and its padding top and bottom. */
  emptyIcon: number;
  emptyButton: number;
  emptyPad: number;
  /** The shortest a chart's plot gets. */
  plotMin: number;
  /** How large charts are drawn. Missing: CHART_SIZES. Set by scale= and bars= (src/scale.ts). */
  chart?: Partial<ChartSizes>;
}

/** How large a chart is drawn, in pixels and shares of its width. */
export interface ChartSizes {
  /** The tallest a plot gets, and its height as a share of the chart's width. */
  plotMax: number;
  plotShare: number;
  /** The largest a pie or donut is drawn, and its size as a share of the chart's width. */
  roundMax: number;
  roundShare: number;
  /** The thickest an upright bar gets, and its share of its slot. */
  barMax: number;
  barShare: number;
  /** A sideways bar's thickness, times the usual. */
  barAcross: number;
}

/** The sizes every chart has unless its theme or its spec says otherwise. */
export const CHART_SIZES: Readonly<ChartSizes> = Object.freeze({
  plotMax: 238, plotShare: 0.42, roundMax: 160, roundShare: 0.45, barMax: 36, barShare: 0.5, barAcross: 1,
});

/** The sizes every theme has unless it says otherwise: the ones components drew with before these were tokens. */
export const DEFAULT_SIZES: Readonly<ThemeSizes> = Object.freeze({
  listPadX: 16,
  listPadY: 12,
  listIcon: 20,
  listIconGap: 12,
  accordionHeader: 48,
  statLabel: 13,
  pill: 20,
  badge: 22,
  label: 13,
  labelGap: 6,
  fieldPadX: 12,
  fieldText: 16,
  segmented: 36,
  segmentedPadX: 14,
  calloutAction: 30,
  calloutIcon: 18,
  emptyIcon: 40,
  emptyButton: 36,
  emptyPad: 24,
  plotMin: 144,
});

const sizesMade = new WeakMap<Theme, ThemeSizes>();

/** A theme's sizes: DEFAULT_SIZES with the theme's own over them. The same object for the same theme. */
export function sizesOf(t: Theme): ThemeSizes {
  let s = sizesMade.get(t);
  if (!s) {
    s = Object.freeze({ ...DEFAULT_SIZES, ...t.sizes });
    sizesMade.set(t, s);
  }
  return s;
}

/** A small button's height: the theme's control.small, or 0.8 of a control's. */
export function smallControlOf(t: Theme): number {
  return t.control.small ?? Math.round(t.control.height * 0.8);
}

/** A canvas narrower than this, in CSS pixels, is a phone: the theme's phone sizes apply. */
export const PHONE_WIDTH = 600;

const base = {
  space: { xs: 4, sm: 8, md: 14, lg: 22, xl: 32 },
  radius: { sm: 6, md: 8, lg: 12 },
  font: {
    family: '"Instrument Sans", system-ui, -apple-system, "Segoe UI", sans-serif',
    mono: '"IBM Plex Mono", ui-monospace, Menlo, Consolas, monospace',
  },
  text: { caption: 12, body: 14, lead: 16, title: 20, display: 30 },
  control: { height: 40 },
  slide: {
    space: { xs: 6, sm: 12, md: 22, lg: 34, xl: 48 },
    radius: { sm: 10, md: 12, lg: 18 },
    text: { caption: 18, body: 24, lead: 28, title: 34, display: 52 },
    control: { height: 56 },
    heading: { cover: 64, slide: 44 },
  },
};

export const lightTheme: Theme = {
  name: "light",
  ...base,
  colors: {
    surface: "#FFFFFF",
    raised: "#FFFFFF",
    ink: "#1B262A",
    muted: "#5C6B72",
    line: "#E1E7E8",
    control: "#86939A",
    accent: "#176F69",
    accent2: "#176F69",
    onAccent: "#FFFFFF",
    good: "#277253",
    warn: "#9A641D",
    warnFill: "#C77D0A",
    bad: "#B14E50",
    focus: "#277E79",
    debug: "#A86C3A",
    shadow: "rgba(25, 43, 45, 0.065)",
    scrim: "rgba(16, 26, 29, 0.45)",
    series1: "#176F69",
    series2: "#6991DC",
    series3: "#865812",
    series4: "#5F3389",
    series5: "#B7739B",
    series6: "#798A00",
  },
};

export const darkTheme: Theme = {
  name: "dark",
  ...base,
  colors: {
    surface: "#12191C",
    raised: "#1D2629",
    ink: "#EDF2F1",
    muted: "#ACBABC",
    line: "#344348",
    control: "#677A80",
    accent: "#72C6BB",
    accent2: "#72C6BB",
    onAccent: "#112825",
    good: "#88CEAA",
    warn: "#E5B77A",
    warnFill: "#F5B83D",
    bad: "#EB9393",
    focus: "#82C9C0",
    debug: "#DEA36C",
    shadow: "rgba(0, 0, 0, 0.38)",
    scrim: "rgba(0, 0, 0, 0.62)",
    series1: "#72C6BB",
    series2: "#6D8DE8",
    series3: "#F5AE4B",
    series4: "#D0AEF8",
    series5: "#CC6CA7",
    series6: "#85971C",
  },
};

/**
 * Studio: a brighter, more contemporary look, offered alongside the default.
 * A cool near-white page with white cards on it, Inter, rounder corners,
 * an indigo-to-violet accent that runs as a gradient through hero cards,
 * primary buttons and progress fills, and clear, distinct chart colors.
 * The dark version is near-black with charcoal cards and lighter accents.
 */
const studioBase = {
  space: { xs: 4, sm: 8, md: 14, lg: 24, xl: 32 },
  radius: { sm: 8, md: 10, lg: 16 },
  font: {
    family: '"Inter", "Instrument Sans", system-ui, -apple-system, "Segoe UI", sans-serif',
    mono: '"IBM Plex Mono", ui-monospace, Menlo, Consolas, monospace',
  },
  text: { caption: 12, body: 14, lead: 16, title: 20, display: 32 },
  control: { height: 40 },
  slide: {
    space: { xs: 6, sm: 12, md: 22, lg: 36, xl: 48 },
    radius: { sm: 12, md: 14, lg: 22 },
    text: { caption: 18, body: 24, lead: 28, title: 34, display: 54 },
    control: { height: 56 },
    heading: { cover: 66, slide: 44 },
  },
};

export const studioLightTheme: Theme = {
  name: "studio-light",
  ...studioBase,
  colors: {
    surface: "#F5F6FA",
    raised: "#FFFFFF",
    ink: "#0F1222",
    muted: "#565E76",
    line: "#E3E6EE",
    control: "#7F879C",
    accent: "#4F46E5",
    accent2: "#7C3AED",
    onAccent: "#FFFFFF",
    good: "#15803D",
    warn: "#B45309",
    warnFill: "#D27406",
    bad: "#D42020",
    focus: "#5B54E8",
    debug: "#B45309",
    shadow: "rgba(22, 27, 61, 0.075)",
    scrim: "rgba(14, 17, 40, 0.45)",
    series1: "#4F46E5",
    series2: "#0E87A8",
    series3: "#D63A7A",
    series4: "#C2690A",
    series5: "#8B5CF6",
    series6: "#0F8C63",
  },
};

export const studioDarkTheme: Theme = {
  name: "studio-dark",
  ...studioBase,
  colors: {
    surface: "#0B0D14",
    raised: "#161925",
    ink: "#F1F3F9",
    muted: "#A2A8BC",
    line: "#2A2F40",
    control: "#737A93",
    accent: "#8F8CFF",
    accent2: "#C38BFF",
    onAccent: "#0B0D14",
    good: "#5ED394",
    warn: "#F5BE4F",
    warnFill: "#FBBF24",
    bad: "#FB8282",
    focus: "#A5A3FF",
    debug: "#F5BE4F",
    shadow: "rgba(0, 0, 0, 0.5)",
    scrim: "rgba(0, 0, 0, 0.62)",
    series1: "#8F8CFF",
    series2: "#3CC8E6",
    series3: "#F27AB4",
    series4: "#F5BE4F",
    series5: "#C38BFF",
    series6: "#4FD1A0",
  },
};

/**
 * The platform's own interface face (Segoe UI on Windows, Roboto on
 * Android, and so on). Always installed, so never shipped or fetched. The
 * look line's type=system uses it too.
 */
export const SYSTEM_FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, system-ui, sans-serif';

/**
 * System: a clean, native-feeling look. The device's own font, a grey
 * grouped page with white cards on it, continuous corners, pill buttons,
 * native-style switches and segmented controls, inset grouped lists, and bright
 * system colors, darkened only where text needs 4.5:1 or a chart series
 * needs 3:1 and to be told apart in color blindness. Its blue is split:
 * #007AFF fills what carries no text (accentFill), a deeper blue carries
 * text and labelled buttons, since white on #007AFF reads at only 4:1. The
 * dark version is a black page with #1C1C1E cards.
 */
const systemBase = {
  space: { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 },
  radius: { sm: 8, md: 12, lg: 18 },
  font: {
    family: SYSTEM_FONT,
    mono: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace',
  },
  text: { caption: 12, body: 15, lead: 17, title: 22, display: 34 },
  control: { height: 44 },
  shapes: { corners: "continuous", buttons: "pill", controls: "native", lists: "inset", charts: "shaded", depth: "soft" } as ThemeShapes,
  slide: {
    space: { xs: 6, sm: 12, md: 22, lg: 36, xl: 48 },
    radius: { sm: 12, md: 16, lg: 24 },
    text: { caption: 18, body: 24, lead: 28, title: 34, display: 54 },
    control: { height: 56 },
    heading: { cover: 66, slide: 44 },
  },
};

export const systemLightTheme: Theme = {
  name: "system-light",
  ...systemBase,
  colors: {
    surface: "#F2F2F7",
    raised: "#FFFFFF",
    ink: "#1D1D1F",
    muted: "#6E6E73",
    line: "#E5E5EA",
    control: "#7C7C80",
    accent: "#0066CC",
    accent2: "#0066CC",
    accentFill: "#007AFF",
    onAccent: "#FFFFFF",
    good: "#1F7A35",
    warn: "#B8430A",
    warnFill: "#E07000",
    bad: "#D70015",
    focus: "#007AFF",
    debug: "#C96800",
    shadow: "rgba(0, 0, 0, 0.06)",
    scrim: "rgba(0, 0, 0, 0.4)",
    series1: "#007AFF",
    series2: "#D37228",
    series3: "#9A46D4",
    series4: "#2E8796",
    series5: "#E03F99",
    series6: "#9D6900",
  },
};

export const systemDarkTheme: Theme = {
  name: "system-dark",
  ...systemBase,
  colors: {
    surface: "#000000",
    raised: "#1C1C1E",
    ink: "#F5F5F7",
    muted: "#98989F",
    line: "#38383A",
    control: "#7C7C80",
    accent: "#0A84FF",
    accent2: "#0A84FF",
    onAccent: "#000000",
    good: "#30D158",
    warn: "#FFB340",
    warnFill: "#FF9F0A",
    bad: "#FF6961",
    focus: "#0A84FF",
    debug: "#FF9F0A",
    shadow: "rgba(0, 0, 0, 0.5)",
    scrim: "rgba(0, 0, 0, 0.6)",
    series1: "#0A84FF",
    series2: "#FB944F",
    series3: "#B885E9",
    series4: "#4CC2F5",
    series5: "#FF67B9",
    series6: "#FFD057",
  },
};

/**
 * The theme SayShape draws with when the host doesn't choose one (theme:
 * "auto", "light" or "dark", host tokens, the test renderer): the system
 * theme. lightTheme and darkTheme stay the Teal theme, for hosts that name it.
 */
export function defaultTheme(dark = false): Theme {
  return dark ? systemDarkTheme : systemLightTheme;
}

/** The accent for fills that carry no text: the theme's accentFill, or its accent. */
export function accentFillOf(theme: Theme): string {
  return theme.colors.accentFill ?? theme.colors.accent;
}

/** The chart series colors, in order. */
export function seriesColors(theme: Theme): string[] {
  const c = theme.colors;
  return [c.series1, c.series2, c.series3, c.series4, c.series5, c.series6];
}

/** How many series colors a theme has: the most series one chart draws. */
export const SERIES_COUNT = 6;

/**
 * What pie and donut slices are filled with. Themes that shade their charts
 * use the series colors as they are, so a slice and a line for the same thing
 * match. In the others the first slice is series 1 nudged toward the ink, and
 * in light ones the rest are softened a touch toward the surface.
 */
export function sliceColors(theme: Theme): string[] {
  const [first, ...rest] = seriesColors(theme) as [string, ...string[]];
  // A theme with an accent gradient (Studio) is a vivid one: its slices are its series colors.
  if (theme.shapes?.charts === "shaded" || theme.colors.accent2 !== theme.colors.accent) return [first, ...rest];
  const { raised, ink } = theme.colors, dark = isDarkTheme(theme);
  return [mixColors(first, ink, dark ? 0.12 : 0.15) ?? first, ...rest.map((c) => (dark ? c : mixColors(c, raised, 0.12) ?? c))];
}

/**
 * Series 1 follows a changed accent: when an override changes the accent but
 * says nothing about series1, series1 becomes that accent, so a rebranded
 * theme's charts open in its own color and not the default one's.
 */
function followAccent(from: Theme["colors"], to: Theme["colors"], patch: Partial<Theme["colors"]>): void {
  if (patch.accent === undefined) return;
  // A rebrand that names only the accent fills in that accent too, not the old theme's brighter one.
  if (patch.accentFill === undefined) delete to.accentFill;
  if (patch.series1 === undefined) to.series1 = to.accentFill ?? to.accent;
  // A rebrand that names only the accent gets a flat accent, not half of the old gradient.
  if (patch.accent2 === undefined) to.accent2 = to.accent;
}

/**
 * A color as red, green, blue (0–255) and alpha, or null. Reads #rgb, #rrggbb,
 * #rrggbbaa, rgb()/rgba() (what browsers give back for a resolved CSS color),
 * and hsl()/hsla(), oklch() and oklab(), which design systems now write their
 * tokens in (shadcn's are oklch). Colors outside sRGB are clipped into it.
 */
export function parseColor(v: string): [number, number, number, number] | null {
  const s = v.trim().toLowerCase();
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(s);
  if (m) {
    const h = m[1]!.length === 3 ? [...m[1]!].map((c) => c + c).join("") : m[1]!;
    const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
    return [n(0), n(2), n(4), h.length === 8 ? n(6) / 255 : 1];
  }
  const fn = /^(rgba?|hsla?|oklch|oklab)\(([^()]*)\)$/.exec(s);
  if (!fn) return null;
  // Both syntaxes: "1, 2, 3, 0.5" and "1 2 3 / 50%".
  const parts = fn[2]!.trim().split(/\s*[/,]\s*|\s+/);
  if (parts.length !== 3 && parts.length !== 4) return null;
  const alpha = parts[3] === undefined ? 1 : cssNumber(parts[3], 1);
  const rgb = toRgb(fn[1]!, parts[0]!, parts[1]!, parts[2]!);
  if (alpha === null || !rgb) return null;
  const out: [number, number, number, number] = [...rgb, Math.min(1, Math.max(0, alpha))];
  return out.every((x) => Number.isFinite(x)) ? out : null;
}

/** A CSS number, angle in degrees, percentage (100% is `full`) or `none` (0); null for anything else. */
function cssNumber(t: string, full: number): number | null {
  if (t === "none") return 0;
  const m = /^(-?(?:\d+\.?\d*|\.\d+))(%|deg)?$/.exec(t);
  if (!m) return null;
  const n = Number(m[1]);
  return m[2] === "%" ? (n / 100) * full : n;
}

/** The three channels of an rgb, hsl, oklch or oklab color as sRGB 0–255, or null. */
function toRgb(kind: string, x: string, y: string, z: string): [number, number, number] | null {
  if (kind.startsWith("rgb")) {
    const r = cssNumber(x, 255), g = cssNumber(y, 255), b = cssNumber(z, 255);
    return r === null || g === null || b === null ? null : [r, g, b];
  }
  if (kind.startsWith("hsl")) {
    const h = cssNumber(x, 360), sat = cssNumber(y, 1), l = cssNumber(z, 1);
    if (h === null || sat === null || l === null) return null;
    // CSS Color 4's hsl-to-rgb.
    const f = (n: number) => {
      const k = (((n + h / 30) % 12) + 12) % 12;
      return 255 * (l - sat * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
    };
    return [f(0), f(8), f(4)];
  }
  const L = cssNumber(x, 1);
  const p = cssNumber(y, 0.4), q = cssNumber(z, kind === "oklch" ? 360 : 0.4);
  if (L === null || p === null || q === null) return null;
  const a = kind === "oklch" ? p * Math.cos((q * Math.PI) / 180) : p;
  const b = kind === "oklch" ? p * Math.sin((q * Math.PI) / 180) : q;
  // OKLab to linear sRGB (Björn Ottosson's matrices), clipped, then the sRGB curve.
  const l3 = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m3 = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s3 = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const encode = (linear: number) => {
    const c = Math.min(1, Math.max(0, linear));
    return 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
  };
  return [
    encode(4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3),
    encode(-1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3),
    encode(-0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3),
  ];
}

/** a mixed toward b by t (0 = a, 1 = b), as #rrggbb; null if either isn't an opaque color. */
export function mixColors(a: string, b: string, t: number): string | null {
  const x = parseColor(a), y = parseColor(b);
  if (!x || !y || x[3] < 1 || y[3] < 1) return null;
  const c = (i: number) => Math.round(x[i]! + (y[i]! - x[i]!) * t).toString(16).padStart(2, "0");
  return `#${c(0)}${c(1)}${c(2)}`;
}

/** Whether a color is dark (low luminance), for choosing how surfaces layer. */
export function isDark(color: string): boolean {
  const c = parseColor(color);
  if (!c) return false;
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] < 128;
}

/**
 * When an override changes the surface but says nothing about raised, raised
 * follows it: equal on a light surface, a step toward the ink on a dark one.
 * So a host's or a brand's background keeps SayShape's layering.
 */
export function followSurface(to: Theme["colors"], patch: Partial<Theme["colors"]>): void {
  if (patch.surface === undefined || patch.raised !== undefined) return;
  if (!isDark(to.surface)) { to.raised = to.surface; return; }
  to.raised = mixColors(to.surface, to.ink, 0.045) ?? to.surface;
}

/** Build a theme by overriding parts of another. */
export function extendTheme(from: Theme, patch: DeepPartial<Theme>): Theme {
  const out = structuredClone(from) as Theme;
  for (const [k, v] of Object.entries(patch)) {
    const key = k as keyof Theme;
    // A group the theme doesn't have yet (slide, deck) is added whole.
    if (v && typeof v === "object") (out as unknown as Record<string, unknown>)[key] = Object.assign((out[key] as object | undefined) ?? {}, v);
    else (out as unknown as Record<string, unknown>)[key] = v;
  }
  if (patch.colors) {
    followAccent(from.colors, out.colors, patch.colors);
    followSurface(out.colors, patch.colors);
  }
  return out;
}

export type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? Partial<T[K]> : T[K] };

/** The CSS custom property for a color token: accent → --sayshape-accent, onAccent → --sayshape-on-accent, series2 → --sayshape-series-2. */
export function cssVarOf(key: keyof Theme["colors"]): string {
  return "--sayshape-" + key.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase()).replace(/(\d+)$/, "-$1");
}

/** Color tokens can be supplied from CSS as `--sayshape-<token>` (e.g. --sayshape-accent, --sayshape-series-2). */
export function themeFromCSS(el: Element, from: Theme): Theme {
  const cs = getComputedStyle(el);
  const colors = { ...from.colors };
  const patch: Partial<Theme["colors"]> = {};
  for (const key of Object.keys(colors) as Array<keyof Theme["colors"]>) {
    const v = cs.getPropertyValue(cssVarOf(key)).trim();
    if (v) colors[key] = patch[key] = v;
  }
  followAccent(from.colors, colors, patch);
  followSurface(colors, patch);
  return { ...from, colors };
}

/** Whether a theme is dark: its surface is. Hosts can supply any surface, so this is read from the color, not the name. */
export function isDarkTheme(theme: Theme): boolean {
  return isDark(theme.colors.surface);
}

/**
 * The colors to draw with in a forced-colors mode (Windows Contrast Themes),
 * where the person has chosen a few system colors for everything. A canvas
 * isn't recolored by the browser, so SayShape draws with those colors
 * itself: the background in Canvas, text and lines in CanvasText, what's
 * chosen or focused in Highlight. resolve turns a CSS system color name
 * into the color it stands for now (the engine asks the browser).
 */
export function forcedColorsTheme(base: Theme, resolve: (systemColor: string) => string): Theme {
  const canvas = resolve("Canvas"), text = resolve("CanvasText"), highlight = resolve("Highlight");
  return {
    ...base,
    name: `${base.name}-forced-colors`,
    // Only the person's own colors, never shades between them.
    shapes: { ...base.shapes, charts: "flat", depth: "flat" },
    colors: {
      ...base.colors,
      surface: canvas, raised: canvas,
      ink: text, muted: text, line: text, control: text,
      accent: highlight, accent2: highlight, accentFill: highlight, onAccent: resolve("HighlightText"), focus: highlight,
      good: text, warn: text, warnFill: text, bad: text,
      debug: text, shadow: "transparent",
      // Series are told apart by their legend and labels here, not by color.
      series1: highlight, series2: text, series3: text, series4: text, series5: text, series6: text,
    },
  };
}
