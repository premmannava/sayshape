/**
 * The soft look (theme.shapes.depth "soft", the system theme): surfaces are
 * told apart by light and a little shade instead of outlines, buttons and
 * icon tiles have some depth in their color. Every color here is mixed from
 * the theme's own, and words on them keep the contrast they had. Themes
 * without the trait, and Windows Contrast Themes, draw as before.
 */
import { contrastRatio, isForcedColors } from "../scrim";
import { accentFillOf, isDark, isDarkTheme, mixColors, parseColor, seriesColors, type Theme } from "../theme";
import { ICON_NAMES, type IconName } from "../icons";

export const isSoft = (theme: Theme): boolean => theme.shapes?.depth === "soft" && !isForcedColors(theme);

/** A raised surface this much apart from the page needs no outline. */
const APART = 1.06;

/**
 * Whether cards, lists and tables go without an outline: in the soft look,
 * where raised surfaces are filled (not Hairline's lines) and lighter or
 * darker than the page. A host whose cards match its page keeps the line.
 */
export function outlineFree(theme: Theme): boolean {
  return isSoft(theme) && theme.surfaces !== "lines" && (contrastRatio(theme.colors.raised, theme.colors.surface) ?? 1) >= APART;
}

/** Fill the current path with a wide faint shadow and a close one, which is all that lifts it off the page. */
export function fillSoftly(g: CanvasRenderingContext2D, theme: Theme, fill: string | CanvasGradient, lift = 0, press = 0): void {
  g.save();
  g.fillStyle = fill;
  g.shadowColor = theme.colors.shadow;
  g.shadowBlur = 16 + 6 * lift - 6 * press;
  g.shadowOffsetY = 4 + 2 * lift - 2 * press;
  g.fill();
  g.shadowBlur = 2;
  g.shadowOffsetY = 1;
  g.fill();
  g.restore();
}

/** A card inside a card: a quiet step from the one it's in, since both would be the raised color. */
export const nestedFill = (theme: Theme): string => mixColors(theme.colors.raised, theme.colors.ink, 0.045) ?? theme.colors.raised;

/** How strong the ink's tint is in a secondary button. */
export const QUIET_FILL = 0.075;

const tops = new Map<string, string>();
/** Text at button size needs 4.5:1; a hair over, for rounding. */
const TEXT = 4.55, GRAPHIC = 3.05;

/**
 * The brighter end of a filled button: under a light label, as far toward the
 * accent's fill (or the label) as the label still reads on; under a dark one,
 * a little toward the light. The other end is the color itself.
 */
export function buttonTop(theme: Theme, color: string, label: string): string {
  const key = `${color}|${label}|${accentFillOf(theme)}|${theme.colors.ink}`;
  const known = tops.get(key);
  if (known) return known;
  let out = color;
  if (isDark(label)) out = mixColors(color, theme.colors.ink, 0.14) ?? color;
  else {
    const toward = color === theme.colors.accent && accentFillOf(theme) !== color ? accentFillOf(theme) : mixColors(color, label, 0.2) ?? color;
    for (let t = 1; t > 0.05; t -= 0.05) {
      const m = mixColors(color, toward, t);
      if (m && (contrastRatio(label, m) ?? 0) >= TEXT) { out = m; break; }
    }
  }
  if (tops.size > 200) tops.clear();
  tops.set(key, out);
  return out;
}

/**
 * The tile behind a list row's icon, and the icon's color on it. An icon
 * always gets the same one of the theme's series colors, whatever else is in
 * the list, so nothing changes color when a row goes. Icons are light on
 * every tile: a color too pale for that is deepened until they show.
 */
export function iconTile(theme: Theme, icon: IconName): { fill: string; top: string; ink: string } {
  const { ink, raised } = theme.colors, [light, dark] = isDarkTheme(theme) ? [ink, raised] : [raised, ink];
  const colors = seriesColors(theme);
  const color = colors[Math.max(0, (ICON_NAMES as readonly string[]).indexOf(icon)) % colors.length]!;
  // Measured on the brightest part of the shading, which is lighter than the color on dark pages (shaded in chart-kit.ts).
  const topOf = (f: string) => (theme.shapes?.charts === "shaded" && isDarkTheme(theme) ? mixColors(f, "#ffffff", 0.1) ?? f : f);
  let fill = color;
  for (let t = 0.05; t <= 0.7 && (contrastRatio(light, topOf(fill)) ?? 21) < GRAPHIC; t += 0.05) fill = mixColors(color, dark, t) ?? color;
  return { fill, top: topOf(fill), ink: light };
}

/**
 * An alert's panel, a clean tint of its tone on the raised color (so it never
 * picks up the page's grey), and its quiet text, a step toward the ink so it reads there.
 */
export function noticeColors(theme: Theme, tone: string): { fill: string; quiet: string } {
  const c = theme.colors;
  return {
    fill: mixColors(theme.surfaces === "lines" ? c.surface : c.raised, tone, isDarkTheme(theme) ? 0.16 : 0.1) ?? c.raised,
    quiet: mixColors(c.muted, c.ink, 0.4) ?? c.muted,
  };
}

/** A light fill of a color behind an icon, fading to nothing round it. */
export function glow(g: CanvasRenderingContext2D, color: string, x: number, y: number, r: number, strength: number): void {
  const c = parseColor(color);
  if (!c) return;
  const fill = g.createRadialGradient(x, y, 0, x, y, r);
  fill.addColorStop(0, color);
  fill.addColorStop(1, `rgba(${c[0]}, ${c[1]}, ${c[2]}, 0)`);
  g.save();
  g.globalAlpha *= strength;
  g.fillStyle = fill;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

/** A line through points with its corners rounded, as far as its shorter stretches allow. Adds to the current path. */
export function softCorners(g: CanvasRenderingContext2D, points: readonly { x: number; y: number }[], radius: number): void {
  points.forEach((p, i) => {
    const before = points[i - 1], after = points[i + 1];
    if (!before) { g.moveTo(p.x, p.y); return; }
    if (!after) { g.lineTo(p.x, p.y); return; }
    const r = Math.min(radius, Math.hypot(p.x - before.x, p.y - before.y) / 2, Math.hypot(after.x - p.x, after.y - p.y) / 2);
    if (r < 0.5) g.lineTo(p.x, p.y); else g.arcTo(p.x, p.y, after.x, after.y, r);
  });
}

/**
 * Fill a panel's path (an accordion section, a flow step): softly on the page,
 * or a tint away from the card it's in. False where it needs an outline instead.
 */
export function fillPanel(g: CanvasRenderingContext2D, theme: Theme, nested: boolean): boolean {
  if (!outlineFree(theme)) return false;
  if (nested) { g.fillStyle = nestedFill(theme); g.fill(); } else fillSoftly(g, theme, theme.colors.raised);
  return true;
}
