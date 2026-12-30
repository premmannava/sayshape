/**
 * schedule view=month: a month calendar. Weeks start on Sunday, and only as
 * many week rows as the month needs. An item is a pill on its day, or one bar
 * over the days it covers, broken at week ends. Under NARROW_MONTH a cell
 * can't hold words, so it gets dots and the month's items are listed below.
 *
 * The month shown is view state (a month count, y * 12 + m - 1).
 */
import type { ElementView, PaintContext } from "../component";
import { daysInMonth, fromDays, MONTHS, toDays, weekday, WEEKDAYS, type CivilDate } from "../dates";
import { ellipsize, type TextMeasurer } from "../text";
import type { Theme } from "../theme";
import type { Box } from "../types";
import type { Block, ScheduleGeometry } from "./schedule";
import { isSoft } from "./soft";
import { chevron, fillTint, themeFont, toneColor, type Tone } from "./util";

/** Narrower than this, cells get dots and the items are listed under the grid. */
export const NARROW_MONTH = 480;
/** The most items a cell shows (pills) or counts out (dots) before "+n". */
const SLOTS = 3;

/** An item as the month view reads it: days as toDays numbers, both ends included. */
export interface MonthItem {
  index: number;
  key: string | number | null;
  label: string;
  lane: string;
  from: number;
  to: number;
  /** "09:00", or "" for none. */
  time: string;
  color: number;
  tone: Tone | null;
}

interface Rect { x: number; y: number; w: number; h: number }

export interface MonthDay extends Rect {
  day: number;
  today: boolean;
  /** Items that didn't get a pill (wide). */
  more: number;
  /** Narrow: the color of each item on this day. */
  dots: Array<{ color: number; tone: Tone | null }>;
}

/** One stretch of an item within a week. */
export interface MonthBar extends Rect {
  detail: string;
  /** Whether the item carries on before or after this stretch. */
  left: boolean;
  right: boolean;
}

export interface MonthGeometry {
  /** y * 12 + m - 1, and the first and last months the arrows reach. */
  at: number;
  first: number;
  last: number;
  name: string;
  headH: number;
  /** Arrow buttons, when the items cover more than one month. */
  prev: Rect | null;
  next: Rect | null;
  weekY: number;
  weekH: number;
  days: MonthDay[];
  /** Top of each week row, and the bottom of the last. */
  lines: number[];
  narrow: boolean;
  /** Pills and bars (wide), or list rows (narrow). */
  bars: MonthBar[];
  headings: Array<{ text: string; y: number }>;
}

/** The color a series index or tone stands for. */
export function blockColor(theme: Theme, b: { color: number; tone: Tone | null }): string {
  if (b.tone) return toneColor(theme, b.tone === "default" ? "accent" : b.tone);
  const c = theme.colors;
  return [c.series1, c.series2, c.series3, c.series4, c.series5, c.series6][((b.color % 6) + 6) % 6]!;
}

const monthIndex = (c: CivilDate) => c.y * 12 + c.m - 1;
const monthOf = (at: number) => ({ y: Math.floor(at / 12), m: (at % 12) + 1 });
const shortDay = (n: number) => {
  const c = fromDays(n);
  return `${MONTHS[c.m - 1]!.slice(0, 3)} ${c.d}`;
};
const longDay = (n: number) => {
  const c = fromDays(n);
  return `${WEEKDAYS[weekday(c)]!.slice(0, 3)}, ${MONTHS[c.m - 1]!.slice(0, 3)} ${c.d}, ${c.y}`;
};

/** The month to show: the one the arrows left, else today's if an item is in it, else the first. */
function shownMonth(items: readonly MonthItem[], today: CivilDate | null, view: ElementView | undefined, first: number, last: number): number {
  const chosen = view?.month;
  if (chosen !== undefined) return Math.max(first, Math.min(last, chosen));
  if (today) {
    const start = toDays({ ...today, d: 1 }), end = start + daysInMonth(today.y, today.m) - 1;
    if (items.some((it) => it.from <= end && it.to >= start)) return monthIndex(today);
  }
  return first;
}

interface MonthInput {
  width: number;
  top: number;
  theme: Theme;
  measure: TextMeasurer;
  today: CivilDate | null;
  view?: ElementView;
}

export function monthLayout(items: readonly MonthItem[], o: MonthInput): { month: MonthGeometry; blocks: Block[]; h: number } {
  const t = o.theme, width = o.width;
  const first = monthIndex(fromDays(Math.min(...items.map((i) => i.from))));
  const last = monthIndex(fromDays(Math.max(...items.map((i) => i.to))));
  const at = shownMonth(items, o.today, o.view, first, last);
  const { y, m } = monthOf(at);
  const start = toDays({ y, m, d: 1 }), count = daysInMonth(y, m), end = start + count - 1;
  const lead = weekday({ y, m, d: 1 });
  const narrow = width < NARROW_MONTH;
  const lineH = Math.round(t.text.caption * 1.35);
  const headH = t.control.height + t.space.sm;
  const weekH = lineH + t.space.sm;
  const pad = narrow ? t.space.xs : t.space.sm;
  const cellW = (width - 2 * pad) / 7;
  const numH = lineH + t.space.sm;
  const pillH = lineH + 4, gap = 3;

  // Everything on screen this month, in reading order: by day, then time.
  const shown = items.filter((i) => i.from <= end && i.to >= start)
    .sort((a, b) => Math.max(a.from, start) - Math.max(b.from, start) || a.time.localeCompare(b.time) || a.index - b.index);
  const blocks: Block[] = shown.map((i) => {
    const range = i.from === i.to ? "" : `${shortDay(i.from)} – ${shortDay(i.to)}`;
    return {
      index: i.index, detail: `item:${i.index}`, key: i.key, label: i.label, lane: i.lane, from: i.from, to: i.to,
      cells: [i.from === i.to ? longDay(i.from) : `${longDay(i.from)} – ${longDay(i.to)}`, i.time],
      when: [range, i.time].filter(Boolean).join(" · "), color: i.color, tone: i.tone,
      x: 0, y: 0, w: 0, h: 0,
    };
  });

  const weekY = o.top + headH;
  const days: MonthDay[] = [], bars: MonthBar[] = [], lines: number[] = [], headings: MonthGeometry["headings"] = [];
  let rowY = weekY + weekH;
  for (let w = 0; w < Math.ceil((lead + count) / 7); w++) {
    const w0 = start - lead + w * 7;
    const d0 = Math.max(start, w0), d1 = Math.min(end, w0 + 6);
    // Longer stretches take the upper slots, so a bar stays in one line across its week.
    const here = shown.filter((i) => i.from <= d1 && i.to >= d0)
      .map((i) => ({ i, a: Math.max(i.from, d0), b: Math.min(i.to, d1) }))
      .sort((p, q) => p.a - q.a || (q.b - q.a) - (p.b - p.a) || p.i.time.localeCompare(q.i.time) || p.i.index - q.i.index);
    const ends: number[] = [];
    const placed = here.map((s) => {
      let slot = ends.findIndex((e) => e < s.a);
      if (slot < 0) slot = ends.length;
      ends[slot] = s.b;
      return { ...s, slot };
    });
    const used = Math.min(SLOTS, ends.length);
    const hidden = placed.filter((p) => p.slot >= SLOTS);
    const h = narrow
      ? Math.max(t.control.height + t.space.sm, numH + lineH)
      : Math.max(numH + 2 * (pillH + gap), numH + used * (pillH + gap) + (hidden.length ? lineH : 0) + t.space.xs);
    lines.push(rowY);
    for (let d = d0; d <= d1; d++) {
      const on = here.filter((s) => s.a <= d && s.b >= d);
      days.push({
        x: pad + (d - w0) * cellW, y: rowY, w: cellW, h, day: d - start + 1,
        today: !!o.today && toDays(o.today) === d,
        more: hidden.filter((s) => s.a <= d && s.b >= d).length,
        dots: narrow ? on.map((s) => ({ color: s.i.color, tone: s.i.tone })) : [],
      });
    }
    if (!narrow) {
      for (const p of placed) {
        if (p.slot >= SLOTS) continue;
        const left = p.i.from < p.a, right = p.i.to > p.b;
        const x0 = pad + (p.a - w0) * cellW + (left ? 0 : 3), x1 = pad + (p.b - w0 + 1) * cellW - (right ? 0 : 3);
        bars.push({ detail: `item:${p.i.index}`, left, right, x: x0, y: rowY + numH + p.slot * (pillH + gap), w: x1 - x0, h: pillH });
      }
    }
    rowY += h;
  }
  lines.push(rowY);

  if (narrow) {
    let day = 0;
    const rowH = t.control.height + t.space.xs;
    for (const b of blocks) {
      const d = Math.max(b.from, start);
      if (d !== day) {
        day = d;
        rowY += t.space.sm;
        headings.push({ text: `${WEEKDAYS[weekday(fromDays(d))]}, ${shortDay(d)}`, y: rowY + lineH / 2 });
        rowY += lineH + t.space.xs;
      }
      bars.push({ detail: b.detail, left: false, right: false, x: t.space.sm, y: rowY, w: width - 2 * t.space.sm, h: rowH });
      rowY += rowH + t.space.xs;
    }
    rowY += t.space.xs;
  }

  // Where each item is for focus and screen readers: its first stretch, else its first day's cell.
  for (const b of blocks) {
    const r: Rect = bars.find((x) => x.detail === b.detail) ?? days[Math.max(b.from, start) - start]!;
    b.x = r.x; b.y = r.y; b.w = r.w; b.h = r.h;
  }

  const side = t.control.height;
  const arrow = (fromRight: number): Rect => ({ x: width - t.space.xs - side * fromRight, y: o.top + (headH - side) / 2, w: side, h: side });
  const many = last > first;
  return {
    blocks, h: rowY - o.top,
    month: {
      at, first, last, name: `${MONTHS[m - 1]} ${y}`, headH,
      prev: many ? arrow(2) : null, next: many ? arrow(1) : null,
      weekY, weekH, days, lines, narrow, bars, headings,
    },
  };
}

/** The month the arrows lead to, or null at either end. */
export const stepMonth = (m: MonthGeometry, by: number): number | null => (m.at + by < m.first || m.at + by > m.last ? null : m.at + by);

export function paintMonth(box: Box, ctx: PaintContext, d: ScheduleGeometry, m: MonthGeometry, hit: (r: Rect, detail: string, focusable: boolean) => void): void {
  const { g, theme } = ctx;
  const c = theme.colors, ox = box.x, oy = box.y;
  const soft = isSoft(theme);
  const measure = { width: (s: string, f: string) => { g.font = f; return g.measureText(s).width; } };
  const write = (s: string, x: number, y: number, room: number, font: string, color: string, align: CanvasTextAlign = "left") => {
    const shown = ellipsize(s, Math.max(0, room), font, measure);
    g.font = font;
    g.fillStyle = color;
    g.textAlign = align;
    g.fillText(shown, x, y);
  };
  const ring = (r: Rect, radius: number) => {
    ctx.roundRect(r.x - 1, r.y - 1, r.w + 2, r.h + 2, radius);
    g.strokeStyle = c.focus;
    g.lineWidth = 2;
    g.stroke();
  };
  g.textBaseline = "middle";

  // Header: the month, and arrows when there's more than one.
  const headY = oy + d.frame.y + m.headH / 2;
  const room = (m.prev ? m.prev.x : d.viewW) - 2 * theme.space.md;
  write(m.name, ox + theme.space.md, headY, room, themeFont(theme, 600, theme.text.body + 1), c.ink);
  for (const [r, by, detail] of [[m.prev, -1, "month:prev"], [m.next, 1, "month:next"]] as const) {
    if (!r) continue;
    const at = { x: ox + r.x, y: oy + r.y, w: r.w, h: r.h };
    const live = stepMonth(m, by) !== null;
    hit(at, detail, true);
    if (live && ctx.isHovered(box.node, detail)) { ctx.roundRect(at.x + 2, at.y + 2, at.w - 4, at.h - 4, theme.radius.sm); fillTint(g, c.ink, 0.06); }
    chevron(g, at.x + at.w / 2, at.y + at.h / 2, 10, by < 0 ? "left" : "right", live ? c.ink : c.line);
    if (ctx.isFocused(box.node, detail)) ring(at, theme.radius.sm);
  }

  const cellW = m.days[0]!.w;
  // The first week is the short one at the start, so its length says which column day 1 is in.
  const lead = 7 - m.days.filter((day) => day.y === m.days[0]!.y).length;
  const gridX = m.days[0]!.x - lead * cellW;
  WEEKDAYS.forEach((name, i) => {
    // Over the day numbers: at each cell's left when wide, centred when narrow.
    const x = ox + gridX + i * cellW + (m.narrow ? cellW / 2 : theme.space.sm);
    write(name.slice(0, cellW < 40 ? 2 : 3), x, oy + m.weekY + m.weekH / 2, cellW, d.fonts.head, c.muted, m.narrow ? "center" : "left");
  });

  // Week lines, across the whole grid.
  g.save();
  g.globalAlpha *= soft ? 0.6 : 0.9;
  g.strokeStyle = c.line;
  g.lineWidth = 1;
  for (const y of m.narrow ? [m.lines[0]!, m.lines.at(-1)!] : m.lines.slice(0, -1)) {
    g.beginPath();
    g.moveTo(ox + theme.space.sm, Math.round(oy + y) + 0.5);
    g.lineTo(ox + box.w - theme.space.sm, Math.round(oy + y) + 0.5);
    g.stroke();
  }
  g.restore();

  const lineH = Math.round(theme.text.caption * 1.35);
  for (const day of m.days) {
    const x = ox + day.x, y = oy + day.y, mid = x + day.w / 2;
    const nx = m.narrow ? mid : x + theme.space.sm + lineH / 2;
    const ny = y + theme.space.xs + lineH / 2 + 1;
    if (day.today) {
      ctx.roundRect(nx - lineH / 2 - 2, ny - lineH / 2 - 2, lineH + 4, lineH + 4, (lineH + 4) / 2);
      g.fillStyle = c.accent;
      g.fill();
    }
    write(String(day.day), nx, ny, day.w, day.today ? d.fonts.head : d.fonts.small, day.today ? c.onAccent : c.ink, "center");
    if (m.narrow && day.dots.length) {
      const dots = day.dots.slice(0, SLOTS), extra = day.dots.length - dots.length;
      const size = 5, step = 7;
      const label = extra ? `+${extra}` : "";
      const lw = label ? measure.width(label, d.fonts.small) + 1 : 0;
      let dx = mid - (dots.length * step - (step - size) + lw) / 2;
      const dy = ny + lineH / 2 + 7;
      for (const dot of dots) {
        ctx.roundRect(dx, dy - size / 2, size, size, size / 2);
        g.fillStyle = blockColor(theme, dot);
        g.fill();
        dx += step;
      }
      if (label) write(label, dx - 1, dy, day.x + day.w, d.fonts.small, c.muted);
    }
    if (!m.narrow && day.more) {
      const below = Math.max(...m.bars.filter((b) => b.y >= day.y && b.y < day.y + day.h).map((b) => b.y + b.h));
      write(`+${day.more} more`, x + theme.space.sm, oy + below + lineH / 2 + 1, day.w - theme.space.sm - 2, d.fonts.small, c.muted);
    }
  }

  for (const h of m.headings) write(h.text, ox + theme.space.md, oy + h.y, box.w - 2 * theme.space.md, d.fonts.head, c.muted);

  const selected = ctx.props(box.node).bound();
  const seen = new Set<string>();
  for (const bar of m.bars) {
    const b = d.blocks.find((x) => x.detail === bar.detail)!;
    const r = { x: ox + bar.x, y: oy + bar.y, w: bar.w, h: bar.h };
    const color = blockColor(theme, b);
    const isSel = d.pressable && b.key !== null && selected === b.key;
    const hover = d.pressable && ctx.isHovered(box.node, bar.detail);
    const radius = Math.min(theme.radius.sm + 2, r.h / 2);
    // A square end says the item carries on into the next week.
    const shape = () => {
      ctx.roundRect(r.x, r.y, r.w, r.h, radius);
      if (bar.left) g.rect(r.x, r.y, radius, r.h);
      if (bar.right) g.rect(r.x + r.w - radius, r.y, radius, r.h);
    };
    shape();
    g.fillStyle = c.raised;
    g.fill();
    shape();
    fillTint(g, color, isSel ? 0.42 : hover ? 0.34 : m.narrow ? 0.14 : 0.24);
    if (isSel) {
      ctx.roundRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1, radius);
      g.strokeStyle = color;
      g.lineWidth = 1.5;
      g.stroke();
    }
    const ty = r.y + r.h / 2;
    if (m.narrow) {
      ctx.roundRect(r.x + theme.space.sm, ty - 4, 8, 8, 4);
      g.fillStyle = color;
      g.fill();
      const lx = r.x + theme.space.sm + 16;
      const when = b.when ? Math.min(measure.width(b.when, d.fonts.small), r.w * 0.45) : 0;
      write(b.label, lx, ty, r.x + r.w - theme.space.sm - (when ? when + theme.space.sm : 0) - lx, d.fonts.label, c.ink);
      if (when) write(b.when, r.x + r.w - theme.space.sm, ty, when + 1, d.fonts.small, c.ink, "right");
    } else {
      const pad = 5, inner = r.w - 2 * pad;
      const time = b.cells[1];
      const tw = time ? measure.width(`${time} `, d.fonts.small) : 0;
      // The time goes first only when the whole label still fits beside it.
      const timed = tw > 0 && tw + measure.width(b.label, d.fonts.label) <= inner;
      if (timed) write(time, r.x + pad, ty, tw, d.fonts.small, c.ink);
      write(b.label, r.x + pad + (timed ? tw : 0), ty, inner - (timed ? tw : 0), d.fonts.label, c.ink);
    }
    if (d.pressable) {
      // One Tab stop for an item, however many stretches it has.
      hit(r, bar.detail, !seen.has(bar.detail));
      if (!seen.has(bar.detail) && ctx.isFocused(box.node, bar.detail)) ring(r, radius + 1);
      seen.add(bar.detail);
    }
  }
}
