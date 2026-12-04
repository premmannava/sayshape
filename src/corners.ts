/**
 * Rounded rectangles, with circular corners (every theme by default) or
 * continuous ones (a theme's `shapes.corners: "continuous"`).
 *
 * A continuous corner is the "corner smoothing" construction Figma and iOS use:
 * the curve starts `(1 + s) × r` from the corner instead of `r`, eases in along
 * a cubic bézier, crosses the middle of the corner on the same circle a plain
 * rounded corner would use, and eases out along a mirrored bézier. Where a box
 * is too small for that run, the smoothing shrinks until the corner is a plain
 * circular one, so capsules stay capsules and the path never crosses itself.
 */
import type { Theme } from "./theme";

/** How much a continuous corner is smoothed (Figma's "corner smoothing"; iOS is about 0.6). */
export const CORNER_SMOOTHING = 0.6;

type Corners = "continuous" | undefined;

/** Whether a theme draws its corners continuous. */
export function continuousCorners(theme: Pick<Theme, "shapes"> | undefined): boolean {
  return theme?.shapes?.corners === "continuous";
}

/** A rounded rectangle path with circular corners: every default theme's shape. */
export function roundRectPath(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  g.beginPath();
  g.moveTo(x + rr, y);
  g.arcTo(x + w, y, x + w, y + h, rr);
  g.arcTo(x + w, y + h, x, y + h, rr);
  g.arcTo(x, y + h, x, y, rr);
  g.arcTo(x, y, x + w, y, rr);
  g.closePath();
}

/** The measurements of one smoothed corner (see the module comment), or null where it is plain. */
interface CornerShape { r: number; p: number; a: number; b: number; c: number; d: number; arc: number }

/**
 * One continuous corner of radius `r` with at most `budget` of each edge to use.
 * Null when there's no room to smooth (the corner is then a plain circular one).
 */
function cornerShape(r: number, budget: number): CornerShape | null {
  if (!(r > 0) || !(budget > 0)) return null;
  const rr = Math.min(r, budget);
  const s = Math.min(CORNER_SMOOTHING, budget / rr - 1);
  if (!(s > 1e-3)) return null;
  const p = (1 + s) * rr;
  const deg = Math.PI / 180;
  const arcMeasure = 90 * (1 - s);
  const arc = Math.sin((arcMeasure / 2) * deg) * rr * Math.SQRT2;
  const alpha = (90 - arcMeasure) / 2;
  const p3p4 = rr * Math.tan((alpha / 2) * deg);
  const beta = 45 * s;
  const c = p3p4 * Math.cos(beta * deg);
  const d = c * Math.tan(beta * deg);
  const b = Math.max(0, (p - arc - c - d) / 3);
  return { r: rr, p, a: 2 * b, b, c, d, arc };
}

/**
 * Draws one corner at (vx, vy): the path arrives along the edge pointing back
 * at (ix, iy) and leaves along (ox, oy), both unit vectors. The current point
 * must already be on the incoming edge at least `k.p` from the corner.
 */
function traceCorner(g: CanvasRenderingContext2D, vx: number, vy: number, ix: number, iy: number, ox: number, oy: number, k: CornerShape): void {
  // A point `along` short of the corner on the incoming edge and `out` toward the outgoing one,
  // and its mirror across the corner's diagonal.
  const at = (along: number, out: number): [number, number] => [vx + ix * along + ox * out, vy + iy * along + oy * out];
  const mirror = (along: number, out: number): [number, number] => at(out, along);
  const { p, a, b, c, d, r } = k;
  const s0 = at(p, 0), c1 = at(p - a, 0), c2 = at(p - a - b, 0), e1 = at(p - a - b - c, d);
  g.lineTo(s0[0], s0[1]);
  g.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], e1[0], e1[1]);
  const cx = vx + (ix + ox) * r, cy = vy + (iy + oy) * r;
  const e2 = mirror(p - a - b - c, d);
  const start = Math.atan2(e1[1] - cy, e1[0] - cx), end = Math.atan2(e2[1] - cy, e2[0] - cx);
  let turn = end - start;
  while (turn > Math.PI) turn -= 2 * Math.PI;
  while (turn <= -Math.PI) turn += 2 * Math.PI;
  g.arc(cx, cy, r, start, start + turn, turn < 0);
  const m2 = mirror(p - a - b, 0), m1 = mirror(p - a, 0), f = mirror(p, 0);
  g.bezierCurveTo(m2[0], m2[1], m1[0], m1[1], f[0], f[1]);
}

/**
 * Adds a continuous-cornered rectangle to the current path as a closed subpath,
 * without starting a new path (like the canvas's own `roundRect`).
 */
export function traceContinuousRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const k = cornerShape(r, Math.min(w, h) / 2);
  if (!k) {
    // No room to smooth: the plain circular shape (a capsule, a circle, or square corners).
    const rr = Math.max(0, Math.min(r, w / 2, h / 2));
    g.moveTo(x + rr, y);
    g.arcTo(x + w, y, x + w, y + h, rr);
    g.arcTo(x + w, y + h, x, y + h, rr);
    g.arcTo(x, y + h, x, y, rr);
    g.arcTo(x, y, x + w, y, rr);
    g.closePath();
    return;
  }
  g.moveTo(x + k.p, y);
  traceCorner(g, x + w, y, -1, 0, 0, 1, k);
  traceCorner(g, x + w, y + h, 0, -1, -1, 0, k);
  traceCorner(g, x, y + h, 1, 0, 0, -1, k);
  traceCorner(g, x, y, 0, 1, 1, 0, k);
  g.closePath();
}

/** A rounded rectangle path with continuous corners: `roundRectPath`'s shape for `shapes.corners: "continuous"`. */
export function continuousRectPath(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  traceContinuousRect(g, x, y, w, h, r);
}

/** A rounded rectangle path in the theme's corners: circular unless the theme asks for continuous ones. */
export function themedRectPath(g: CanvasRenderingContext2D, theme: Pick<Theme, "shapes"> | undefined, x: number, y: number, w: number, h: number, r: number): void {
  if (continuousCorners(theme)) continuousRectPath(g, x, y, w, h, r);
  else roundRectPath(g, x, y, w, h, r);
}

/**
 * Adds a rounded rectangle in the theme's corners to the current path, like the
 * canvas's `roundRect` (which it calls for circular corners, so they draw as before).
 */
export function traceThemedRect(g: CanvasRenderingContext2D, theme: Pick<Theme, "shapes"> | undefined, x: number, y: number, w: number, h: number, r: number): void {
  if (continuousCorners(theme)) traceContinuousRect(g, x, y, w, h, r);
  else g.roundRect(x, y, w, h, r);
}

/** A bar rounded only at its free end (the top of a rising bar, the bottom of a falling one), square on the axis. */
export function barPath(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, up: boolean, corners?: Corners): void {
  const rr = Math.max(0, Math.min(r, w / 2, h));
  // Two corners share the free end; the sides each have one.
  const k = corners === "continuous" ? cornerShape(rr, Math.min(w / 2, h)) : null;
  g.beginPath();
  if (k) {
    if (up) {
      g.moveTo(x, y + h);
      traceCorner(g, x, y, 0, 1, 1, 0, k);
      traceCorner(g, x + w, y, -1, 0, 0, 1, k);
      g.lineTo(x + w, y + h);
    } else {
      g.moveTo(x, y);
      g.lineTo(x + w, y);
      traceCorner(g, x + w, y + h, 0, -1, -1, 0, k);
      traceCorner(g, x, y + h, 1, 0, 0, -1, k);
    }
  } else if (up) {
    g.moveTo(x, y + h);
    g.lineTo(x, y + rr);
    g.arcTo(x, y, x + rr, y, rr);
    g.lineTo(x + w - rr, y);
    g.arcTo(x + w, y, x + w, y + rr, rr);
    g.lineTo(x + w, y + h);
  } else {
    g.moveTo(x, y);
    g.lineTo(x + w, y);
    g.lineTo(x + w, y + h - rr);
    g.arcTo(x + w, y + h, x + w - rr, y + h, rr);
    g.lineTo(x + rr, y + h);
    g.arcTo(x, y + h, x, y + h - rr, rr);
  }
  g.closePath();
}
