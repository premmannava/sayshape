/**
 * A floating glass panel: what an open list, menu or calendar, a message and
 * a dialog are drawn on. What's behind shows through, blurred, under a tint
 * of the raised color strong enough for the words on it (glassAlpha). Where
 * nothing can be blurred the panel is nearly solid, since sharp words behind
 * would get in the way of its own; for a person who prefers less transparency,
 * and in a forced-colors mode, it's solid.
 */
import { themedRectPath } from "./corners";
import { glassAlpha } from "./glass";
import { isForcedColors } from "./scrim";
import { isDarkTheme, parseColor, type Theme } from "./theme";
import type { Rect } from "./types";

/** The tint where nothing behind is blurred. */
const UNBLURRED = 0.96;

/** A color at an opacity, for a gradient's stops. */
export function colorAt(color: string, alpha: number): string {
  const c = parseColor(color);
  return c ? `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${c[3] * alpha})` : color;
}

/** `blur` draws what's behind, blurred, inside the path it's given, and says whether it could. `least`: the weakest tint, for a panel that holds a lot. */
export function paintGlassPanel(
  g: CanvasRenderingContext2D, theme: Theme, r: Rect, radius: number,
  o: { blur?: ((path: () => void) => boolean) | undefined; reduced: boolean; shadow: number; least?: number },
): void {
  const c = theme.colors, dark = isDarkTheme(theme);
  const solid = o.reduced || isForcedColors(theme);
  const path = (inset = 0) => themedRectPath(g, theme, r.x + inset, r.y + inset, Math.max(0, r.w - inset * 2), Math.max(0, r.h - inset * 2), Math.max(0, radius - inset));
  // The shadow falls only around it: under glass, the shape that casts it would show through.
  for (const [blur, offsetY] of [[o.shadow, o.shadow / 3], [3, 1]] as const) {
    g.save();
    if (!solid) {
      path();
      const m = o.shadow * 2;
      g.rect(r.x - m, r.y - m, r.w + m * 2, r.h + m * 2);
      g.clip("evenodd");
    }
    path();
    g.shadowColor = c.shadow;
    g.shadowBlur = blur;
    g.shadowOffsetY = offsetY;
    g.fillStyle = c.raised;
    g.fill();
    g.restore();
  }
  const blurred = !solid && !!o.blur?.(() => path());
  g.save();
  path();
  g.globalAlpha *= solid ? 1 : blurred ? Math.max(o.least ?? 0, glassAlpha(theme).blur) : UNBLURRED;
  g.fillStyle = c.raised;
  g.fill();
  g.restore();
  g.save();
  // In dark themes a floating panel is lighter still than the card under it.
  if (dark && !isForcedColors(theme)) { path(); g.globalAlpha *= 0.05; g.fillStyle = c.ink; g.fill(); }
  g.restore();
  g.save();
  path(0.5);
  g.lineWidth = 1;
  g.strokeStyle = c.line;
  g.stroke();
  if (!isForcedColors(theme)) {
    // Light along its top edge, as on the tabs' bubble.
    const light = dark ? c.ink : c.raised;
    path(dark ? 0.5 : 1.5);
    const rim = g.createLinearGradient(r.x, r.y, r.x, r.y + r.h);
    rim.addColorStop(0, colorAt(light, dark ? 0.35 : 0.95));
    rim.addColorStop(Math.min(1, 40 / Math.max(40, r.h)), colorAt(light, dark ? 0.04 : 0.2));
    rim.addColorStop(1, colorAt(light, dark ? 0.12 : 0.5));
    g.strokeStyle = rim;
    g.stroke();
  }
  g.restore();
}
