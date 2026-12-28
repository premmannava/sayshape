/**
 * The glass look tabs and segmented share: a see-through capsule (the track)
 * holding a bubble of clearer glass over the chosen part.
 *
 * Most pages behind them are one flat color, where blur shows nothing, so the
 * glass comes from its edges and its light: a rim that is bright at the top,
 * fades and comes back at the bottom, a soft shadow, and a little of the
 * accent caught in the lower edge. Over a photo or a gradient the track also
 * blurs what's behind it (GlassCache, as glass cards do). Every color is the
 * theme's, and a forced-colors theme or a person who prefers less transparency
 * gets solid surfaces.
 */
import type { LayoutContext, PaintContext } from "../component";
import { liftUntil } from "../contrast";
import { MOTION } from "../design";
import { isFillName } from "../fills";
import { GLASS_BLUR } from "../glass";
import { pageOf } from "../palettes";
import { isForcedColors, SCRIM_CONTRAST } from "../scrim";
import { isDarkTheme, mixColors, parseColor, type Theme } from "../theme";
import type { Box, Rect, SayShapeNode } from "../types";
import { fillTint } from "./util";

/** The space between the track's edge and the bubble. */
export const GLASS_INSET = 3;
/** Themes with corners this small (a sharp look) keep them; the rest get full capsules. */
const SHARP_RADIUS = 4;
/** How long the bubble's trailing edge takes; the leading one takes MOTION.navigation, so it stretches on the way. */
const TRAIL_MS = 360;

/** A capsule's corner radius at this height, or the theme's own small corners in a sharp look. */
export function capsuleRadius(theme: Theme, h: number): number {
  return theme.radius.md <= SHARP_RADIUS ? Math.min(theme.radius.md, h / 2) : h / 2;
}

/** The color at an opacity, for a gradient's stops. */
function at(color: string, alpha: number): string {
  const c = parseColor(color);
  return c ? `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${c[3] * alpha})` : color;
}

/** Whether a photo or a gradient is behind an element, so there is something to blur. */
export function hasBackdrop(node: SayShapeNode, ctx: LayoutContext): boolean {
  if (pageOf(ctx.theme)?.fill) return true;
  return (ctx.ancestors?.(node) ?? []).some((n) => n.type === "image" || (n.type === "card" && isFillName(n.props.fill)));
}

/** The track's tint: which color, how strong. */
function trackTint(theme: Theme): { color: string; alpha: number } {
  const c = theme.colors, dark = isDarkTheme(theme);
  return theme.shapes?.controls === "native" ? { color: c.muted, alpha: dark ? 0.24 : 0.12 } : { color: c.ink, alpha: dark ? 0.1 : 0.06 };
}

const quiet = new WeakMap<Theme, string>();

/** The muted color, moved toward ink until it reads on the track, whether that sits on the page or a card. */
export function quietOnTrack(theme: Theme): string {
  let out = quiet.get(theme);
  if (out === undefined) {
    const c = theme.colors, t = trackTint(theme);
    const bgs = [c.surface, c.raised].map((s) => mixColors(s, t.color, t.alpha) ?? s);
    out = isForcedColors(theme) ? c.ink : liftUntil(c.muted, c.ink, bgs, SCRIM_CONTRAST);
    quiet.set(theme, out);
  }
  return out;
}

/** The track. Call it before the element's own tweens: they ask for frames, which would keep the blur from being reused. */
export function paintGlassTrack(ctx: PaintContext, box: Box, r: Rect, blur: boolean): void {
  const { g, theme } = ctx;
  const c = theme.colors, dark = isDarkTheme(theme), radius = capsuleRadius(theme, r.h);
  const path = () => ctx.roundRect(r.x, r.y, r.w, r.h, radius);
  if (blur && !ctx.reducedTransparency) ctx.backdrop?.({ ...box, ...r }, path, GLASS_BLUR);
  const tint = trackTint(theme);
  path();
  fillTint(g, tint.color, tint.alpha);
  // The rim: a hairline shaded at the top, where the track dips in, and lit at the bottom.
  ctx.roundRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1, Math.max(0, radius - 0.5));
  const rim = g.createLinearGradient(r.x, r.y, r.x, r.y + r.h);
  rim.addColorStop(0, at(c.ink, dark ? 0.04 : 0.1));
  rim.addColorStop(1, dark ? at(c.ink, 0.16) : at(c.raised, 0.9));
  g.save();
  g.lineWidth = 1;
  g.strokeStyle = isForcedColors(theme) ? c.line : rim;
  g.stroke();
  g.restore();
}

/**
 * Where the bubble is this frame, sliding to its place. Its leading edge gets there before its trailing one, so
 * it stretches on the way. `x` is measured from the element, so scrolling or moving the element never sets it off.
 */
export function slideBubble(ctx: PaintContext, node: SayShapeNode, key: string, x: number, w: number): { x: number; w: number } {
  const edge = (name: string, to: number): [number, number] => [
    ctx.tween(node, `${key}:${name}`, to, MOTION.navigation),
    ctx.tween(node, `${key}:${name}:trail`, to, TRAIL_MS),
  ];
  const left = Math.min(...edge("left", x)), right = Math.max(...edge("right", x + w));
  return { x: left, w: right - left };
}

/** The bubble over the chosen part. */
export function paintGlassBubble(ctx: PaintContext, r: Rect): void {
  const { g, theme } = ctx;
  const c = theme.colors, dark = isDarkTheme(theme), radius = capsuleRadius(theme, r.h);
  const path = (inset = 0) => ctx.roundRect(r.x + inset, r.y + inset, Math.max(0, r.w - inset * 2), Math.max(0, r.h - inset * 2), Math.max(0, radius - inset));
  const down = (stops: Array<[number, string]>) => {
    const grad = g.createLinearGradient(r.x, r.y, r.x, r.y + r.h);
    for (const [p, color] of stops) grad.addColorStop(p, color);
    return grad;
  };
  if (isForcedColors(theme)) {
    path();
    g.fillStyle = c.raised;
    g.fill();
    path(1);
    g.save();
    g.lineWidth = 2;
    g.strokeStyle = c.accent;
    g.stroke();
    g.restore();
    return;
  }
  const solid = !!ctx.reducedTransparency;
  // A wide soft shadow and a close one: the bubble floats just above the track.
  for (const [blur, offsetY] of [[10, 3], [2, 1]] as const) {
    path();
    g.save();
    g.shadowColor = c.shadow;
    g.shadowBlur = blur;
    g.shadowOffsetY = offsetY;
    g.fillStyle = c.raised;
    if (!solid) g.globalAlpha *= dark ? 0.35 : 0.5;
    g.fill();
    g.restore();
  }
  path();
  g.save();
  // Clear glass: brightest at the top. On dark the light is the ink's.
  if (dark) {
    if (solid) { g.fillStyle = c.raised; g.fill(); }
    g.fillStyle = down([[0, at(c.ink, 0.3)], [0.5, at(c.ink, 0.19)], [1, at(c.ink, 0.24)]]);
  } else g.fillStyle = solid ? c.raised : down([[0, at(c.raised, 0.96)], [0.55, at(c.raised, 0.72)], [1, at(c.raised, 0.9)]]);
  g.fill();
  // Light caught in the lower edge, with a little of the accent in it.
  g.fillStyle = down([[0, at(c.accent, 0)], [0.55, at(c.accent, 0)], [1, at(c.accent, dark ? 0.2 : 0.1)]]);
  g.fill();
  g.restore();
  g.save();
  if (!dark) {
    // A hairline keeps the white bubble apart from a white page.
    path(0.5);
    g.lineWidth = 1;
    g.strokeStyle = down([[0, at(c.ink, 0.07)], [1, at(c.ink, 0.15)]]);
    g.stroke();
  }
  // The rim's light: bright along the top, gone at the sides, back at the bottom.
  const light = dark ? c.ink : c.raised;
  path(dark ? 0.5 : 1.5);
  g.lineWidth = 1;
  g.strokeStyle = down([[0, at(light, dark ? 0.6 : 1)], [0.45, at(light, dark ? 0.08 : 0.3)], [1, at(light, dark ? 0.3 : 0.9)]]);
  g.stroke();
  g.restore();
}
