/**
 * Diagrams that draw themselves the first time they're seen: boxes arrive
 * level by level, and each line runs from its box to the next. Drawing only.
 */
import type { PaintContext } from "../component";
import { easeOut } from "../ghost";
import type { Box } from "../types";

/** From one level to the next (less when there are many, so a tall diagram doesn't take long), and how long one takes to arrive. */
const LEVEL_MS = 170, LEVELS_MS = 1200, ARRIVE_MS = 300;

/** How far each level has arrived (0 to 1), and the lines leading to it; null once everything has, or with motion off. */
export interface BuildIn { box(level: number): number; line(from: number, to: number): number }

export function buildIn(box: Box, ctx: PaintContext, levels: number): BuildIn | null {
  const step = Math.min(LEVEL_MS, LEVELS_MS / Math.max(1, levels)), whole = step * Math.max(0, levels - 1) + ARRIVE_MS;
  const p = ctx.progress(box, "build", whole, "linear");
  if (p >= 1) return null;
  const at = p * whole, part = (start: number, ms: number) => Math.max(0, Math.min(1, (at - start) / ms));
  return {
    box: (level) => easeOut(part(level * step, ARRIVE_MS)),
    // It sets off as its own box settles, and gets there as the next one does.
    line: (from, to) => { const start = from * step + ARRIVE_MS * 0.3; return easeOut(part(start, Math.max(ARRIVE_MS * 0.7, (to - from) * step))); },
  };
}

/** Draw something on its way in: fading, and growing the last of the way about its middle. */
export function arriving(g: CanvasRenderingContext2D, r: { x: number; y: number; w: number; h: number }, p: number, draw: () => void): void {
  if (p <= 0) return;
  if (p >= 1) { draw(); return; }
  const s = 0.9 + 0.1 * p, mx = r.x + r.w / 2, my = r.y + r.h / 2;
  g.save();
  g.globalAlpha *= p;
  g.translate(mx * (1 - s), my * (1 - s));
  g.scale(s, s);
  draw();
  g.restore();
}

/** Dash the next stroke so only the first part of a line through these points shows. Undo with setLineDash([]). */
export function drawnTo(g: CanvasRenderingContext2D, points: readonly { x: number; y: number }[], p: number): void {
  let length = 0;
  for (let i = 1; i < points.length; i++) length += Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.y - points[i - 1]!.y);
  g.setLineDash([Math.max(0.01, length * p), length + 1]);
}
