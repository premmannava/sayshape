/**
 * Leaving slices out of a pie or donut by pressing its legend: the slice
 * shrinks away, the others share the whole again, and its legend row stays,
 * struck through, to press again. Part of touching a chart to change it (the
 * engine's changeChartShape option), and like a chosen shape it is view state,
 * never app state: only this chart changes, and the spec is never edited.
 *
 * With bind=, a press on the legend chooses the item instead (chart-press.ts).
 * The last slice showing can't be left out.
 */
import type { ElementView, PaintContext, PressContext } from "../component";
import type { PartSemantics } from "../a11y/semantics";
import type { Box, Rect } from "../types";
import type { ChartGeometry } from "./chart-kit";
import { ICON_TAP } from "./input";

const ROW = "legend:";
export const isLegendDetail = (detail: unknown): detail is string => typeof detail === "string" && detail.startsWith(ROW);

/**
 * The slices a person left out, by index into all of them, kept as bits. It
 * holds only for the chart line and the slice names it was chosen on.
 */
const nameKey = (labels: readonly string[]): number => {
  let h = 0x811c9dc5;
  for (const c of labels.join("\u0000")) h = Math.imul(h ^ c.codePointAt(0)!, 0x01000193);
  return h >>> 0;
};
export function leftOut(view: Readonly<ElementView> | undefined, line: number, labels: readonly string[]): boolean[] {
  const bits = view?.out && view.outFor === line && view.outOf === nameKey(labels) ? view.out : 0;
  const out = labels.map((_, i) => (bits & (1 << i)) !== 0);
  return out.every(Boolean) ? labels.map(() => false) : out;
}

/** Where a legend row is pressed: its whole line. */
const rowRect = (d: ChartGeometry, i: number): Rect => {
  const it = d.legend[i]!, h = it.swatch.h + 12;
  return { x: it.swatch.x - 6, y: it.y - h / 2, w: (it.detailX ?? it.labelX) - it.swatch.x + 12, h };
};

/** Each row as a button of its own, with a soft wash under the pointer and the focus ring. */
export function paintLegendRows(box: Box, ctx: PaintContext, d: ChartGeometry): void {
  if (!d.pie?.canHide) return;
  const { g, theme } = ctx;
  d.legend.forEach((_, i) => {
    const r = rowRect(d, i), detail = ROW + i;
    const part: Box = { node: box.node, x: box.x + r.x, y: box.y + r.y, w: r.w, h: r.h, children: [], data: box.data };
    ctx.addHit(part, { detail, reach: ICON_TAP });
    const focused = ctx.isFocused(box.node, detail);
    if (!focused && !ctx.isHovered(box.node, detail)) return;
    ctx.roundRect(part.x, part.y, part.w, part.h, theme.radius.sm);
    if (focused) { g.strokeStyle = theme.colors.focus; g.lineWidth = 2; g.stroke(); return; }
    g.save();
    g.globalAlpha *= 0.07;
    g.fillStyle = theme.colors.ink;
    g.fill();
    g.restore();
  });
}

/** Leave a slice out, or bring it back. */
export function pressLegend(ctx: PressContext, line: number): void {
  const d = ctx.target.box.data as ChartGeometry | undefined;
  const i = Number(String(ctx.target.detail).slice(ROW.length));
  if (!d?.pie?.canHide || !d.pie.slices[i]) return;
  const out = d.pie.slices.map((s) => !!s.out);
  out[i] = !out[i];
  if (out.every(Boolean)) return; // Something always shows.
  const view = ctx.view(ctx.target.node);
  view.out = out.reduce((bits, o, k) => bits | (o ? 1 << k : 0), 0);
  view.outFor = line;
  view.outOf = nameKey(d.pie.slices.map((s) => s.label));
  ctx.relayout?.();
}

/** The rows to a screen reader: a button each, saying what pressing it does. */
export function legendParts(d: ChartGeometry | undefined): PartSemantics[] {
  if (!d?.pie?.canHide) return [];
  return d.pie.slices.map((s, i): PartSemantics => ({ detail: ROW + i, role: "button", name: `${s.out ? "Show" : "Hide"} ${s.label}` }));
}
