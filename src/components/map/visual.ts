/**
 * Visual language for Canvas maps, derived exclusively from SayShape theme
 * tokens. No built-in "dark map" colors or extra syntax for AI models.
 *
 * The exact same visualization spec tracks the host's active light/dark
 * theme and any custom accent immediately on the next paint.
 */
import { isDarkTheme, type Theme } from "../../theme";
import type { BasemapPalette } from "../../basemap";
import { isForcedColors } from "../../scrim";
import { mixedColor } from "./analytics";

export interface MapVisual {
  dark: boolean;
  ocean: string;
  noData: string;
  outline: string;
  graticule: string;
  bubbleFill: string;
  bubbleOutline: string;
  label: string;
  labelHalo: string;
  tooltip: string;
  tooltipBorder: string;
  countryStrokeOpacity: number;
  stateStrokeOpacity: number;
  graticuleOpacity: number;
  bubbleOpacity: number;
}

export function mapVisual(theme: Theme): MapVisual {
  const c = theme.colors;
  const dark = isDarkTheme(theme);
  return {
    dark,
    ocean: c.surface,
    noData: mixedColor(c.land, c.raised, dark ? 0.24 : 0.38),
    outline: c.line,
    graticule: c.line,
    bubbleFill: c.accent,
    bubbleOutline: c.raised,
    label: c.ink,
    labelHalo: c.surface,
    tooltip: c.raised,
    tooltipBorder: c.line,
    countryStrokeOpacity: dark ? 0.57 : 0.72,
    stateStrokeOpacity: dark ? 0.34 : 0.42,
    graticuleOpacity: dark ? 0.5 : 0.68,
    bubbleOpacity: dark ? 0.83 : 0.76,
  };
}

/**
 * Three-step sequential scale: cool-slate -> intermediate accent -> full
 * accent. The same function paints countries and the legend's gradient.
 * All three stops are derived from the current theme's land, series2 and
 * accent tokens. It works with light, dark and host-customized palettes.
 */
export function choroplethStops(theme: Theme): readonly [string, string, string] {
  const c = theme.colors;
  const dark = isDarkTheme(theme);
  const low = mixedColor(c.land, c.series2, dark ? 0.53 : 0.57);
  const middle = mixedColor(c.land, c.accent, dark ? 0.7 : 0.74);
  return [low, middle, c.accent];
}

export function choroplethColor(theme: Theme, t: number): string {
  const [low, middle, high] = choroplethStops(theme);
  const v = Number.isFinite(t) ? Math.max(0, Math.min(1, t)) : 0;
  // Keep endpoint tokens verbatim so host accents remain exact and tests can
  // verify theme adherence without normalizing equivalent RGB encodings.
  if (v === 0) return low;
  if (v === 0.5) return middle;
  if (v === 1) return high;
  return v <= 0.5
    ? mixedColor(low, middle, 2 * v)
    : mixedColor(middle, high, 2 * (v - 0.5));
}

const palettes = new WeakMap<Theme, BasemapPalette>();

/**
 * Street basemap colors, all worked out from the theme: land is the theme's
 * land, water a light wash of series2 (blue in the default themes) over the
 * surface, parks a wash of good, roads the raised surface (lifted toward ink
 * in dark themes) with a quiet edge, highways warmed with warnFill. A host's
 * own tokens change every one. In a forced-colors mode only the person's
 * system colors are used: everything in Canvas, roads and lines in GrayText
 * or CanvasText, so streets read as outlines.
 */
export function basemapPalette(theme: Theme): BasemapPalette {
  const cached = palettes.get(theme);
  if (cached) return cached;
  const c = theme.colors;
  let palette: BasemapPalette;
  if (isForcedColors(theme)) {
    palette = {
      water: c.surface, earth: c.surface, park: c.surface, building: c.surface, buildingLine: c.landHover,
      road: c.surface, highway: c.surface, casing: c.landHover, path: c.landHover, rail: c.landHover, boundary: c.line,
    };
  } else {
    const dark = isDarkTheme(theme);
    const road = dark ? mixedColor(c.land, c.ink, 0.2) : c.raised;
    palette = {
      water: mixedColor(c.surface, c.series2, dark ? 0.24 : 0.2),
      earth: c.land,
      park: mixedColor(c.land, c.good, dark ? 0.2 : 0.18),
      building: mixedColor(c.land, c.ink, dark ? 0.1 : 0.07),
      buildingLine: mixedColor(c.land, c.ink, dark ? 0.18 : 0.14),
      road,
      highway: mixedColor(road, c.warnFill, dark ? 0.28 : 0.32),
      casing: mixedColor(c.land, dark ? c.surface : c.ink, dark ? 0.55 : 0.16),
      path: mixedColor(c.land, c.ink, dark ? 0.22 : 0.18),
      rail: mixedColor(c.land, c.ink, 0.3),
      boundary: mixedColor(c.land, c.muted, 0.7),
    };
  }
  palettes.set(theme, palette);
  return palette;
}
