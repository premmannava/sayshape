/**
 * The chart toolkit: the types, scales, number formats, titles, legends and
 * bar painting that every kind of chart shares. chart.ts draws bar, hbar,
 * line, pie and donut with it; each kind in chart-kinds/ (funnel, waterfall)
 * is built from the same parts, so a new kind is one small module.
 *
 * Like the rest of a component, layout helpers here only measure (headless),
 * and paint helpers only use theme tokens.
 */
import { readNumber } from "../read-values";
import type { ChartMarks } from "./chart-press";
import { currencyOf, currencyOptions, isMoney, type CurrencyCode } from "../currency";
import type { ComponentDef, LayoutContext } from "../component";
import { fitLines, wrapText, type TextMeasurer } from "../text";
import { fieldOf, isList, isRecord } from "../data";
import { CHART_SIZES, type ChartSizes, isDark, isDarkTheme, mixColors, parseColor, sizesOf, type Theme } from "../theme";
import type { Value } from "../types";
import { fillTint, themeFont } from "./util";

/** The most items one chart draws. Larger lists show a message instead. */
export const MAX_CHART_ITEMS = 200;

export const KINDS = ["bar", "hbar", "line", "area", "stacked", "pie", "donut", "funnel", "waterfall", "bullet", "heatmap", "scatter", "treemap", "sankey"] as const;
export const FORMATS = ["number", "money", "percent"] as const;
export type Kind = (typeof KINDS)[number];

/** How values read; a currency's code is money in that currency. */
export type Format = (typeof FORMATS)[number] | CurrencyCode;
export const LOCALE = "en-US";

export interface Rect { x: number; y: number; w: number; h: number }

export interface ChartSlot {
  /** The label as written in the data ("—" when missing). */
  label: string;
  /** The label as drawn, cut to fit, or null when thinned out to make room. */
  shownLabel: string | null;
  /** A long label's second line, when it wrapped onto two instead of being cut. */
  shownLabel2?: string;
  /** Where the label's centre is drawn: the slot's centre, moved in if it would stick out of the box. */
  labelX: number;
  /** Centre of the slot along x. */
  cx: number;
  /** The first series' value, or null for a gap. */
  value: number | null;
  /** Every series' value, in y's order. */
  values: Array<number | null>;
  /** Bar charts: the first series' bar, from the zero line to the value. */
  bar?: Rect;
  /** Bar charts: each series' bar, side by side in the slot; null for a gap. */
  bars?: Array<Rect | null>;
  /** Line charts: where the first series' value is. */
  point?: { x: number; y: number };
  /** Line charts: each series' point; null for a gap. */
  points?: Array<{ x: number; y: number } | null>;
  /** Horizontal bars: the centre of the item's row along y. */
  cy?: number;
  /** The tooltip's lines for this slot, when a kind says more than "Value: 12". */
  notes?: string[];
  /** For each note, the series color its dot takes (an index into the series colors), or null for the accent. */
  noteSeries?: Array<number | null>;
  /** Horizontal bars: each series' value as drawn at the end of its bar; null for a gap. */
  valueLabels?: Array<{ text: string; x: number; y: number; align: "left" | "right" } | null>;
}

/** One entry of the legend below a chart, relative to the box. */
export interface LegendItem {
  /** Index into the theme's series colors. */
  color: number;
  /** Where the swatch is. */
  swatch: Rect;
  /** The name, as written and as drawn (cut to fit). */
  label: string;
  shownLabel: string;
  labelX: number;
  /** Pie and donut: the value and share ("$12K · 34%"), as drawn, right-aligned at detailX. */
  detail?: string;
  detailX?: number;
  /** Centre line of the entry's text. */
  y: number;
  /** A pie's slice the person left out: drawn struck through. */
  out?: boolean;
}

export interface PieSlice {
  label: string;
  value: number;
  /** Share of the total, 0 to 1. */
  share: number;
  /** Angles in radians, clockwise from the top. */
  start: number;
  end: number;
  color: number;
  /** True for the slice that sums the smallest items. */
  other?: boolean;
  /** Left out by the person, from the legend (pie-hide.ts): no share, and nothing drawn. */
  out?: boolean;
}

/** Layers written under a bar or line chart (chart-layers.ts), placed on its plot. */
export interface ChartLayers {
  /** Another field of the same items as a line; color is an index into the series colors. */
  lines: Array<{ label: string; field: string; color: number; runs: Array<Array<{ x: number; y: number }>>; values: Array<number | null>; format: Format }>;
  /** A second scale down the right side, for lines in another unit. */
  right?: { format: Format; ticks: Array<{ value: number; y: number; label: string }> };
  /** A level across the plot; text is its name and value as drawn. */
  rules: Array<{ y: number; value: number; label: string; text: string }>;
  /** A marker at one item. */
  notes: Array<{ x: number; index: number; label: string }>;
  /** A shaded range; top and bottom are where it's drawn, text its name and range as drawn, tone the color role. */
  bands: Array<{ top: number; bottom: number; from: number; to: number; label: string; text: string; tone: string }>;
}

/** Everything paint needs, relative to the chart's box. */
export type ChartGeometry = {
  /** values=true on bar, hbar and stacked: write a value on every bar that has room. */
  values?: boolean;
  /** highlight= on bar, hbar and stacked: the slots kept in full color while the others are muted. */
  highlight?: number[];
  /** Lines curve softly between points, never past them, unless curve=straight. Also on chart-line layers. */
  smooth?: boolean;
  /** bind=: the items people can press (chart-press.ts). */
  marks?: ChartMarks;
  /** Bar and line: what the chart-line, chart-rule and chart-note lines under it add. */
  layers?: ChartLayers;
  kind: Kind;
  title: string[];
  titleFont: string;
  titleLH: number;
  labelFont: string;
  /** Shown instead of a plot: no data, too many items, too narrow. */
  message?: string;
  /** The message as drawn: wrapped to the box, at most three lines. */
  messageLines?: string[];
  plot: Rect;
  /** Value axis ticks, top to bottom is not guaranteed; y is where each is drawn. */
  ticks: Array<{ value: number; y: number; label: string }>;
  /** Where 0 is, when it's on the scale. */
  zeroY: number | null;
  /** Horizontal bars: where 0 is across the plot. */
  zeroX?: number;
  /** Horizontal bars: each row's height. */
  rowH?: number;
  min: number;
  max: number;
  slots: ChartSlot[];
  /** Line charts: runs of neighbouring values of the first series, broken at gaps. */
  segments: Array<Array<{ x: number; y: number }>>;
  /** Line charts: the runs of every series, in y's order (the first is `segments`). */
  seriesSegments: Array<Array<Array<{ x: number; y: number }>>>;
  /** The series drawn, in y's order: their names and colors. */
  series: Array<{ field: string; label: string; color: number }>;
  labelY: number;
  /** Below the plot: series names (2 or more series), or slices with value and share. */
  legend: LegendItem[];
  legendFont: string;
  /** Data still loading: draw a placeholder of this shape (series: how many, for the legend). */
  loading?: { series: number };
  /** A kind from chart-kinds/: its own geometry, which only that kind's paint reads. */
  custom?: unknown;
  /** Hover: the kind draws its own highlight, so the tooltip shouldn't outline the slot's bars. */
  noHoverOutline?: boolean;
  /** The change-shape button (engine option changeChartShape): the shapes offered, in order, and where the button is. */
  shapes?: { choices: Array<Kind | "blocks">; button: Rect; /** kind=bar draws across here, so its icon lies on its side. */ barAcross: boolean };
  /** Blocks (chart-blocks.ts): each bar split into the rows it adds up, and the lines under the chart. */
  blocks?: import("./chart-blocks").BlocksGeometry;
  /** Pie and donut. */
  pie?: {
    cx: number;
    cy: number;
    r: number;
    /** 0 for a pie; the hole's radius for a donut. */
    inner: number;
    slices: PieSlice[];
    /** Its legend rows can be pressed to leave slices out (pie-hide.ts). */
    canHide?: boolean;
    /** How many are left out, in words, under the legend. */
    note?: { text: string; font: string; x: number; y: number };
    total: number;
    /** Donut: the total in the middle, as drawn, and its font. */
    center?: { text: string; font: string; caption: string; captionFont: string; lh: number };
    /** A pie or donut drawn larger (scale=): words on the slices with room for them, each a name and share or a share alone. */
    inside?: Array<{ lines: string[]; x: number; y: number; color: number }>;
  };
};

// ---------------------------------------------------------------- scale

/**
 * A step of 1, 2 or 5 times a power of ten, nearest to raw. Rounding to the
 * nearest (not up) keeps the top of the scale close to the biggest value, at
 * the cost of up to half as many ticks again as asked for.
 */
export function niceStep(raw: number): number {
  if (!(raw > 0) || !isFinite(raw)) return 1;
  const p = 10 ** Math.floor(Math.log10(raw));
  const f = raw / p;
  return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p;
}

/**
 * On bar scales, the share of a step that must be left above the tallest bar
 * (and below the deepest): about the height of the value label over it.
 */
export const BAR_HEADROOM = 0.4;

/** Clean float noise (0.1 + 0.2) from a tick without toFixed, which fails past 100 digits. */
export function cleanTick(v: number, step: number): number {
  if (Math.abs(v) < step * 1e-9) return 0;
  return Number(v.toPrecision(15));
}

/** The value range and ticks: bars include 0, with room for the values over them unless there are none (labelled); a constant line gets room around it. */
export function chartScale(values: readonly number[], kind: Kind, target: number, labelled = true): { min: number; max: number; step: number; ticks: number[] } {
  let lo = Math.min(...values), hi = Math.max(...values);
  if (kind === "bar") { lo = Math.min(0, lo); hi = Math.max(0, hi); }
  if (lo === hi) {
    // Constant values: never divide by zero; keep 0 as a bound when it is one.
    if (lo === 0) hi = 1;
    else if (kind === "bar") lo < 0 ? (hi = 0) : (lo = 0);
    else {
      // At least the smallest number, so even 5e-324 gets room; never past the largest.
      const pad = Math.max(Math.abs(lo) * 0.1, Number.MIN_VALUE);
      lo = Math.max(lo - pad, -Number.MAX_VALUE);
      hi = Math.min(hi + pad, Number.MAX_VALUE);
    }
  }
  // Halves, so a range like -1e308..1e308 doesn't overflow to Infinity.
  const step = niceStep((hi / 2 - lo / 2) / Math.max(1, target) * 2);
  let first = Math.floor(lo / step + 1e-9), last = Math.ceil(hi / step - 1e-9);
  // Bars: room for the value written over the tallest (and under the deepest)
  // bar. Without it a bar that reaches the top tick gets its label inside while
  // the others' sit above; one more step when the end is that close.
  if (kind === "bar" && labelled) {
    if (hi > 0 && last * step - hi < step * BAR_HEADROOM) last++;
    if (lo < 0 && lo - first * step < step * BAR_HEADROOM) first--;
  }
  const ticks: number[] = [];
  // Count steps with k, not first + k: past 2^53, adding 1 to first changes nothing.
  const count = last - first;
  for (let k = 0; k <= count && k <= 50; k++) {
    const v = cleanTick((first + k) * step, step);
    if (isFinite(v) && v !== ticks[ticks.length - 1]) ticks.push(v);
  }
  // Ticks that don't cover the values or can't be told apart (numbers past
  // what a double can step through, like 1e15 + 0.1): use the values' own bounds.
  if (ticks.length < 2 || ticks[0]! > lo || ticks[ticks.length - 1]! < hi) return { min: lo, max: hi, step: hi / 2 - lo / 2, ticks: [lo, hi] };
  return { min: ticks[0]!, max: ticks[ticks.length - 1]!, step, ticks };
}

/** The fewest decimals that show x exactly (2.5 → 1), or 21 when none up to 20 do. */
function decimalsOf(x: number): number {
  for (let d = 0; d <= 20; d++) {
    const s = x * 10 ** d;
    if (Math.abs(s - Math.round(s)) <= 1e-6 * Math.max(1, Math.abs(s))) return d;
  }
  return 21;
}

/**
 * Labels for a whole axis, in one format, chosen so every tick reads exactly
 * and no two read the same: compact ($12K) when the step allows it, then
 * plain numbers, then scientific notation for very large or small values.
 */
export function tickLabels(ticks: readonly number[], step: number, format: Format): string[] {
  const money = isMoney(format);
  const biggest = Math.max(...ticks.map(Math.abs));
  const tries: Intl.NumberFormatOptions[] = [];
  if (biggest >= 10_000 && biggest < 1e15) {
    const unit = 10 ** (3 * Math.floor(Math.log10(biggest) / 3));
    const f = decimalsOf(step / unit);
    if (f <= 2) tries.push({ notation: "compact", minimumFractionDigits: 0, maximumFractionDigits: f });
  }
  const d = decimalsOf(step);
  if (biggest < 1e15 && d <= 6) {
    const digits = money && d > 0 ? Math.max(2, d) : d;
    tries.push({ minimumFractionDigits: digits, maximumFractionDigits: digits });
  }
  for (let f = 0; f <= 15; f++) tries.push({ notation: "scientific", minimumFractionDigits: 0, maximumFractionDigits: f });
  for (const opts of tries) {
    try {
      const nf = formatter(format, opts);
      // Zero reads as 0 in every format, not 0E0.
      const out = ticks.map((v) => (v === 0 && opts.notation === "scientific" ? plainText(0, format) : nf.format(Object.is(v, -0) ? 0 : v)));
      if (new Set(out).size === out.length) return out;
    } catch {
      // An option this runtime doesn't support: try the next.
    }
  }
  // JavaScript's own shortest form always tells two different numbers apart.
  return ticks.map((v) => plainText(v, format));
}

/**
 * A number formatter for a chart's format=: money in dollars (or the currency
 * its code names), percent with a
 * % after the number. A percent value is already a percentage (42 reads
 * 42%, not 4200%), as people write rates in data.
 */
export function formatter(format: Format, opts: Intl.NumberFormatOptions): { format(v: number): string } {
  const nf = new Intl.NumberFormat(LOCALE, { ...opts, ...currencyOptions(format) });
  return format === "percent" ? { format: (v: number) => nf.format(v) + "%" } : nf;
}

/** A number in its format without Intl, for when an option isn't supported: $12, 12% or 12. */
export function plainText(v: number, format: Format): string {
  return isMoney(format) ? (currencyOf(format) === "USD" ? "$" : `${currencyOf(format)} `) + String(v) : format === "percent" ? String(v) + "%" : String(v);
}

// ---------------------------------------------------------------- layout

/** Cut text to fit a width, ending with an ellipsis. */
export function fit(text: string, width: number, font: string, m: TextMeasurer): string {
  if (m.width(text, font) <= width) return text;
  let lo = 0, hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (m.width(text.slice(0, mid) + "…", font) <= width) lo = mid;
    else hi = mid - 1;
  }
  return lo ? text.slice(0, lo) + "…" : "";
}

/**
 * Amounts under this are written out in full ($172,500), and from here up
 * they're shortened ($1.2M): a figure under a million is one people read
 * whole, and shortening it hides digits they asked for. Axis ticks are the
 * exception (tickLabels): they mark the scale, not anyone's amount.
 */
export const FULL_BELOW = 1_000_000;

/** One value as it reads by a bar, in a legend or a donut's middle: $172,500, 37.5, $1.2M. */
export function valueText(v: number, format: Format): string {
  const money = isMoney(format);
  const a = Math.abs(v);
  const whole = Number.isInteger(v);
  const opts: Intl.NumberFormatOptions =
    a >= 1e15 ? { notation: "scientific", minimumFractionDigits: 0, maximumFractionDigits: 2 }
    : a >= FULL_BELOW ? { notation: "compact", minimumFractionDigits: 0, maximumFractionDigits: 1 }
    : { minimumFractionDigits: money && !whole ? 2 : 0, maximumFractionDigits: whole ? 0 : 2 };
  try {
    return formatter(format, opts).format(v);
  } catch {
    return plainText(v, format);
  }
}

/** A value in its shortest form, for where the full one has no room: $172.5K, or $173K with digits=0. */
export function shortText(v: number, format: Format, digits = 1): string {
  if (Math.abs(v) >= 1e15) return valueText(v, format);
  const opts: Intl.NumberFormatOptions = { notation: "compact", minimumFractionDigits: 0, maximumFractionDigits: digits };
  try {
    return formatter(format, opts).format(v);
  } catch {
    return valueText(v, format);
  }
}

/**
 * A value for a space of limited room: in full when that fits, then
 * shortened ($172.5K), then shortened to a whole number ($173K); null when
 * none fits, for the caller to cut the text or leave it out.
 */
export function valueTextIn(v: number, format: Format, fits: (text: string) => boolean): string | null {
  return [valueText(v, format), shortText(v, format), shortText(v, format, 0)].find(fits) ?? null;
}

/**
 * How labels that sit side by side (over bars, inside them) are written, so
 * neighbours read alike: all in full when every one fits, else all short,
 * $22K beside $480K and never $22,000 beside it. Short, each keeps its
 * decimal where its own room (fitsOne) holds it: $9.8K, and $18K for $18.4K.
 */
export function valueStyle(
  values: readonly number[], format: Format, fits: (text: string, index: number) => boolean,
): (v: number, fitsOne: (text: string) => boolean) => string {
  const full = values.every((v, i) => fits(valueText(v, format), i));
  return (v, fitsOne) => (full ? valueText(v, format) : fitsOne(shortText(v, format)) ? shortText(v, format) : shortText(v, format, 0));
}

/**
 * The values of a pie or donut legend in one style, chosen from the whole set:
 * the same decimals for every entry (none when all are whole, else up to 2),
 * never a mix of 1.2K and 950. Plain numbers, unless some are too large to
 * write out, where each falls back to valueText.
 */
export function legendValueTexts(values: readonly number[], format: Format): string[] {
  const biggest = Math.max(0, ...values.map(Math.abs));
  if (biggest >= 1e15) return values.map((v) => valueText(v, format));
  const decimals = values.reduce((d, v) => (Number.isInteger(v) ? d : Math.max(d, Math.min(2, decimalsOf(v)))), 0);
  const digits = isMoney(format) && decimals > 0 ? 2 : decimals;
  try {
    const nf = formatter(format, { minimumFractionDigits: digits, maximumFractionDigits: digits });
    return values.map((v) => nf.format(v));
  } catch {
    return values.map((v) => plainText(v, format));
  }
}

/** A value exactly, for a tooltip: 172,000, $172,000 or $172,000.50, never shortened to $172K. */
export function preciseText(v: number, format: Format): string {
  // Whole amounts read $51,200, not $51,200.00; cents only when there are some.
  const opts: Intl.NumberFormatOptions = { maximumFractionDigits: 6, ...(isMoney(format) ? { minimumFractionDigits: Number.isInteger(v) ? 0 : 2 } : {}) };
  try {
    return formatter(format, opts).format(v);
  } catch {
    return plainText(v, format);
  }
}

/** A share of a total as a whole percentage, with "<1%" for a sliver rather than "0%". */
export function shareText(share: number): string {
  const pct = share * 100;
  return pct > 0 && pct < 1 ? "<1%" : `${Math.round(pct)}%`;
}

/** The dot at the end of a line: solid, with a rim in the page's color so it stands clear of the line. */
export function paintEndDot(ctx: PaintCtx, x: number, y: number, color: string): void {
  const { g, theme } = ctx;
  g.beginPath();
  g.arc(x, y, 6, 0, Math.PI * 2);
  g.fillStyle = theme.colors.raised;
  g.fill();
  g.beginPath();
  g.arc(x, y, 4, 0, Math.PI * 2);
  g.fillStyle = color;
  g.fill();
}

/** Room inside the plot so dots at the top and bottom stay within it. */
export const INSET = 5;

/** How large this theme draws charts: CHART_SIZES, with the theme's own or scale= and bars= over them (src/scale.ts). */
export function chartSizes(theme: Theme): ChartSizes {
  const own = sizesOf(theme).chart;
  return own ? { ...CHART_SIZES, ...own } : CHART_SIZES;
}

/** Plot height for a width: wide enough to read, not taller than a phone screen wants, and never shorter than the theme's plotMin. */
export const plotHeight = (w: number, theme: Theme) => Math.round(Math.max(sizesOf(theme).plotMin, Math.min(chartSizes(theme).plotMax, w * chartSizes(theme).plotShare)));

/** How wide an upright bar is in a slot this wide. */
export const uprightBar = (slotW: number, theme: Theme) => { const c = chartSizes(theme); return Math.min(slotW * c.barShare, c.barMax); };

/** Legend swatches: size, and the space between a swatch and its name. */
export const SWATCH = 10;
export const SWATCH_GAP = 6;

export type Ctx = Pick<LayoutContext, "theme" | "measure" | "warn"> & {
  /** Room to keep clear at the top right for the change-shape button (chart-shape.ts): w from the right edge, h from the top. */
  corner?: { w: number; h: number };
};

/** The title and the parts every kind of chart shares. */
export function header(box: { w: number }, kind: Kind, title: string, ctx: Ctx) {
  const t = ctx.theme, m = ctx.measure;
  const titleFont = themeFont(t, 600, t.text.body), labelFont = themeFont(t, 400, t.text.caption);
  const titleLH = Math.round(t.text.body * 1.4);
  // The change-shape button sits at the top right: the title wraps short of it, and the plot starts below it.
  const corner = ctx.corner;
  const titleLines = title ? wrapText(title, corner ? Math.max(0, box.w - corner.w - t.space.sm) : box.w, titleFont, m) : [];
  // Beside a title the button takes no more height than the title's line and its gap; alone it keeps that gap below it.
  const titled = titleLines.length ? titleLines.length * titleLH + t.space.sm : 0;
  const top = corner ? Math.max(titled, titled ? corner.h : corner.h + t.space.sm) : titled;
  const base: ChartGeometry = {
    kind, title: titleLines, titleFont, titleLH, labelFont,
    plot: { x: 0, y: top, w: box.w, h: 0 }, ticks: [], zeroY: null, min: 0, max: 0, slots: [], segments: [], seriesSegments: [],
    series: [], labelY: 0, legend: [], legendFont: themeFont(t, 400, t.text.caption + 1),
  };
  const say = (message: string): ChartGeometry => ({
    ...base, message, messageLines: fitLines(message, Math.max(0, box.w - 2 * t.space.sm), labelFont, m, 3), plot: { x: 0, y: top, w: box.w, h: 72 },
  });
  return { base, say, top };
}

/**
 * Series names side by side below the plot, starting a new line when the
 * next one doesn't fit; a name wider than the whole box is cut to fit.
 */
export function flowLegend(entries: Array<{ label: string; color: number }>, width: number, top: number, ctx: Ctx): { items: LegendItem[]; bottom: number } {
  const t = ctx.theme, m = ctx.measure;
  const font = themeFont(t, 400, t.text.caption + 1);
  const lh = Math.round(t.text.caption * 1.4);
  const lead = SWATCH + SWATCH_GAP;
  const items: LegendItem[] = [];
  let x = 0, y = top;
  for (const e of entries) {
    const shownLabel = fit(e.label, Math.max(0, width - lead), font, m);
    const w = lead + m.width(shownLabel, font);
    if (x > 0 && x + w > width) { x = 0; y += lh; }
    items.push({ color: e.color, swatch: { x, y: y + (lh - SWATCH) / 2, w: SWATCH, h: SWATCH }, label: e.label, shownLabel, labelX: x + lead, y: y + lh / 2 });
    x += w + t.space.md;
  }
  return { items, bottom: y + lh };
}


export type PaintCtx = Parameters<NonNullable<ComponentDef["paint"]>>[1];

/**
 * Fill the existing bar path in its series color, shaded along the way it
 * grows (shaded), with a soft tint and outline under the pointer.
 */
export function paintPremiumBar(
  ctx: PaintCtx, rect: Rect, color: string,
  direction: "up" | "down" | "left" | "right", hover = 0,
): void {
  const { g, theme } = ctx;
  const { x, y } = rect, right = x + rect.w, bottom = y + rect.h;
  // Brightest at the end that carries the value, never fading toward the page.
  g.fillStyle = direction === "up" ? shaded(g, theme, color, 0, y, 0, bottom)
    : direction === "down" ? shaded(g, theme, color, 0, bottom, 0, y)
    : direction === "right" ? shaded(g, theme, color, right, 0, x, 0)
    : shaded(g, theme, color, x, 0, right, 0);
  g.fill();
  // Subtle edge definition and hover emphasis, without changing hit geometry.
  if (hover > 0) {
    fillTint(g, theme.colors.raised, 0.13 * hover);
    g.save();
    g.strokeStyle = color;
    g.lineWidth = 1.5;
    g.globalAlpha *= 0.26 * hover;
    g.stroke();
    g.restore();
  }
}

/** A deeper shade that keeps its color: darker, and a little more saturated so it never turns grey. */
function deeper(color: string): string | null {
  const c = parseColor(color);
  if (!c || c[3] < 1) return null;
  const grey = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
  return "#" + [c[0], c[1], c[2]].map((v) => Math.round(Math.max(0, Math.min(255, (grey + (v - grey) * 1.2) * 0.84))).toString(16).padStart(2, "0")).join("");
}

/**
 * A fill that eases from a color to a deeper shade of it, between two points,
 * in themes that shade their charts; else the color itself. It starts a touch
 * brighter only on dark pages: on light ones that would leave the 3:1 a series color is chosen for.
 */
export function shaded(g: CanvasRenderingContext2D, theme: Theme, color: string, x0: number, y0: number, x1: number, y1: number): CanvasGradient | string {
  if (theme.shapes?.charts !== "shaded" || ![x0, y0, x1, y1].every(Number.isFinite)) return color;
  const start = isDarkTheme(theme) ? mixColors(color, "#ffffff", 0.1) : color, end = deeper(color);
  if (!start || !end) return color;
  const fill = g.createLinearGradient(x0, y0, x1, y1);
  fill.addColorStop(0, start);
  fill.addColorStop(1, end);
  return fill;
}

/** Stroke the current path as a chart's line: on a dark page, in themes that shade their charts, it gives off a little light. */
export function strokeLine(g: CanvasRenderingContext2D, theme: Theme, color: string): void {
  g.save();
  if (theme.shapes?.charts === "shaded" && isDarkTheme(theme)) {
    g.shadowColor = color;
    g.shadowBlur = 22;
  }
  g.stroke();
  g.restore();
}

export { barPath } from "../corners";

export function paintLegend(ctx: PaintCtx, d: ChartGeometry, ox: number, oy: number, colorOf: (k: number) => string): void {
  const { g, theme } = ctx;
  const c = theme.colors;
  g.font = d.legendFont;
  g.textBaseline = "middle";
  for (const it of d.legend) {
    ctx.roundRect(ox + it.swatch.x, oy + it.swatch.y, it.swatch.w, it.swatch.h, it.swatch.w / 2);
    if (it.out) {
      // Left out by the person: an empty square and a line through the name, both still easy to read.
      g.strokeStyle = c.muted;
      g.lineWidth = 1.5;
      g.stroke();
      g.fillStyle = c.muted;
      g.fillRect(ox + it.labelX, oy + it.y - 0.5, g.measureText(it.shownLabel).width, 1);
    } else {
      g.fillStyle = colorOf(it.color);
      g.fill();
    }
    g.textAlign = "left";
    g.fillStyle = d.pie && !it.out ? c.ink : c.muted;
    if (it.shownLabel) g.fillText(it.shownLabel, ox + it.labelX, oy + it.y);
    if (it.detail && it.detailX !== undefined) {
      g.textAlign = "right";
      g.fillStyle = c.muted;
      g.fillText(it.detail, ox + it.detailX, oy + it.y);
    }
  }
}

/** The title above any chart, left-aligned, one line per wrapped line. */
export function paintTitle(ctx: PaintCtx, d: ChartGeometry, ox: number, oy: number): void {
  const { g, theme } = ctx;
  g.textBaseline = "middle";
  g.textAlign = "left";
  g.font = d.titleFont;
  g.fillStyle = theme.colors.ink;
  d.title.forEach((l, i) => g.fillText(l, ox, oy + i * d.titleLH + d.titleLH / 2));
}

/** A chart that can't be drawn: its message centred in an outlined plot. */
export function paintMessage(ctx: PaintCtx, d: ChartGeometry, ox: number, oy: number): void {
  const { g, theme } = ctx;
  const c = theme.colors;
  ctx.roundRect(ox + 0.5, oy + d.plot.y + 0.5, d.plot.w - 1, d.plot.h - 1, theme.radius.md);
  g.strokeStyle = c.line;
  g.lineWidth = 1;
  g.stroke();
  g.font = d.labelFont;
  g.fillStyle = c.muted;
  g.textAlign = "center";
  g.textBaseline = "middle";
  const lines = d.messageLines ?? [d.message ?? ""];
  const lh = Math.round(theme.text.caption * 1.4);
  lines.forEach((l, i) => g.fillText(l, ox + d.plot.w / 2, oy + d.plot.y + d.plot.h / 2 + (i - (lines.length - 1) / 2) * lh));
}

/** Grid lines with their value labels on the left, and the zero line when 0 is on the scale. */
export function paintAxisGrid(ctx: PaintCtx, d: ChartGeometry, ox: number, oy: number): void {
  const { g, theme } = ctx;
  const c = theme.colors;
  const px = ox + d.plot.x, pw = d.plot.w;
  g.lineWidth = 1;
  g.font = d.labelFont;
  g.textAlign = "right";
  g.textBaseline = "middle";
  // Half the lines say as much with five or more, as long as both ends and 0 keep theirs.
  const zero = d.ticks.findIndex((tk) => tk.value === 0);
  const every = d.ticks.length > 4 && d.ticks.length % 2 === 1 && !(zero > 0 && zero % 2) ? 2 : 1;
  for (const [i, tk] of d.ticks.entries()) {
    if (i % every) continue;
    const ty = Math.round(oy + tk.y) + 0.5;
    g.beginPath();
    g.moveTo(px, ty);
    g.lineTo(px + pw, ty);
    g.strokeStyle = c.line;
    // Lighter than other lines: the grid is a guide, not part of the data.
    if (tk.value !== 0) {
      g.save();
      g.lineCap = "round";
      g.lineWidth = 1.5;
      g.setLineDash([0.01, 7]);
      g.stroke();
      g.restore();
    }
    g.fillStyle = c.muted;
    g.fillText(tk.label, px - theme.space.sm, oy + tk.y);
  }
  // The right axis shares the grid lines: only its numbers are added.
  g.textAlign = "left";
  g.fillStyle = c.muted;
  for (const [i, tk] of (d.layers?.right?.ticks ?? []).entries()) if (i % every === 0) g.fillText(tk.label, px + pw + theme.space.sm, oy + tk.y);
  if (d.zeroY !== null) {
    const zy = Math.round(oy + d.zeroY) + 0.5;
    g.beginPath();
    g.moveTo(px, zy);
    g.lineTo(px + pw, zy);
    // The zero line anchors the bars: firmer than the grid, quieter than the data.
    g.strokeStyle = c.muted;
    g.save();
    g.globalAlpha *= 0.45;
    g.stroke();
    g.restore();
  }
}

/** Each slot's label under the plot, centred where layout put it. */
export function paintSlotLabels(ctx: PaintCtx, d: ChartGeometry, ox: number, oy: number): void {
  const { g, theme } = ctx;
  g.font = d.labelFont;
  g.fillStyle = theme.colors.muted;
  g.textAlign = "center";
  g.textBaseline = "top";
  const lh = Math.round(theme.text.caption * 1.4);
  for (const s of d.slots) {
    if (!s.shownLabel) continue;
    g.fillText(s.shownLabel, ox + s.labelX, oy + d.labelY);
    if (s.shownLabel2) g.fillText(s.shownLabel2, ox + s.labelX, oy + d.labelY + lh);
  }
  g.textBaseline = "middle";
}

/**
 * A field name as a person would write it when no labels= gave one: words split
 * at _, - and camelCase, the first capitalized and the rest lowercase, except
 * all-caps words (ARR, ID). revenue is Revenue, unit_price is Unit price,
 * unitPrice is Unit price. Names given through labels= are never passed through this.
 */
export function fieldTitle(field: string): string {
  const words = field.replace(/([a-z0-9])([A-Z])/g, "$1 $2").split(/[\s_-]+/).filter(Boolean);
  if (!words.length) return field;
  return words.map((w, i) => {
    const word = w.length > 1 && w === w.toUpperCase() && /[A-Z]/.test(w) ? w : w.toLowerCase();
    return i === 0 ? word.charAt(0).toUpperCase() + word.slice(1) : word;
  }).join(" ");
}

/**
 * Split a label that's too wide for one line into two at a space, the second
 * line cut with an ellipsis if it's still too long. A label with no space to
 * break at (or whose first word is already too wide) is cut on one line.
 */
export function wrapLabel(label: string, room: number, font: string, m: TextMeasurer): [string, string?] {
  if (m.width(label, font) <= room) return [label];
  const words = label.split(/\s+/).filter(Boolean);
  let first = "";
  let used = 0;
  for (let i = 0; i < words.length; i++) {
    const next = first ? `${first} ${words[i]}` : words[i]!;
    if (m.width(next, font) > room) break;
    first = next;
    used = i + 1;
  }
  if (!first || used >= words.length) return [fit(label, room, font, m)];
  return [first, fit(words.slice(used).join(" "), room, font, m)];
}

/**
 * Category slots evenly across a plot, each with its label as drawn.
 * Prefer showing every category, wrapped onto a second line and then shortened
 * to its slot if necessary. Only thin labels when slots are too small to show
 * a useful name; a single long label should not hide its neighbours (North
 * America should not hide EMEA in a five-bar chart). A label near an edge
 * moves in so it stays inside the box.
 */
export function slotLabels(labels: readonly string[], plot: Rect, boxW: number, font: string, ctx: Ctx): Array<{ cx: number; shownLabel: string | null; shownLabel2?: string; labelX: number }> {
  const t = ctx.theme, m = ctx.measure;
  const slotW = plot.w / Math.max(1, labels.length);
  const widest = Math.min(Math.max(0, ...labels.map((l) => m.width(l, font))), 120);
  const every = slotW >= Math.max(52, t.text.caption * 4) ? 1 : Math.max(1, Math.ceil((widest + t.space.sm) / slotW));
  const room = Math.max(0, slotW * every - t.space.sm);
  return labels.map((label, i) => {
    const cx = plot.x + slotW * (i + 0.5);
    if (i % every !== 0) return { cx, shownLabel: null, labelX: cx };
    const [shownLabel, shownLabel2] = wrapLabel(label, room, font, m);
    const half = Math.max(m.width(shownLabel, font), shownLabel2 ? m.width(shownLabel2, font) : 0) / 2;
    return { cx, shownLabel, ...(shownLabel2 ? { shownLabel2 } : {}), labelX: Math.min(Math.max(cx, half), boxW - half) };
  });
}

/** How many lines of slot labels the chart needs under its plot: 2 when any wrapped. */
export const labelRows = (placed: ReadonlyArray<{ shownLabel2?: string }>): number => (placed.some((p) => p.shownLabel2) ? 2 : 1);

// ---------------------------------------------------------------- data

export interface ChartData {
  slots: Array<{ label: string; value: number | null }>;
  /** Why nothing can be drawn, when that's the case. */
  problem?: "not-list" | "empty" | "no-values" | "too-many";
  /** Items whose y wasn't a finite number. */
  gaps: number;
}

export interface SeriesData {
  slots: Array<{ label: string; values: Array<number | null> }>;
  problem?: ChartData["problem"];
  /** For each field, the items whose value wasn't a finite number. */
  gaps: number[];
}

/**
 * Whether a field's whole numbers are names rather than amounts: years and IDs
 * (year, fiscal_year, customerid, order_id, orderId). Databases hand these over
 * as numbers, and 2,012 or 18,529 would read as counts, so they show as written.
 * Words that end in "id" or "year" but hold amounts (paid, bid, per_year) are left out.
 */
export function holdsNameNumbers(field: string | undefined): boolean {
  if (!field) return false;
  if (/(?:^|[^A-Za-z])id$|[a-z0-9](?:Id|ID)$/.test(field) || field === "ID") return true;
  const joined = field.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (/year$/.test(joined)) return !/peryear$/.test(joined);
  if (joined === "yr" || joined === "fy") return true;
  return /[a-z]id$/.test(joined) && !/paid$/.test(joined) && !["bid", "mid", "grid", "void", "valid", "solid", "liquid", "fluid", "rapid", "humid", "hybrid", "squid", "android"].includes(joined);
}

/** A whole number from a field that holds names (holdsNameNumbers) as written, with no thousands commas. */
export const nameNumberText = (v: number, field: string | undefined): string | null =>
  Number.isInteger(v) && Math.abs(v) < 1e15 && holdsNameNumbers(field) ? String(v) : null;

/** A category's label. field: where the value came from, so years and IDs keep their digits as written. */
export function labelOf(v: Value | undefined, field?: string): string {
  if (typeof v === "string") return v;
  if (typeof v === "number" && isFinite(v)) return nameNumberText(v, field) ?? new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 2 }).format(v);
  if (typeof v === "boolean") return String(v);
  return "—";
}

/** An item's number in a field: a number, or text num() reads ("$1,200", "45%"); null for blanks and anything else. */
export const numberAt = (item: Value, field: string): number | null => {
  const raw = isRecord(item) ? fieldOf(item, field) : undefined;
  const n = typeof raw === "string" ? readNumber(raw) : raw;
  return typeof n === "number" && isFinite(n) ? n : null;
};

/** Read a list of records into slots with one value per field, without changing it. */
export function chartSeries(items: Value | undefined, x: string, ys: readonly string[]): SeriesData {
  const none = ys.map(() => 0);
  if (!isList(items)) return { slots: [], problem: "not-list", gaps: none };
  if (!items.length) return { slots: [], problem: "empty", gaps: none };
  if (items.length > MAX_CHART_ITEMS) return { slots: [], problem: "too-many", gaps: none };
  const gaps = ys.map(() => 0);
  const slots = items.map((item) => {
    const values = ys.map((y, k) => {
      const v = numberAt(item, y);
      if (v === null) gaps[k]!++;
      return v;
    });
    return { label: isRecord(item) ? labelOf(fieldOf(item, x), x) : "—", values };
  });
  const empty = slots.every((s) => s.values.every((v) => v === null));
  return { slots, gaps, problem: empty ? "no-values" : undefined };
}

/** Read a list of records into slots for one field, without changing it. */
export function chartData(items: Value | undefined, x: string, y: string): ChartData {
  const d = chartSeries(items, x, [y]);
  const slots = d.slots.map((s) => ({ label: s.label, value: s.values[0] ?? null }));
  return { slots, gaps: d.gaps[0] ?? 0, ...(d.problem ? { problem: d.problem } : {}) };
}


export interface LineControl {
  cx1: number; cy1: number; cx2: number; cy2: number; x: number; y: number;
}

/**
 * Shape-preserving cubic curve controls. Adjacent secant slopes use a
 * weighted harmonic mean; local peaks and valleys get a zero tangent.
 * The curve passes through every real data point without inventing a
 * higher peak or lower trough between samples.
 */
export function smoothLineControls(points: readonly { x: number; y: number }[]): LineControl[] {
  if (points.length < 2) return [];
  const gaps: number[] = [];
  const secants: number[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const dx = points[i + 1]!.x - points[i]!.x;
    gaps.push(dx);
    secants.push(dx > 0 ? (points[i + 1]!.y - points[i]!.y) / dx : 0);
  }
  const tangent = points.map((_p, i) => {
    if (i === 0) return secants[0]!;
    if (i === points.length - 1) return secants[secants.length - 1]!;
    const before = secants[i - 1]!, after = secants[i]!;
    if (before * after <= 0 || gaps[i - 1]! <= 0 || gaps[i]! <= 0) return 0;
    const w1 = 2 * gaps[i]! + gaps[i - 1]!;
    const w2 = gaps[i]! + 2 * gaps[i - 1]!;
    return (w1 + w2) / (w1 / before + w2 / after);
  });
  return points.slice(1).map((point, i) => {
    const from = points[i]!, dx = gaps[i]!;
    if (!(dx > 0)) {
      return { cx1: from.x, cy1: from.y, cx2: point.x, cy2: point.y, x: point.x, y: point.y };
    }
    return {
      cx1: from.x + dx / 3, cy1: from.y + tangent[i]! * dx / 3,
      cx2: point.x - dx / 3, cy2: point.y - tangent[i + 1]! * dx / 3,
      x: point.x, y: point.y,
    };
  });
}

/** Below this many pixels between points, a line is drawn straight from point to point. */
export const DENSE_POINT_GAP = 14;

/**
 * The wash under a line or area, from its color at the far edge to the surface at
 * the baseline, 0 when it's on the scale. When values go below 0 the wash is
 * mirrored, strongest at the bottom, so the space between 0 and a negative value
 * reads as an amount below 0, never as mass rising from the bottom of the plot.
 */
export function baselineGradient(
  g: CanvasRenderingContext2D, d: Pick<ChartGeometry, "plot" | "zeroY" | "min">, oy: number, top: string, base: string,
): CanvasGradient {
  const y0 = oy + d.plot.y, y1 = oy + d.plot.y + d.plot.h;
  const zero = d.zeroY === null ? y1 : oy + d.zeroY;
  if (d.zeroY === null || d.min >= 0) {
    const gradient = g.createLinearGradient(0, y0, 0, zero);
    gradient.addColorStop(0, top);
    gradient.addColorStop(1, base);
    return gradient;
  }
  const gradient = g.createLinearGradient(0, y0, 0, y1);
  const at = Math.min(1, Math.max(0, (zero - y0) / (y1 - y0)));
  gradient.addColorStop(0, top);
  gradient.addColorStop(at, base);
  gradient.addColorStop(1, top);
  return gradient;
}

/**
 * A series' line through its points: a soft curve that never goes past them
 * (smoothLineControls), or straight segments with curve=straight.
 */
export function traceLine(
  g: CanvasRenderingContext2D,
  run: readonly { x: number; y: number }[],
  ox: number, oy: number,
  smooth = false,
): void {
  if (smooth) { traceSmoothLine(g, run, ox, oy); return; }
  if (!run.length) return;
  g.moveTo(ox + run[0]!.x, oy + run[0]!.y);
  for (const pt of run.slice(1)) g.lineTo(ox + pt.x, oy + pt.y);
}

export function traceSmoothLine(
  g: CanvasRenderingContext2D,
  run: readonly { x: number; y: number }[],
  ox: number, oy: number,
): void {
  if (!run.length) return;
  g.moveTo(ox + run[0]!.x, oy + run[0]!.y);
  // Points closer than this are joined straight: curves between dense points
  // read as wiggles the data doesn't have.
  if (run.length > 2 && (run[run.length - 1]!.x - run[0]!.x) / (run.length - 1) < DENSE_POINT_GAP) {
    for (const pt of run.slice(1)) g.lineTo(ox + pt.x, oy + pt.y);
    return;
  }
  for (const s of smoothLineControls(run)) {
    g.bezierCurveTo(ox + s.cx1, oy + s.cy1, ox + s.cx2, oy + s.cy2, ox + s.x, oy + s.y);
  }
}



/** A bar's color when another item is highlighted: tinted toward the surface, still the same hue. */
export function mutedBar(theme: Theme, color: string): string {
  return mixColors(color, theme.colors.raised, isDarkTheme(theme) ? 0.62 : 0.68) ?? color;
}

/** Text that reads on a bar of this color: the theme's light or dark text, whichever contrasts. */
export function onFill(theme: Theme, fill: string): string {
  const { ink, raised } = theme.colors;
  const [light, dark] = isDark(ink) ? [raised, ink] : [ink, raised];
  return isDark(fill) ? light : dark;
}
