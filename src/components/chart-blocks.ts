/**
 * Blocks: one more choice in a chart's shape menu (chart-shape.ts). When a
 * bar chart's bars are totals of rows, group(list, 'by', 'field') summed or
 * counted, Blocks splits each bar into the rows it's made of, each block's
 * area its value, the blocks filling the bar exactly (squarify, from the
 * treemap). Hovering or focusing a block tells its name, value and share of
 * the bar; pressing it shows the same under the chart with Take out.
 *
 * Take out is a "what if" for the whole screen: the row is left out of its
 * list (Store.leaveOut), so this chart and every figure, chart, table total and
 * derive line reading that list work as if it weren't there, while the list
 * itself, the app's state and what's sent to it keep every row. The engine
 * says so in one line at the top of the screen, with Put back. Take out is
 * offered only when the rows are a list in state's own records.
 *
 * Choosing blocks is view state (ctx.view(node)). It's offered only when the
 * rows can be traced with certainty (traceGroup in expr.ts) and every bar adds up.
 */
import type { ElementView, LayoutContext, PaintContext, PressContext } from "../component";
import type { PartSemantics } from "../a11y/semantics";
import { fieldOf, isList, isRecord } from "../data";
import { traceGroup } from "../expr";
import { easeOut } from "../ghost";
import { seriesColors, type Theme } from "../theme";
import type { Box, Value } from "../types";
import { preciseText, shareText, type ChartGeometry, type Format, type Kind, type Rect } from "./chart-kit";
import { squarify } from "./chart-kinds/treemap";
import { isCodeColumn } from "./table-dress";
import { fitText } from "./input";
import { fillTint, partBox, themeFont } from "./util";

/** The shape menu's entry for blocks, beside the kinds. */
export const BLOCKS = "blocks";
/** The most rows a chart is split into: more can't be told apart. */
export const MAX_BLOCK_ROWS = 500;
/** A block narrower than this (px) is folded into "+N smaller". */
const MIN_BLOCK = 6;
/** The space between blocks once they've moved apart, and how long that takes. */
const GAP = 2;
export const BLOCKS_MS = 500;

const PART = "block:";
export const TAKE_OUT = "blocks:take";

/** One row of the list a bar totals. */
export interface BlockRow { index: number; name: string; value: number }

/**
 * Where a chart's bars come from: for each item (bar), the rows that make it up (index: its place in rows),
 * and the state list rows are the records of, for Take out (null: they can't be taken out).
 */
export interface BlocksSource { field: string | null; bars: BlockRow[][]; rows: readonly Value[]; list: string | null }

/** One block as drawn, relative to the chart's box. */
export interface Block {
  rect: Rect;
  slot: number;
  /** The row's place in the list, or -1 for the folded "+N smaller" block. */
  row: number;
  name: string;
  value: number;
  /** Its share of its bar as drawn. */
  share: number;
  /** How many rows a folded block holds. */
  folded?: number;
  id: string;
}

/** A line under the chart: the chosen block's details, with Take out when it can be. */
export interface BlocksLine { text: string; y: number; h: number; action?: { label: string; detail: string; rect: Rect } }

export interface BlocksGeometry {
  blocks: Block[];
  lines: BlocksLine[];
  /** The bars' labels, for the details. */
  labels: string[];
  format: Format;
  source: BlocksSource;
}

// ---------------------------------------------------------------- view state

/** Whether a person chose blocks for this chart's line as written (lineKey: a choice holds only for its line). */
export function blocksChosen(view: Readonly<ElementView> | undefined, key: number): boolean {
  return view?.blocks === 1 && view.blocksFor === key;
}

/** Choose blocks (or leave them): a plain chart again forgets what was chosen. Rows taken out stay out: they're the screen's. */
export function setBlocks(view: ElementView, on: boolean, key: number): void {
  for (const k of ["blocks", "blocksFor", "blockSel", "blockAt"]) delete view[k];
  if (on) {
    view.blocks = 1;
    view.blocksFor = key;
  }
}

// ---------------------------------------------------------------- source

const groupKey = (v: Value | undefined): Value => (v === undefined || isList(v) || isRecord(v) ? null : v);

/** Fields that name a row, best first. */
const NAME_FIELDS = ["name", "title", "item", "customer", "client", "product"];
/** Fields that hold when, not who: never a row's name. */
const WHEN_FIELD = /(?:date|day|week|month|quarter|year|time|period)s?$|(?:^|_)at$|[a-z]At$/;
const WHEN_VALUE = /^\d{4}-\d{2}(?:-\d{2})?(?:[T ].*)?$|^(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(?:\s+\d{1,4})?$|^(?:w|wk|week)\s*\d+$|^q[1-4](?:\s+\d{2,4})?$/i;

/** How each row is named: by a text field, by a code ("Ticket 8800"), or null for "Row 3". */
type Namer = { field: string; code?: string } | null;

/**
 * The field that best names rows, chosen from the whole list (all, not only
 * the rows a filter kept, so a bar of one rep is named like the rest): a text
 * field that tells most rows apart, preferring NAME_FIELDS, never dates,
 * months or weeks; else a column of codes (isCodeColumn); else null.
 */
function nameField(all: readonly Value[], skip: ReadonlySet<string>): Namer {
  const seen = new Map<string, { values: Set<string>; count: number; when: boolean }>();
  const order: string[] = [];
  for (const r of all) {
    if (!isRecord(r)) continue;
    for (const k of Object.keys(r)) {
      if (skip.has(k)) continue;
      const v = r[k];
      if (typeof v !== "string" || v.trim() === "") continue;
      let s = seen.get(k);
      if (!s) { seen.set(k, (s = { values: new Set(), count: 0, when: WHEN_FIELD.test(k.toLowerCase()) || k.endsWith("At") })); order.push(k); }
      s.values.add(v.trim());
      s.count++;
      if (WHEN_VALUE.test(v.trim())) s.when = true;
    }
  }
  // Mostly repeated values (a region, a status) don't tell rows apart.
  const names = order.filter((k) => { const s = seen.get(k)!; return !s.when && s.values.size > 1 && s.values.size * 2 > s.count; });
  const named = NAME_FIELDS.map((n) => names.find((k) => k.toLowerCase() === n)).find((k) => k !== undefined);
  if (named) return { field: named };
  let best: string | null = null, most = 0;
  for (const k of names) {
    const n = seen.get(k)!.values.size;
    if (n > most) { best = k; most = n; }
  }
  if (best) return { field: best };
  const first = all.find(isRecord);
  const code = first ? Object.keys(first).find((k) => !skip.has(k) && isCodeColumn(k, all)) : undefined;
  if (!code) return null;
  const word = code.replace(/(?:_?id|Id|ID|_?no|_?num|_?number|Number)$/, "").replace(/_/g, " ").replace(/([a-z0-9])([A-Z])/g, "$1 $2").trim().toLowerCase();
  return { field: code, code: word ? `${word.charAt(0).toUpperCase()}${word.slice(1)} ` : "#" };
}

/** A row's name by the namer, or "Row 3". */
function rowName(r: Value, index: number, namer: Namer): string {
  const v = namer ? fieldOf(r, namer.field) : undefined;
  if (namer?.code !== undefined && typeof v === "number") return `${namer.code}${v}`;
  return typeof v === "string" && v.trim() ? v.trim() : `Row ${index + 1}`;
}

/**
 * The rows each bar is made of, or null when blocks can't be offered: it must
 * be a bar or hbar chart of one y field, its items traced to group(rows, x, y)
 * summed or counted, at most MAX_BLOCK_ROWS rows, every value positive, every
 * bar adding up to its rows, and one bar at least holding two rows.
 */
export function blocksSource(
  written: Kind, items: Value | undefined, itemsSrc: string, x: string, fields: readonly string[],
  ctx: { scope: (name: string) => Value | undefined; derivation?: (name: string) => string | undefined },
): BlocksSource | null {
  if ((written !== "bar" && written !== "hbar") || fields.length !== 1 || !isList(items) || !items.length || !itemsSrc) return null;
  const traced = traceGroup(itemsSrc, ctx.scope, (n) => ctx.derivation?.(n));
  if (!traced || traced.by !== x || (traced.field ?? "count") !== fields[0]) return null;
  const rows = traced.rows;
  if (!isList(rows) || rows.length > MAX_BLOCK_ROWS || !rows.every(isRecord)) return null;
  const whole = traced.list ? ctx.scope(traced.list) : undefined;
  const namer = nameField(isList(whole) ? whole : rows, new Set([x, ...(traced.field ? [traced.field] : [])]));
  const byKey = new Map<Value, BlockRow[]>();
  rows.forEach((r, index) => {
    const k = groupKey(fieldOf(r, x));
    const raw = traced.field ? fieldOf(r, traced.field) : 1;
    const value = typeof raw === "number" ? raw : NaN;
    const row: BlockRow = { index, name: rowName(r, index, namer), value };
    const list = byKey.get(k);
    if (list) list.push(row);
    else byKey.set(k, [row]);
  });
  let split = false;
  const bars: BlockRow[][] = [];
  for (const item of items) {
    if (!isRecord(item)) return null;
    const mine = byKey.get(groupKey(fieldOf(item, x))) ?? [];
    const total = fieldOf(item, fields[0]!);
    if (!mine.length || typeof total !== "number") return null;
    if (!mine.every((r) => Number.isFinite(r.value) && r.value > 0)) return null;
    const sum = mine.reduce((a, r) => a + r.value, 0);
    if (Math.abs(sum - total) > 1e-9 * Math.max(1, Math.abs(sum))) return null;
    if (mine.length > 1) split = true;
    bars.push(mine);
  }
  return split ? { field: traced.field, bars, rows, list: traced.list } : null;
}

/** A row by its place in the list, and the bar it belongs to. */
export function findRow(source: BlocksSource, row: number): { slot: number; row: BlockRow } | null {
  for (let slot = 0; slot < source.bars.length; slot++) {
    const r = source.bars[slot]!.find((b) => b.index === row);
    if (r) return { slot, row: r };
  }
  return null;
}

// ---------------------------------------------------------------- layout

/** How thick bars drawn across are in this view: as tall as a control, so their blocks can be told apart. */
export const blockBarThickness = (t: Theme): number => t.control.height;

/** Squarify one bar's rows into its rectangle, folding those too small to see into one block. */
function barBlocks(bar: Rect, rows: readonly BlockRow[], slot: number): Block[] {
  const all = [...rows].sort((a, b) => b.value - a.value || a.index - b.index);
  const total = all.reduce((a, r) => a + r.value, 0);
  if (!(total > 0) || bar.w <= 0 || bar.h <= 0) return [];
  let keep = all.length;
  let shown: Array<{ row: number; name: string; value: number; folded?: number }> = [];
  let rects: Rect[] = [];
  for (let attempt = 0; attempt < 8; attempt++) {
    const folded = all.length > keep ? all.slice(keep - 1) : [];
    shown = [
      ...all.slice(0, folded.length ? keep - 1 : keep).map((r) => ({ row: r.index, name: r.name, value: r.value })),
      ...(folded.length ? [{ row: -1, name: `+${folded.length} smaller`, value: folded.reduce((a, r) => a + r.value, 0), folded: folded.length }] : []),
    ];
    // squarify wants them largest first; the folded block takes its place by size.
    shown.sort((a, b) => b.value - a.value);
    rects = squarify(shown.map((s) => s.value), bar);
    const tiny = shown.filter((s, i) => s.row >= 0 && Math.min(rects[i]!.w, rects[i]!.h) < MIN_BLOCK).length;
    if (!tiny || keep <= 2) break;
    keep = Math.max(2, keep - tiny);
  }
  return shown.map((s, i) => ({
    rect: rects[i]!, slot, row: s.row, name: s.name, value: s.value, share: s.value / total,
    ...(s.folded ? { folded: s.folded } : {}), id: `${slot}:${s.row}`,
  }));
}

/**
 * The blocks of every bar and the line under the chart. Returns how much
 * taller the chart grows for it. `controls` is false in a saved picture: no
 * chosen block's details.
 */
export function layoutBlocks(
  g: ChartGeometry, source: BlocksSource, view: Readonly<ElementView> | undefined, format: Format, top: number, width: number,
  ctx: Pick<LayoutContext, "theme" | "measure">, controls: boolean,
): { geometry: BlocksGeometry; extra: number } {
  const t = ctx.theme;
  const blocks: Block[] = [];
  g.slots.forEach((slot, i) => {
    const bar = slot.bar;
    const rows = source.bars[i] ?? [];
    if (bar && rows.length) blocks.push(...barBlocks(bar, rows, i));
  });
  const labels = g.slots.map((s) => s.label);
  const lines: BlocksLine[] = [];
  const actionFont = themeFont(t, 600, t.text.caption);
  const h = Math.max(Math.round(t.text.caption * 1.4) + t.space.sm * 2, 32);
  let y = top + t.space.sm;
  const line = (text: string, action: { label: string; detail: string } | null) => {
    const aw = action ? Math.ceil(ctx.measure.width(action.label, actionFont)) + t.space.md * 2 : 0;
    lines.push({
      text, y, h,
      ...(action ? { action: { ...action, rect: { x: Math.max(0, width - aw), y: y + 2, w: aw, h: h - 4 } } } : {}),
    });
    y += h;
  };
  const sel = controls && view?.blockSel ? findRow(source, view.blockSel - 1) : null;
  if (sel) {
    const b = blocks.find((k) => k.row === sel.row.index);
    if (b) line(`${b.name}: ${detailText(b, labels, format)}`, source.list ? { label: "Take out", detail: TAKE_OUT } : null);
  }
  return { geometry: { blocks, lines, labels, format, source }, extra: lines.length ? y - top : 0 };
}

/** A block's value and share of its bar, as its tip and details say them. */
export function detailText(b: Block, labels: readonly string[], format: Format): string {
  const value = preciseText(b.value, format).replace(/\.00$/, "");
  return `${b.folded ? `${value} together` : value} · ${shareText(b.share)} of ${labels[b.slot] ?? "the bar"}`;
}

// ---------------------------------------------------------------- paint

const blockDetail = (b: Block) => PART + b.id;
const blockOf = (bg: BlocksGeometry, detail: unknown): Block | undefined =>
  typeof detail === "string" && detail.startsWith(PART) ? bg.blocks.find((b) => blockDetail(b) === detail) : undefined;

/** The block the keyboard is on: the one last moved to, or the first. */
function current(bg: BlocksGeometry, view: Readonly<ElementView>): number {
  const at = (view.blockAt ?? 1) - 1;
  return at >= 0 && at < bg.blocks.length ? at : 0;
}

/**
 * Draw the blocks over the bars the chart has drawn: lines in the color under
 * the chart split each bar, moving apart once (in BLOCKS_MS) and then still.
 * The block under the pointer or focus is outlined with its tip, the chosen
 * one too; the lines under the chart and their actions follow.
 */
export function paintBlocks(
  box: Box, ctx: PaintContext, bg: BlocksGeometry, reveal: number,
  tip: (anchor: { x: number; y: number; gap?: number }, heading: string, rows: Array<{ text: string; color: string }>) => void,
): void {
  const { g, theme } = ctx;
  const c = theme.colors;
  const ox = box.x, oy = box.y;
  const view = ctx.view(box.node);
  // While the bars draw in, the blocks wait (their regions don't: the keyboard can reach them at once).
  const shown = reveal >= 1;
  // Once, when they're first shown: from touching to GAP apart. With motion off, progress is 1 at once.
  const apart = shown ? GAP * easeOut(ctx.progress(box, `blocks:${view.blocksFor ?? 0}:${view.shapeTurn ?? 0}`, BLOCKS_MS, "linear")) : 0;
  const at = current(bg, view);
  let hot: Block | undefined;
  bg.blocks.forEach((b, i) => {
    const r = { x: ox + b.rect.x, y: oy + b.rect.y, w: b.rect.w, h: b.rect.h };
    if (b.folded && shown) {
      // The folded block reads as many small ones together: a lighter tint over the bar.
      g.fillStyle = c.raised;
      g.save();
      g.globalAlpha *= 0.45;
      g.fillRect(r.x, r.y, r.w, r.h);
      g.restore();
    }
    if (apart > 0.05) {
      g.save();
      g.strokeStyle = c.raised;
      g.lineWidth = apart;
      g.strokeRect(r.x, r.y, r.w, r.h);
      g.restore();
    }
    // One Tab stop for them all: the arrow keys move between them.
    const part: Box = { ...partBox(box, r.x, r.y, r.w, r.h), data: box.data };
    ctx.addHit(part, { detail: blockDetail(b), focusable: i === at });
    if (ctx.isHovered(box.node, blockDetail(b)) || ctx.isFocused(box.node, blockDetail(b))) hot = b;
  });
  const chosen = view.blockSel ? bg.blocks.find((b) => b.row === view.blockSel! - 1) : undefined;
  for (const b of shown ? [chosen, hot] : []) {
    if (!b) continue;
    g.save();
    g.strokeStyle = c.ink;
    g.lineWidth = 2;
    g.strokeRect(ox + b.rect.x + 1, oy + b.rect.y + 1, Math.max(0, b.rect.w - 2), Math.max(0, b.rect.h - 2));
    g.restore();
  }
  if (hot && ctx.isFocused(box.node, blockDetail(hot))) {
    ctx.roundRect(ox + hot.rect.x - 2, oy + hot.rect.y - 2, hot.rect.w + 4, hot.rect.h + 4, 3);
    g.strokeStyle = c.focus;
    g.lineWidth = 2;
    g.stroke();
  }
  // The lines under the chart.
  g.textBaseline = "middle";
  for (const line of bg.lines) {
    g.textAlign = "left";
    g.font = themeFont(theme, 400, theme.text.caption);
    g.fillStyle = c.ink;
    const room = (line.action ? line.action.rect.x - theme.space.sm : box.w);
    g.fillText(fitText(g, line.text, Math.max(0, room)), ox, oy + line.y + line.h / 2);
    const a = line.action;
    if (!a) continue;
    const r = { x: ox + a.rect.x, y: oy + a.rect.y, w: a.rect.w, h: a.rect.h };
    ctx.roundRect(r.x, r.y, r.w, r.h, theme.radius.sm);
    fillTint(g, c.ink, ctx.isHovered(box.node, a.detail) ? 0.1 : 0.06);
    g.font = themeFont(theme, 600, theme.text.caption);
    g.fillStyle = c.ink;
    g.textAlign = "center";
    g.fillText(a.label, r.x + r.w / 2, r.y + r.h / 2 + 1);
    if (ctx.isFocused(box.node, a.detail)) {
      ctx.roundRect(r.x - 2, r.y - 2, r.w + 4, r.h + 4, theme.radius.sm + 2);
      g.strokeStyle = c.focus;
      g.lineWidth = 2;
      g.stroke();
    }
    ctx.addHit({ ...partBox(box, r.x, r.y, r.w, r.h), data: box.data }, { detail: a.detail });
  }
  if (hot) {
    const anchor = ctx.pointer && ctx.isHovered(box.node, blockDetail(hot))
      ? ctx.pointer
      : { x: ox + hot.rect.x + hot.rect.w / 2 - 13, y: oy + hot.rect.y, gap: 6 };
    tip(anchor, hot.name, [{ text: detailText(hot, bg.labels, bg.format), color: seriesColors(theme)[0]! }]);
  }
}

// ---------------------------------------------------------------- press and keys

/** Pressing a block chooses it (its details and Take out show under the chart); Take out leaves its row out of the screen. */
export function pressBlocks(ctx: PressContext, bg: BlocksGeometry): boolean {
  const detail = ctx.target.detail;
  const view = ctx.view(ctx.target.node);
  const b = blockOf(bg, detail);
  if (b) {
    view.blockAt = bg.blocks.indexOf(b) + 1;
    if (b.row >= 0) view.blockSel = view.blockSel === b.row + 1 ? 0 : b.row + 1;
    if (!view.blockSel) delete view.blockSel;
    ctx.relayout?.();
    return true;
  }
  if (detail === TAKE_OUT && view.blockSel) {
    const found = findRow(bg.source, view.blockSel - 1);
    const row = found && bg.source.rows[found.row.index];
    delete view.blockSel;
    delete view.blockAt;
    // The engine lays the screen out again, announces it and moves the keyboard to Put back at the top.
    if (found && row !== undefined && bg.source.list) ctx.leaveOut?.(bg.source.list, row, found.row.name);
    ctx.relayout?.();
    return true;
  }
  return false;
}

/** The arrow keys move between blocks, Home and End to the ends; Enter and Space press. */
export function keyBlocks(ctx: PressContext, bg: BlocksGeometry, key: string): boolean {
  const b = blockOf(bg, ctx.target.detail);
  if (!b) return false;
  if (key === "Enter" || key === " ") return pressBlocks(ctx, bg);
  const n = bg.blocks.length, at = bg.blocks.indexOf(b);
  const next = key === "ArrowRight" || key === "ArrowDown" ? at + 1 : key === "ArrowLeft" || key === "ArrowUp" ? at - 1 : key === "Home" ? 0 : key === "End" ? n - 1 : null;
  if (next === null) return false;
  const to = Math.max(0, Math.min(n - 1, next));
  ctx.view(ctx.target.node).blockAt = to + 1;
  ctx.focusPart?.(blockDetail(bg.blocks[to]!));
  return true;
}

/** Whether a region's detail is one of the blocks' own. */
export const isBlocksDetail = (detail: unknown): boolean =>
  typeof detail === "string" && (detail.startsWith(PART) || detail === TAKE_OUT);

// ---------------------------------------------------------------- screen readers

/** The blocks to a screen reader: a group per chart, a button per block, and the actions under it. */
export function blocksParts(bg: BlocksGeometry, view: Readonly<ElementView> | undefined): PartSemantics[] {
  const parts: PartSemantics[] = [{ detail: "blocks", role: "group", name: "Blocks: each bar split into the rows it adds up" }];
  for (const b of bg.blocks) {
    parts.push({
      detail: blockDetail(b), within: "blocks", role: "button",
      name: `${b.name}, ${detailText(b, bg.labels, bg.format)}`,
      ...(b.row >= 0 ? { pressed: view?.blockSel === b.row + 1 } : {}),
    });
  }
  for (const line of bg.lines) {
    parts.push({ detail: `blocks:line:${line.y}`, role: "text", name: line.text });
    if (line.action) parts.push({ detail: line.action.detail, role: "button", name: `${line.action.label}: ${line.text.split(":")[0]!}` });
  }
  return parts;
}
