/**
 * Pressing a chart's items: with bind=, a press on a bar, a slice, a line's
 * point or a pie's legend row puts that item's x value in state, and pressing
 * it again clears it, so the rest of a screen can follow it.
 *
 * A press only has to land in the item's column or row, not on a thin bar.
 * For the keyboard the items are one Tab stop, like a scatter's dots: the
 * arrow keys move between them and Enter chooses.
 */
import { fieldOf, isList } from "../data";
import type { PaintContext, PressContext, PropReader } from "../component";
import type { PartSemantics } from "../a11y/semantics";
import type { Box, Rect, Value } from "../types";
import { labelOf, type ChartGeometry, type Kind } from "./chart-kit";
import { accentFillOf } from "../theme";
import { runOn } from "./util";

/** The kinds with an x value per mark to press. */
export const PRESS_KINDS: readonly Kind[] = ["bar", "hbar", "line", "area", "stacked", "pie", "donut"];
const MARK = "mark:";

export interface ChartMarks {
  /** Each item's x value as the data holds it, or null for one that can't be chosen (a pie's Other). */
  values: Array<Value | null>;
  labels: string[];
  /** Where each is pressed: its column, its row, or its line of a pie's legend. */
  rects: Rect[];
  /** The one in state, or -1. */
  selected: number;
}

/** The item a part name stands for, or -1. */
export const markOf = (detail: unknown): number => (typeof detail === "string" && detail.startsWith(MARK) ? Number(detail.slice(MARK.length)) : -1);

export function chartMarks(d: ChartGeometry, w: number, items: Value | undefined, x: string, chosen: Value | undefined): ChartMarks {
  const byLabel = new Map<string, Value>();
  if (isList(items)) for (const item of items) {
    const v = fieldOf(item, x);
    if (typeof v !== "string" && typeof v !== "number" && typeof v !== "boolean") continue;
    const label = labelOf(v, x);
    if (!byLabel.has(label)) byLabel.set(label, v);
  }
  const n = d.slots.length;
  const marks: Array<{ label: string; rect: Rect; none?: boolean }> = d.pie
    ? d.pie.slices.map((s, i) => {
        const row = d.legend[i], h = row ? row.swatch.h + 10 : 0;
        return { label: s.label, rect: row ? { x: row.swatch.x - 6, y: row.y - h / 2, w: Math.min(w, (row.detailX ?? w) + 6) - row.swatch.x + 6, h } : { x: 0, y: 0, w: 0, h: 0 }, ...(s.other ? { none: true } : {}) };
      })
    : d.slots.map((s, i) => ({
        label: s.label,
        rect: d.rowH !== undefined ? { x: 0, y: d.plot.y + i * d.rowH, w, h: d.rowH } : { x: d.plot.x + (i * d.plot.w) / n, y: d.plot.y, w: d.plot.w / n, h: d.plot.h },
      }));
  const values = marks.map((m) => (m.none ? null : byLabel.get(m.label) ?? null));
  // Text and a number that read alike are one choice: state often starts as text.
  const selected = chosen === undefined || chosen === null || chosen === "" ? -1 : values.findIndex((v) => v !== null && String(v) === String(chosen));
  return { values, labels: marks.map((m) => m.label), rects: marks.map((m) => m.rect), selected };
}

/** Whether an item is the chosen one, or shares its x value. */
export const isChosen = (m: ChartMarks, i: number): boolean => m.selected >= 0 && m.values[i] !== null && m.values[i] === m.values[m.selected];

/** The item under a point: the slice there (slice), else the one whose column, row or legend line holds it. */
export function markAt(m: ChartMarks, slice: number, x: number, y: number): number {
  const i = slice >= 0 ? slice : m.rects.findIndex((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);
  return i >= 0 && m.values[i] !== null && m.values[i] !== undefined ? i : -1;
}

export const markDetail = (i: number) => MARK + i;

/** Which item the arrow keys are on: where they left off, else the chosen one, else the first that can be chosen. */
function current(m: ChartMarks, point: number | undefined): number {
  const can = (i: number) => m.values[i] !== null && m.values[i] !== undefined;
  if (point !== undefined && can(point)) return point;
  return m.selected >= 0 ? m.selected : m.values.findIndex((v) => v !== null);
}

/** The chosen point of a line or area: its column shaded behind the data. (Bars and slices dim the others instead.) */
export function paintChosen(box: Box, ctx: PaintContext, d: ChartGeometry): void {
  const r = d.marks?.rects[d.marks.selected];
  if (!r || (d.kind !== "line" && d.kind !== "area")) return;
  const { g, theme } = ctx;
  g.save();
  g.globalAlpha *= 0.14;
  g.fillStyle = accentFillOf(theme);
  ctx.roundRect(box.x + r.x, box.y + r.y, r.w, r.h, theme.radius.sm);
  g.fill();
  g.restore();
}

/** The keyboard's way in, and the ring on the item it's on. Pointers go through the whole chart's region. */
export function paintMarks(box: Box, ctx: PaintContext, m: ChartMarks): void {
  const { g, theme } = ctx;
  const at = current(m, ctx.view(box.node).point);
  m.rects.forEach((r, i) => {
    if (m.values[i] === null || r.w <= 0) return;
    const part = { node: box.node, x: box.x + r.x, y: box.y + r.y, w: r.w, h: r.h, children: [], data: box.data };
    ctx.addHit(part, { detail: markDetail(i), focusable: i === at });
    if (!ctx.isFocused(box.node, markDetail(i))) return;
    ctx.roundRect(part.x + 1, part.y + 1, part.w - 2, part.h - 2, theme.radius.sm);
    g.strokeStyle = theme.colors.focus;
    g.lineWidth = 2;
    g.stroke();
  });
}

export function pressMark(ctx: PressContext, m: ChartMarks, i: number): void {
  const p: PropReader = ctx.props(ctx.target.node);
  const bind = p.raw("bind"), value = m.values[i];
  if (!bind || value === null || value === undefined) return;
  ctx.view(ctx.target.node).point = i;
  ctx.set(bind, isChosen(m, i) ? "" : value);
  runOn(ctx);
}

/** The arrow keys, Home and End, from the item they're on; null for any other key. */
export function nextMark(m: ChartMarks, at: number, key: string): number | null {
  const can = m.values.flatMap((v, i) => (v === null ? [] : [i]));
  const k = Math.max(0, can.indexOf(at));
  const to = key === "ArrowRight" || key === "ArrowDown" ? k + 1 : key === "ArrowLeft" || key === "ArrowUp" ? k - 1 : key === "Home" ? 0 : key === "End" ? can.length - 1 : null;
  return to === null ? null : can[Math.max(0, Math.min(can.length - 1, to))] ?? null;
}

/** The items as a list to choose from. Copying skips it: the chart's table holds the same words. */
export function markParts(box: Box, m: ChartMarks, name: string, says: (i: number) => string): PartSemantics[] {
  return [
    { detail: "marks", role: "listbox", name: `${name}: choose one`, description: "Arrow keys move between items, Enter chooses one" },
    ...m.rects.flatMap((r, i): PartSemantics[] => (m.values[i] === null || r.w <= 0 ? []
      : [{ detail: markDetail(i), within: "marks", role: "option", name: says(i), selected: isChosen(m, i), rect: { x: box.x + r.x, y: box.y + r.y, w: r.w, h: r.h } }])),
  ];
}
