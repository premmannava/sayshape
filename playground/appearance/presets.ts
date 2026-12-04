/**
 * The playground's style presets and how a preset, a mode and an optional
 * brand colors become a SayShape Theme. Themes are built with SayShape's own
 * extendTheme from a base pair (SayShape's light and dark themes, Studio's or System's),
 * changing color tokens only.
 */
import { darkTheme, extendTheme, lightTheme, studioDarkTheme, studioLightTheme, systemDarkTheme, systemLightTheme, type Theme } from "../../src/theme";
import { colorList, contrast, deriveSeries, effectiveAccent, luminance, mix, over, TEXT_CONTRAST, UI_CONTRAST } from "./color";

/** "system" is the Apple-style preset; following the device's light or dark is the System Mode, a separate setting. */
export type PresetId = "teal" | "purple" | "blue" | "neutral" | "studio" | "system";

/** The preset used when nobody picks one: the system theme, SayShape's default. */
export const DEFAULT_PRESET: PresetId = "system";
export type Mode = "light" | "dark" | "system";
export type Scheme = "light" | "dark";
type Colors = Partial<Theme["colors"]>;

export interface Preset {
  id: PresetId;
  label: string;
  /**
   * The themes it starts from: SayShape's own (lightTheme and darkTheme) unless it says otherwise.
   * Studio has its own font, corners and colors, so it starts from studioLightTheme and studioDarkTheme;
   * System (Apple-style) has its own font, shapes and colors, so it starts from systemLightTheme and systemDarkTheme.
   */
  base?: "studio" | "system";
  /** Changes to the base's light and dark colors. Teal changes nothing: it is SayShape's default. */
  light: Colors;
  dark: Colors;
}

export const PRESETS: readonly Preset[] = [
  { id: "teal", label: "Teal", light: {}, dark: {} },
  {
    id: "purple",
    label: "Purple",
    light: { accent: "#6d28d9", onAccent: "#ffffff", landHighlight: "#d9ccf5" },
    dark: { accent: "#b69cf7", onAccent: "#0b0f14", landHighlight: "#3f3466" },
  },
  {
    id: "blue",
    label: "Blue",
    light: { accent: "#1d4ed8", onAccent: "#ffffff", landHighlight: "#c7d6f7", focus: "#7c3aed" },
    dark: { accent: "#7aaefc", onAccent: "#0b0f14", landHighlight: "#24406b", focus: "#c4a7ff" },
  },
  {
    // Greys, with controls drawn firmly: stronger lines (3:1 on the surface) and a near-ink accent.
    id: "neutral",
    label: "Neutral",
    light: { accent: "#374151", onAccent: "#ffffff", line: "#8c95a3", landHighlight: "#c3c8d0", land: "#dde1e6" },
    dark: { accent: "#d1d5db", onAccent: "#0b0f14", line: "#6b7585", landHighlight: "#4a5361", land: "#2c3443" },
  },
  // Inter, rounder corners and an indigo-to-violet accent, as its own pair of themes.
  { id: "studio", label: "Studio", base: "studio", light: {}, dark: {} },
  // The look of Apple's own interfaces (the device's font, continuous corners, pill buttons, inset lists), as its own pair.
  { id: "system", label: "System (Apple-style)", base: "system", light: {}, dark: {} },
];

export const presetById = (id: string): Preset | undefined => PRESETS.find((p) => p.id === id);

const BASES = {
  default: { light: lightTheme, dark: darkTheme, names: { light: "lightTheme", dark: "darkTheme" } },
  studio: { light: studioLightTheme, dark: studioDarkTheme, names: { light: "studioLightTheme", dark: "studioDarkTheme" } },
  system: { light: systemLightTheme, dark: systemDarkTheme, names: { light: "systemLightTheme", dark: "systemDarkTheme" } },
} as const;

/** The light or dark theme a preset changes: SayShape's own, or the preset's own pair (Studio's, System's). */
export const baseTheme = (scheme: Scheme, preset?: Preset): Theme => BASES[preset?.base ?? "default"][scheme];

/** The name sayshape exports a preset's base theme under, for code that sets it up. */
export const baseThemeName = (scheme: Scheme, preset?: Preset): string => BASES[preset?.base ?? "default"].names[scheme];

export interface Resolved {
  theme: Theme;
  /** Only the color tokens that differ from SayShape's base theme for this scheme. */
  changes: Colors;
  /** The first color asked for (the accent), and whether it had to be adjusted to be readable in this scheme. */
  requestedAccent: string | null;
  accentAdjusted: boolean;
}

/**
 * The surface a chart's colors must read on in a scheme: of the surface and
 * the raised (card) color, the one they have the least contrast with, so
 * colors readable on it are readable on both. Series are lighter than the
 * background in dark mode (the lighter of the two is then the harder) and
 * darker in light mode.
 */
function chartSurface(colors: Theme["colors"], scheme: Scheme): string {
  const surfaceFirst = luminance(colors.surface) <= luminance(colors.raised);
  return surfaceFirst === (scheme === "light") ? colors.surface : colors.raised;
}

const SERIES_KEYS = ["series1", "series2", "series3", "series4", "series5", "series6"] as const;

/**
 * The theme for a preset in a scheme, with brand colors if some were asked
 * for: a list of 1 to 6 hex colors, most important first. Entries that aren't
 * hex colors are ignored, and so is anything past six; with no usable color
 * the preset is left as it is. The first does what an accent does: the
 * accent, the text on it, the map's highlight and the first chart series. The
 * series come from deriveSeries: the colors given, in order, then ones worked
 * out from the first. Nothing else changes. The colors are resolved
 * separately in each scheme, so the same request can stay as is in one and
 * be adjusted in the other.
 */
export function resolveTheme(presetId: PresetId, scheme: Scheme, colors: readonly string[] | null): Resolved {
  const preset = presetById(presetId) ?? PRESETS[0]!;
  const base = baseTheme(scheme, preset);
  const changes: Colors = { ...preset[scheme] };
  const given = colorList(colors);
  let accentAdjusted = false;
  if (given.length) {
    // The accent is made readable on the surface, as it always was; the other series on the harder of surface and raised.
    const e = effectiveAccent(given[0]!, base.colors.surface);
    accentAdjusted = e.adjusted;
    changes.accent = e.accent;
    changes.onAccent = e.onAccent;
    // The map's highlighted country follows the accent, softened toward the surface.
    changes.landHighlight = mix(e.accent, base.colors.surface, scheme === "dark" ? 0.6 : 0.65);
    deriveSeries(given, chartSurface(base.colors, scheme), scheme, base.colors.surface).forEach((c, i) => { changes[SERIES_KEYS[i]!] = c; });
  }
  // Keep only real differences, so the default exports as nothing to change.
  for (const k of Object.keys(changes) as Array<keyof Theme["colors"]>) {
    if (changes[k]?.toLowerCase() === base.colors[k]?.toLowerCase()) delete changes[k];
  }
  return { theme: extendTheme(base, { colors: changes }), changes, requestedAccent: given[0] ?? null, accentAdjusted };
}

export interface ContrastCheck {
  name: string;
  ratio: number;
  min: number;
  pass: boolean;
}

/**
 * The color pairs SayShape actually draws, with the contrast each needs: text
 * on the surface, a filled button's label, accent text and strokes, focus
 * rings, the selected-row and highlight tints SayShape paints (accent at 12 to
 * 16% over the surface) with text on them, and status colors used as text.
 */
export function auditTheme(theme: Theme): ContrastCheck[] {
  const c = theme.colors;
  const tint = over(c.accent, 0.16, c.surface);
  const checks: Array<[string, string, string, number]> = [
    ["Text on the surface", c.ink, c.surface, TEXT_CONTRAST],
    ["Muted text on the surface", c.muted, c.surface, TEXT_CONTRAST],
    ["Accent text and strokes on the surface", c.accent, c.surface, TEXT_CONTRAST],
    ["Button label on the accent", c.onAccent, c.accent, TEXT_CONTRAST],
    ["Focus ring on the surface", c.focus, c.surface, UI_CONTRAST],
    ["Text on a selected row or highlight", c.ink, tint, TEXT_CONTRAST],
    ["Accent text on a highlight", c.accent, tint, UI_CONTRAST],
    ["Success text", c.good, c.surface, TEXT_CONTRAST],
    ["Warning text", c.warn, c.surface, TEXT_CONTRAST],
    ["Error text", c.bad, c.surface, TEXT_CONTRAST],
  ];
  return checks.map(([name, a, b, min]) => {
    const ratio = contrast(a, b);
    return { name, ratio, min, pass: ratio >= min - 1e-9 };
  });
}

/** Field and divider lines against the surface: 3:1 makes control boundaries clear. */
export const lineContrast = (theme: Theme) => contrast(theme.colors.line, theme.colors.surface);

/**
 * Canvas text doesn't make the browser load a web font, so a theme with another face (Studio's
 * Inter) draws in a fallback until something asks for it. Ask for its weights, then call
 * redraw: a no-op once they're loaded, and quick when they already are.
 */
export function loadThemeFonts(theme: Theme, redraw: () => void): void {
  if (typeof document === "undefined" || !document.fonts) return;
  const family = theme.font.family.split(",")[0]!.trim().replace(/^["']|["']$/g, "");
  if (!family) return;
  const faces = [400, 600, 700].map((w) => `${w} 15px "${family}"`);
  if (faces.every((f) => document.fonts.check(f))) return;
  Promise.all(faces.map((f) => document.fonts.load(f))).then(redraw, () => undefined);
}
