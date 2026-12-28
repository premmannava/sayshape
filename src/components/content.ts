import type { ComponentDef, LayoutContext, PaintContext, PropReader } from "../component";
import type { TextMeasurer } from "../text";
import { liftUntil } from "../contrast";
import { isForcedColors, SCRIM_CONTRAST } from "../scrim";
import { accentFillOf, isDark, mixColors, parseColor, seriesColors, sizesOf, type Theme } from "../theme";
import type { Box, Rect, SayShapeNode, Value } from "../types";
import { isList, isRecord } from "../data";
import { checkSyntax, evaluate, formatValue, identifiers, splitTemplate } from "../expr";
import { balanceText, ellipsize, fitLines, wrapCode, wrapText } from "../text";
import { fitText } from "./input";
import { easeOut, paintGhost } from "../ghost";
import { traceLine } from "./chart";
import { shaded } from "./chart-kit";
import { isSoft } from "./soft";
import { detailProp, fillTint, iconBefore, iconProblems, iconProp, paintPill, partBox, PILL_TONES, PILL_VARIANTS, pillWidth, TEXT_STYLES, textMetrics, textWidth, themeFont, toneColor, toneProp, TONES, TEXT_WEIGHTS } from "./util";
import { drawIcon, ICON_NAMES, isIconName, type IconName } from "../icons";
import { looksRich, parseRich, plainOf, wrapRich, type RichLine, type RichStyle, type Run } from "../rich";
import type { PartSemantics } from "../a11y/semantics";
import { plainTheme, SCALE_PROP, textTheme } from "../scale";

const ALIGN = ["left", "center", "right"] as const;

/** stat weight= options for the figure. */
const STAT_WEIGHTS = ["light", "regular", "semibold"] as const;

/** Larger words (scale=) step back until the longest one fits, so a big heading never breaks a word on a phone. */
function fitted(m: ReturnType<typeof textMetrics>, box: Box, ctx: LayoutContext, p: PropReader): ReturnType<typeof textMetrics> {
  const usual = plainTheme(ctx.theme);
  if (usual === ctx.theme || box.w <= 0) return m;
  const shown = p.bool("rich") ? parseRich(p.template(), (t) => p.fill(t)).map((r) => r.text).join("") : p.text();
  const longest = Math.max(0, ...shown.split(/\s+/).map((w) => ctx.measure.width(w, `${m.weight} ${m.size}px ${m.family}`)));
  const room = box.w / (textIcon(p.str("icon"), m.size) ? 1.4 : 1);
  if (longest <= room) return m;
  // Never smaller than it would be without scale=.
  const size = Math.max(textMetrics(usual, p.oneOf("style", TEXT_STYLES, "body")).size, Math.floor((m.size * room) / longest));
  return { ...m, size, lineHeight: Math.round(((m.lineHeight * size) / m.size) * 10) / 10 };
}

export const text: ComponentDef = {
  type: "text",
  category: "content",
  description: "A paragraph or heading that wraps to the available width. Use {expressions} to show state.",
  text: { description: "The words to show. May include {expressions}.", required: true },
  props: {
    style: { type: "enum", values: TEXT_STYLES, default: "body", description: "display, title, lead, body or caption." },
    weight: { type: "enum", values: TEXT_WEIGHTS, description: "light, regular, semibold or bold. Titles default to semibold; light suits a large figure in style=display (72°, $1,240)." },
    tone: toneProp,
    align: { type: "enum", values: ALIGN, default: "left", description: "left, center or right." },
    strike: { type: "boolean", default: false, description: "Draw a line through the text, e.g. for an old price." },
    icon: iconProp,
    scale: SCALE_PROP,
    rich: { type: "boolean", default: false, description: "true reads inline formatting in the words: **bold**, *italic*, `code` and links [words](https://…). A link is pressed by the person and sent to you as emit:link with its address; SayShape never opens it. One paragraph per text line." },
  },
  example: `state guests=2 nights=3
text "Weekend in Yosemite" style=title
text "{guests} guests, {nights} nights" tone=muted
text "$160" tone=muted strike=true
text "Payment received" icon=check-circle tone=good
text "**Free** cancellation until *2 days* before; see [the terms](https://northwind.example/terms)." rich=true`,
  check: (props) => iconProblems(props.icon, "icon"),
  quiet: ["scale"],
  theme: textTheme,
  semantics(box, ctx) {
    const p = ctx.props(box.node);
    const rich = box.data && (box.data as { rich?: RichText }).rich;
    // display and title are what a page's headings look like.
    const style = p.oneOf("style", TEXT_STYLES, "body");
    const role = style === "display" || style === "title" ? ("heading" as const) : ("text" as const);
    const level = style === "display" ? 1 : style === "title" ? 2 : undefined;
    if (rich?.links.length) {
      // Text with links is its stretches of words and its links, in reading order, so a screen
      // reader reads the whole sentence and can still reach and press each link. Copy text gets
      // the words with each link's address after it.
      const parts: PartSemantics[] = richSegments(rich.runs).map((seg) => ({
        detail: seg.key, role: seg.key.startsWith("link:") ? "link" : "text", name: seg.text,
        rect: rich.rects?.[seg.key] ?? { x: box.x, y: box.y, w: box.w, h: box.h },
      }));
      return { role, level, copyText: plainOf(rich.runs), parts };
    }
    const name = rich ? plainOf(rich.runs) : p.text();
    if (!name.trim()) return false;
    return level ? { role, level, name } : { role, name };
  },
  layout(box, ctx) {
    const p = ctx.props(box.node);
    const m = fitted(textMetrics(ctx.theme, p.oneOf("style", TEXT_STYLES, "body"), p.has("weight") ? p.oneOf("weight", TEXT_WEIGHTS, "regular") : undefined), box, ctx, p);
    const f = `${m.weight} ${m.size}px ${m.family}`;
    const icon = textIcon(p.str("icon"), m.size);
    const width = Math.max(0, box.w - (icon ? icon.indent : 0));
    if (p.bool("rich")) {
      // Markers come from the spec's own words; values from state are filled in as plain words.
      const runs = parseRich(p.template(), (t) => p.fill(t));
      const fontOf = richFont(ctx.theme, m.weight, m.size, m.family);
      const lines = wrapRich(runs, width, fontOf, ctx.measure);
      const links: RichText["links"] = [];
      for (const r of runs) if (r.link !== undefined && !links.some((l) => l.index === r.link)) links.push({ index: r.link, text: runs.filter((x) => x.link === r.link).map((x) => x.text).join(""), href: r.href! });
      const rich: RichText = { runs, lines: lines, links };
      box.data = { lines: [], font: f, lineHeight: m.lineHeight, icon, rich, weight: m.weight, size: m.size, family: m.family };
      box.h = Math.max(1, lines.length) * m.lineHeight;
      return;
    }
    if (looksRich(p.template())) ctx.warn?.(`text on line ${box.node.line} has formatting marks (**bold**, \`code\` or [a](link)) that show as written. Add rich=true to format them`);
    // Headings wrap onto lines of even length, so a word is never left alone on the last.
    const style = p.oneOf("style", TEXT_STYLES, "body");
    const heading = style === "display" || style === "title";
    const lines = (heading ? balanceText : wrapText)(p.text(), width, f, ctx.measure);
    box.data = { lines, font: f, lineHeight: m.lineHeight, icon };
    box.h = lines.length * m.lineHeight;
  },
  naturalWidth(node, ctx) {
    const p = ctx.props(node);
    const m = textMetrics(ctx.theme, p.oneOf("style", TEXT_STYLES, "body"), p.has("weight") ? p.oneOf("weight", TEXT_WEIGHTS, "regular") : undefined);
    const icon = textIcon(p.str("icon"), m.size);
    const widths = p.bool("rich")
      ? wrapRich(parseRich(p.template(), (t) => p.fill(t)), Infinity, richFont(ctx.theme, m.weight, m.size, m.family), ctx.measure).map((l) => l.w)
      : p.text().split("\n").map((line) => ctx.measure.width(line, `${m.weight} ${m.size}px ${m.family}`));
    // A pixel spare, so a line measured a hair over a whole number still fits on one line.
    return Math.ceil(Math.max(0, ...widths) + (icon ? icon.indent : 0)) + 1;
  },
  minWidth(node, ctx) {
    // Text wraps, so it needs only its longest word (up to a point: long words break).
    const p = ctx.props(node);
    const m = textMetrics(ctx.theme, p.oneOf("style", TEXT_STYLES, "body"), p.has("weight") ? p.oneOf("weight", TEXT_WEIGHTS, "regular") : undefined);
    // Rich text needs its longest word as shown, without markers or link addresses.
    const shown = p.bool("rich") ? parseRich(p.template(), (t) => p.fill(t)).map((r) => r.text).join("") : p.text();
    const words = shown.split(/\s+/).filter(Boolean);
    return Math.min(100, Math.max(0, ...words.map((w) => ctx.measure.width(w, `${m.weight} ${m.size}px ${m.family}`))));
  },
  press(ctx) {
    // A link in rich text: sent to the host as emit:link with its address. SayShape never opens it.
    const detail = ctx.target.detail;
    const rich = (ctx.target.box.data as { rich?: RichText } | undefined)?.rich;
    if (typeof detail !== "string" || !detail.startsWith("link:") || !rich) return;
    const link = rich.links.find((l) => `link:${l.index}` === detail);
    if (link) ctx.run("emit:link:{__href}", { scope: (n) => (n === "__href" ? link.href : undefined) });
  },
  paint(box, ctx) {
    const p = ctx.props(box.node);
    if ((box.data as { rich?: RichText }).rich) { paintRich(box, ctx); return; }
    const { lines, font, lineHeight, icon } = box.data as { lines: string[]; font: string; lineHeight: number; icon: TextIcon | null };
    const align = p.oneOf("align", ALIGN, "left");
    const g = ctx.g;
    const color = toneColor(ctx.theme, p.oneOf("tone", TONES, "default"));
    // The icon sits on the first line; the words keep to its right.
    const left = box.x + (icon ? icon.indent : 0);
    if (icon) drawIcon(g, icon.name, box.x, box.y + (lineHeight - icon.size) / 2, icon.size, color);
    g.font = font;
    g.fillStyle = color;
    g.textAlign = align;
    g.textBaseline = "middle";
    const x = align === "left" ? left : align === "center" ? (left + box.x + box.w) / 2 : box.x + box.w;
    lines.forEach((l, i) => g.fillText(l, x, box.y + lineHeight * i + lineHeight / 2 + 1));
    if (p.bool("strike")) {
      lines.forEach((l, i) => {
        const w = g.measureText(l).width;
        const left = align === "left" ? x : align === "center" ? x - w / 2 : x - w;
        g.fillRect(left, box.y + lineHeight * i + lineHeight / 2, w, Math.max(1, Math.round(lineHeight / 16)));
      });
    }
  },
};

interface TextIcon { name: IconName; size: number; indent: number }

interface RichText {
  runs: ReturnType<typeof parseRich>;
  lines: RichLine[];
  links: Array<{ index: number; text: string; href: string }>;
  /** Where each stretch of words and each link was drawn, by segment key, for screen readers. Set in paint. */
  rects?: Record<string, Rect>;
}

/** Rich text as stretches of plain words and links, in reading order, keyed like their pieces ("seg:n", "link:n"). */
function richSegments(runs: readonly Run[]): Array<{ key: string; text: string }> {
  const out: Array<{ key: string; text: string }> = [];
  let lastLink = -1;
  for (const r of runs) {
    if (r.link !== undefined) lastLink = r.link;
    const key = r.link !== undefined ? `link:${r.link}` : `seg:${lastLink + 1}`;
    const prev = out[out.length - 1];
    if (prev && prev.key === key) prev.text += r.text;
    else out.push({ key, text: r.text });
  }
  return out.filter((s) => s.text.trim()).map((s) => ({ key: s.key, text: s.text.trim() }));
}

/** The font for a styled stretch of rich text, from the text's own weight and size. */
function richFont(theme: Theme, weight: number, size: number, family: string): (s: RichStyle) => string {
  return (s) => s.code
    ? `${s.bold ? 700 : 500} ${Math.max(10, size - 1)}px ${theme.font.mono}`
    : `${s.italic ? "italic " : ""}${s.bold ? Math.max(700, weight) : weight} ${size}px ${family}`;
}

/** Rich text: each stretch in its own font, code on a faint pill, links in the accent and underlined. */
function paintRich(box: Box, ctx: PaintContext): void {
  const p = ctx.props(box.node);
  const d = box.data as { rich: RichText; lineHeight: number; icon: TextIcon | null; weight: number; size: number; family: string };
  const { g, theme } = ctx;
  const c = theme.colors;
  const color = toneColor(theme, p.oneOf("tone", TONES, "default"));
  const align = p.oneOf("align", ALIGN, "left");
  const left = box.x + (d.icon ? d.icon.indent : 0);
  if (d.icon) drawIcon(g, d.icon.name, box.x, box.y + (d.lineHeight - d.icon.size) / 2, d.icon.size, color);
  const fontOf = richFont(theme, d.weight, d.size, d.family);
  g.textBaseline = "middle";
  g.textAlign = "left";
  const linkSeen = new Set<number>();
  const rects: Record<string, Rect> = {};
  const focusRings: Rect[] = [];
  let lastLink = -1;
  d.rich.lines.forEach((line, i) => {
    const room = box.x + box.w - left;
    const x0 = align === "left" ? left : align === "center" ? left + (room - line.w) / 2 : box.x + box.w - line.w;
    const y = box.y + d.lineHeight * i + d.lineHeight / 2 + 1;
    for (const piece of line.pieces) {
      const x = x0 + piece.x;
      if (piece.link !== undefined) lastLink = piece.link;
      const key = piece.link !== undefined ? `link:${piece.link}` : `seg:${lastLink + 1}`;
      const r = rects[key];
      const top = y - d.lineHeight / 2;
      rects[key] = r ? union(r, { x, y: top, w: piece.w, h: d.lineHeight }) : { x, y: top, w: piece.w, h: d.lineHeight };
      if (piece.code) {
        // Never taller than a line, so pills on lines next to each other don't touch.
        const h = Math.min(d.size * 1.3, d.lineHeight - 2);
        ctx.roundRect(x - 2, y - h / 2, piece.w + 4, h, theme.radius.sm / 2);
        fillTint(g, c.ink, 0.07);
      }
      g.font = fontOf(piece);
      const hovered = piece.link !== undefined && ctx.isHovered(box.node, `link:${piece.link}`);
      g.fillStyle = piece.link !== undefined ? c.accent : color;
      g.fillText(piece.text, x, y);
      if (piece.link !== undefined) {
        g.fillRect(x, y + d.size * 0.55, piece.w, hovered ? 1.5 : 1);
        // A link wrapped over two lines is one Tab stop: its first piece; the rest still take a press.
        const first = !linkSeen.has(piece.link);
        linkSeen.add(piece.link);
        // The part carries the text's layout, so press can find which link it is.
        ctx.addHit({ ...partBox(box, x, y - d.lineHeight / 2, piece.w, d.lineHeight), data: box.data }, { detail: `link:${piece.link}`, focusable: first });
        // Focused, every piece of the link is outlined, on each line it covers.
        if (ctx.isFocused(box.node, `link:${piece.link}`)) focusRings.push({ x: x - 3, y: top, w: piece.w + 6, h: d.lineHeight });
      }
      if (p.bool("strike")) { g.fillStyle = color; g.fillRect(x, y - 1, piece.w, Math.max(1, Math.round(d.lineHeight / 16))); }
    }
  });
  for (const r of focusRings) {
    ctx.roundRect(r.x, r.y, r.w, r.h, theme.radius.sm);
    g.strokeStyle = c.focus;
    g.lineWidth = 2;
    g.stroke();
  }
  d.rich.rects = rects;
}

function union(a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}

/** An icon a little larger than the text it starts, and the room it takes. */
function textIcon(name: string, fontSize: number): TextIcon | null {
  if (!isIconName(name)) return null;
  const size = Math.round(Math.min(32, Math.max(16, fontSize * 1.2)));
  return { name, size, indent: size + Math.round(size * 0.45) };
}

const TRENDS = ["up", "down", "flat"] as const;
type Trend = (typeof TRENDS)[number];
const GOOD_WAYS = ["up", "down"] as const;

export const stat: ComponentDef = {
  type: "stat",
  category: "data",
  description: "A labelled number, for key figures like totals or counts. Add change= to show how it moved, and spark= for a small line of its recent values.",
  props: {
    label: { type: "string", required: true, description: "Short caption above the value." },
    value: { type: "string", required: true, description: "The figure to show, usually an {expression}." },
    tone: toneProp,
    align: { type: "enum", values: ["left", "center"], default: "left", description: "left or center." },
    change: {
      type: "string",
      description: "How the figure moved, shown small beside or under it with ▲ or ▼, e.g. change=\"+12%\" or change=\"{round(growth, 1)}%\". Write the sign; don't add an arrow.",
    },
    trend: {
      type: "enum", values: TRENDS,
      description: "up, down or flat: which way the change went, for its arrow and color. Leave it out to take it from change's sign.",
    },
    good: {
      type: "enum", values: GOOD_WAYS, default: "up",
      description: "Which way is good news: up (default, colored good) or down, for figures like costs or churn where falling is good.",
    },
    spark: {
      type: "expression",
      description: "A list of numbers, oldest first, drawn as a small line under the value, e.g. spark={[12, 15, 14, 19]}, spark=weekly, or from a list of records spark={pluck(sales, 'revenue')}.",
    },
    icon: iconBefore("label"),
    detail: detailProp("figure"),
    short: { type: "boolean", default: true, description: "Shorten 1,250,000 to 1.25M; false keeps it as given." },
    weight: { type: "enum", values: STAT_WEIGHTS, default: "semibold", description: "How heavy the figure is: semibold (default), regular, or light for a large, calm number like a temperature, a price or a clock." },
  },
  picks: [
    { for: "a headline number with its change and recent trend", write: "stat change=\"+12%\" spark=weekly" },
  ],
  example: `state price=24 qty=2
stat label="Total" value="\${price*qty}"`,
  check: (props) => iconProblems(props.icon, "icon"),
  semantics(box, ctx) {
    const p = ctx.props(box.node);
    const change = p.str("change"), detail = p.str("detail");
    return { role: "text", name: `${p.str("label")}: ${p.str("value")}${change ? `, ${change}` : ""}${detail ? `, ${detail}` : ""}` };
  },
  layout(box, ctx) {
    const p = ctx.props(box.node);
    const d = statLayout(p.str("label"), statValue(p), box.w, ctx.theme, ctx.measure, statHint.get(box.node), statExtra(p));
    if (!p.has("change") && !p.has("spark") && !p.has("trend")) {
      box.data = { ...d };
      box.h = d.height;
      return;
    }
    const extra = statExtras(box, d, ctx);
    box.data = { ...d, ...extra };
    box.h = extra.height;
  },
  minWidth(node, ctx) {
    // What its label and its value need at the smallest size, so "Days 2" stays small; long values wrap below 110.
    const p = ctx.props(node);
    const label = p.str("label");
    const labelW = textWidth(ctx, label, 400, sizesOf(ctx.theme).statLabel) + (isIconName(p.str("icon")) ? STAT_ICON + STAT_ICON_GAP : 0);
    const valueW = textWidth(ctx, statValue(p), statWeight(p), statSizes(ctx.theme).at(-1)!);
    return Math.max(40, Math.min(110, Math.max(labelW, valueW)));
  },
  paint(box, ctx) {
    const p = ctx.props(box.node);
    const g = ctx.g;
    const d = box.data as unknown as StatLayout;
    const center = p.oneOf("align", ["left", "center"] as const, "left") === "center";
    const x = center ? box.x + box.w / 2 : box.x;
    g.textAlign = center ? "center" : "left";
    g.textBaseline = "alphabetic";
    g.font = ctx.font(400, sizesOf(ctx.theme).statLabel);
    g.fillStyle = ctx.theme.colors.muted;
    // An icon leads the first line of the label; centred, the pair is centred together.
    const iconName = p.str("icon");
    const lead = d.labelIndent && isIconName(iconName) ? d.labelIndent : 0;
    const labelW = lead && center ? Math.max(...d.label.map((l) => g.measureText(l).width), 0) : 0;
    const lx = lead && center ? x - (labelW + lead) / 2 : x;
    if (lead) {
      g.textAlign = "left";
      drawIcon(g, iconName as IconName, lx, box.y + 12 - STAT_ICON + 3, STAT_ICON, ctx.theme.colors.muted);
    }
    d.label.forEach((l, i) => g.fillText(l, lx + lead, box.y + 12 + i * statLabelLH(ctx.theme)));
    if (lead && center) g.textAlign = "center";
    const extra = (box.data as Partial<StatExtras>).extras ? (box.data as unknown as StatExtras) : null;
    if (ctx.isLoading(box.node)) {
      // The figure is on its way: a placeholder where it will be.
      const h = Math.round(d.size * 0.62), w = Math.min(box.w, Math.max(56, d.size * 3.2));
      const y = box.y + d.valueTop + d.valueLH - d.size * 0.72;
      if (!extra) {
        paintGhost(ctx, { x: box.x, y, w: box.w, h }, (s) => s.rect(center ? x - w / 2 : x, y, w, h, ctx.theme.radius.sm));
        return;
      }
      paintStatExtrasLoading(box, ctx, extra, { x, y, w, h, center });
      return;
    }
    // Just after its data arrived, the figure rises in and counts up to its value.
    const reveal = ctx.reveal(box.node);
    const base = g.globalAlpha;
    g.globalAlpha = base * easeOut(reveal * 1.6);
    const rise = (1 - easeOut(reveal * 1.6)) * 6;
    g.font = ctx.font(d.weight, d.size);
    g.fillStyle = toneColor(ctx.theme, p.oneOf("tone", TONES, "default"));
    // A change beside a centred value: centre the pair, so the value starts left of the middle.
    const inline = extra?.change?.inline ?? false;
    let vx = x;
    if (inline && center && extra?.change) {
      g.textAlign = "left";
      vx = x - (extra.change.valueW + STAT_CHANGE_GAP + extra.change.width) / 2;
    }
    d.value.forEach((l, i) => {
      const target = d.value.length === 1 ? statNumeric(l) : null;
      const value = target !== null ? ctx.tween(box.node, "stat:number", target, 460) : null;
      const shown = value !== null && value !== target
        ? formatStatNumber(l, value)
        : reveal < 1 && d.value.length === 1 ? countUp(l, easeOut(reveal)) : l;
      g.fillText(shown, vx, box.y + d.valueTop + d.valueLH * (i + 1) + rise);
    });
    if (extra) paintStatExtras(box, ctx, extra, { x, vx, center, reveal, rise, base });
    if (d.detail.length) {
      g.font = ctx.font(400, STAT_DETAIL_SIZE);
      g.fillStyle = ctx.theme.colors.muted;
      g.textAlign = center ? "center" : "left";
      g.textBaseline = "alphabetic";
      d.detail.forEach((l, i) => g.fillText(l, x, box.y + d.detailTop + STAT_DETAIL_LH * (i + 1) - 5 + rise));
    }
    g.globalAlpha = base;
  },
  paintLoading(box, ctx) {
    stat.paint!(box, ctx);
  },
};

/**
 * A figure part of the way to its value: "$1,240.50" at 0.5 is "$620.25".
 * Keeps everything around the number, its decimals and its thousands commas.
 */
export function countUp(text: string, progress: number): string {
  const m = /(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?/.exec(text);
  if (!m || progress >= 1) return text;
  const decimals = m[2] ? m[2].length - 1 : 0;
  const full = Number(m[1]!.replace(/,/g, "") + (m[2] ?? ""));
  if (!Number.isFinite(full) || full > 1e15) return text;
  const now = (full * Math.max(0, progress)).toFixed(decimals);
  const [whole, frac] = now.split(".");
  const grouped = m[1]!.includes(",") ? whole!.replace(/\B(?=(\d{3})+(?!\d))/g, ",") : whole!;
  return text.slice(0, m.index) + grouped + (frac !== undefined ? "." + frac : "") + text.slice(m.index + m[0].length);
}

/**
 * Only tween one unambiguous positive numeric figure. Leave identifiers,
 * mixed-number labels, negatives and arbitrary strings untouched.
 */
function statNumeric(text: string): number | null {
  if (text.includes("-")) return null;
  const matches = [...text.matchAll(/(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?/g)];
  if (matches.length !== 1) return null;
  const m = matches[0]!;
  const value = Number(m[1]!.replace(/,/g, "") + (m[2] ?? ""));
  return Number.isFinite(value) && value <= 1e12 ? value : null;
}

/** Preserve metric prefixes, grouping, decimal precision and suffixes. */
function formatStatNumber(text: string, value: number): string {
  const m = /(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?/.exec(text);
  if (!m) return text;
  const decimals = m[2] ? m[2].length - 1 : 0;
  const formatted = Math.max(0, value).toFixed(decimals);
  const [whole, frac] = formatted.split(".");
  const grouped = m[1]!.includes(",") ? whole!.replace(/\B(?=(\d{3})+(?!\d))/g, ",") : whole!;
  return text.slice(0, m.index) + grouped + (frac === undefined ? "" : "." + frac) + text.slice(m.index + m[0].length);
}

/** Value sizes a stat tries, largest first, before it wraps the value at the smallest. */
const STAT_SIZES = [28, 24, 20, 18];

/**
 * The value sizes a stat tries with this theme: none larger than its display size, so a
 * compact theme (display 24) tries 24, 20, 18 while the base themes (display 30) still start at 28.
 * A function declaration, so chart.ts can use it although this module imports from chart.ts.
 */
export function statSizes(theme: Theme): number[] {
  const top = Math.min(STAT_SIZES[0]!, theme.text.display);
  return [top, ...STAT_SIZES.filter((s) => s < top)];
}
/**
 * How a stat should match the stats beside it: no figure larger than size,
 * and its figure placed as if its label had labelLines lines. Set by a
 * container that lines its stats up (a slide), read at layout.
 */
export interface StatHint { size?: number; labelLines?: number }
export const statHint = new WeakMap<SayShapeNode, StatHint>();

// Inside a slide (theme.zoom) a stat's own sizes are too small beside slide-sized text: it's laid
// out at its usual sizes in a narrower box and drawn scaled up about its top left, so every part
// of it (label, figure, change, sparkline) grows together.
const statZoom = (t: Theme): number => (t.zoom !== undefined && t.zoom > 1 ? t.zoom : 1);
{
  const layoutAt = stat.layout, paintAt = stat.paint, loadingAt = stat.paintLoading, minAt = stat.minWidth;
  stat.layout = (box, ctx) => {
    const z = statZoom(ctx.theme);
    if (z === 1 || !layoutAt) { layoutAt?.(box, ctx); return; }
    const inner: Box = { ...box, w: box.w / z };
    layoutAt(inner, ctx);
    box.data = inner.data;
    box.h = inner.h * z;
  };
  const zoomed = (draw: typeof paintAt): typeof paintAt => draw && ((box, ctx) => {
    const z = statZoom(ctx.theme);
    if (z === 1) { draw(box, ctx); return; }
    const g = ctx.g;
    g.save();
    g.translate(box.x, box.y);
    g.scale(z, z);
    g.translate(-box.x, -box.y);
    draw({ ...box, w: box.w / z, h: box.h / z }, ctx);
    g.restore();
  });
  stat.paint = zoomed(paintAt);
  stat.paintLoading = zoomed(loadingAt);
  if (typeof minAt === "function") stat.minWidth = (node, ctx) => minAt(node, ctx) * statZoom(ctx.theme);
}

/** Figures are semibold: confident without the heaviness of bold at display sizes. */
const STAT_WEIGHT = 600;
/** The label is a quiet sentence-case caption above the figure: the theme's statLabel size, on lines 4 px taller. */
const statLabelLH = (t: Theme): number => sizesOf(t).statLabel + 4;

interface StatLayout { label: string[]; value: string[]; size: number; weight: number; valueLH: number; valueTop: number; height: number; labelIndent: number; detail: string[]; detailTop: number }

/** A stat's icon before its label, and its detail line under the figure. */
const STAT_ICON = 14, STAT_ICON_GAP = 6, STAT_DETAIL_LH = 17, STAT_DETAIL_GAP = 5, STAT_DETAIL_SIZE = 12;
interface StatExtra { icon: string; detail: string; weight?: number }
const statExtra = (p: PropReader): StatExtra => ({ icon: p.str("icon"), detail: p.str("detail"), weight: statWeight(p) });
/** The figure's weight: semibold unless weight= asks for a lighter one (a big temperature, a price, a clock). */
function statWeight(p: PropReader): number {
  return { light: 300, regular: 400, semibold: STAT_WEIGHT }[p.oneOf("weight", STAT_WEIGHTS, "semibold")];
}

/** The shortest a figure may be before it's written short: a million. */
const STAT_SHORT_FROM = 1_000_000;

/** What a stat shows as its value: a plain number of a million or more is written short (1,250,000 as 1.25M); any other text as given. */
function statValue(p: PropReader): string {
  const raw = p.str("value");
  if (!p.bool("short", true)) return raw;
  const m = /^([+\-−]?)\s*([$€£¥]?)(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?$/.exec(raw.trim());
  if (!m) return raw;
  const n = Number(m[3]!.replace(/,/g, "") + (m[4] ?? ""));
  if (!Number.isFinite(n) || n < STAT_SHORT_FROM) return raw;
  try { return m[1]! + m[2]! + new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 2 }).format(n); } catch { return raw; }
}

/**
 * A stat's lines: the label (at most two lines) and the value at
 * the largest size that fits on one line, or wrapped at the smallest (at most
 * three lines). With a one-line label and value at full size it's 54 px tall.
 */
export function statLayout(label: string, value: string, width: number, theme: Theme, m: TextMeasurer, like?: StatHint, extra?: StatExtra): StatLayout {
  const w = Math.max(20, width);
  const weight = extra?.weight ?? STAT_WEIGHT;
  const labelIndent = extra && isIconName(extra.icon) ? STAT_ICON + STAT_ICON_GAP : 0;
  const labelLines = label ? fitLines(label, Math.max(20, w - labelIndent), themeFont(theme, 400, sizesOf(theme).statLabel), m, 2) : [];
  const all = statSizes(theme);
  const capped = like?.size ? all.filter((s) => s <= like.size!) : all;
  const sizes = capped.length ? capped : [all[all.length - 1]!];
  let size = sizes[sizes.length - 1]!;
  let lines: string[] | null = null;
  for (const s of sizes) {
    if (m.width(value, themeFont(theme, weight, s)) <= w) { size = s; lines = [value]; break; }
  }
  lines ??= fitLines(value, w, themeFont(theme, weight, size), m, 3);
  const valueLH = Math.round(size * 1.3);
  const valueTop = 12 + Math.max(0, Math.max(labelLines.length, like?.labelLines ?? 0) - 1) * statLabelLH(theme);
  const detail = extra?.detail ? fitLines(extra.detail, w, themeFont(theme, 400, STAT_DETAIL_SIZE), m, 2) : [];
  const detailTop = valueTop + lines.length * valueLH + STAT_DETAIL_GAP;
  return { label: labelLines, value: lines, size, weight, valueLH, valueTop, labelIndent, detail, detailTop, height: valueTop + lines.length * valueLH + (detail.length ? STAT_DETAIL_GAP + detail.length * STAT_DETAIL_LH : 0) + 6 };
}

/** Space between a value and a change beside it. */
const STAT_CHANGE_GAP = 8;
/**
 * Narrower than this, a change always goes under the value. Deciding by the stat's width rather
 * than by whether this value happens to leave room keeps a row of KPI cards consistent: before,
 * a short value got its change beside it and a longer one in the next card got it underneath.
 */
const STAT_INLINE_MIN = 260;
/** The change's pill: text size and padding either side; its height is the theme's pill size. */
const STAT_PILL_TEXT = 12, STAT_PILL_X = 8;
/** A sparkline's height and its widest; it's a hint of a trend, not a chart. */
export const SPARK_H = 28;
const SPARK_MAX_W = 200;
const SPARK_INSET = 3;
/** The placeholder sparkline's shape: a gentle rise, as shares of its height. */
const SPARK_GHOST = [0.35, 0.5, 0.42, 0.62, 0.55, 0.78, 0.7, 0.9];

interface StatChange {
  /** As drawn: the arrow and the text as written, cut to fit. */
  text: string;
  width: number;
  /** The value's width, to place a change beside it. */
  valueW: number;
  inline: boolean;
  /** The middle of its pill, relative to the box. */
  y: number;
}

interface StatSpark {
  /** Relative to the box; empty when there aren't two numbers to join. */
  points: Array<{ x: number; y: number }>;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface StatExtras extends StatLayout {
  extras: true;
  change: StatChange | null;
  spark: StatSpark | null;
  dir: Trend | null;
  /** The color role for the change and the sparkline. */
  tone: "good" | "bad" | "muted" | "accent";
}

/**
 * Which way a change went, from the first number in it: "+12%" up, "-3"
 * and "−3" down, "0%" flat. Null when it holds no number.
 */
export function changeDirection(text: string): Trend | null {
  const m = /([+\-−])?\s*[$€£¥]?\s*(\d[\d,]*(?:\.\d+)?|\.\d+)/.exec(text);
  if (!m) return null;
  const n = Number(m[2]!.replace(/,/g, ""));
  if (!Number.isFinite(n) || n === 0) return "flat";
  if (m[1]) return m[1] === "+" ? "up" : "down";
  // No sign, but words that say which way: "0.25 below target" went down.
  if (/\b(below|under|down|behind|short|less|fewer|lower)\b/i.test(text)) return "down";
  return "up";
}

/**
 * Just the figure in a change, with its sign, currency and unit: "1.35h" from
 * "1.35h over target", "98.1%" from "98.1% of opened". What a pill shows when
 * the whole text doesn't fit: a whole figure reads better than words cut short.
 * Null when it holds no number.
 */
export function changeFigure(text: string): string | null {
  const m = /[+\-−]?\s*[$€£¥]?\s*(?:\d[\d,]*(?:\.\d+)?|\.\d+)\s?(?:%|(?:days?|hours?|hrs?|mins?|minutes?|weeks?|months?|years?|points?|pts)(?![A-Za-z])|[A-Za-z]{1,3}(?![A-Za-z]))?/i.exec(text);
  return m ? m[0].trim() : null;
}

/** From here up, a number in a change is written short (1.2M), like the numbers on charts. */
const CHANGE_SHORT_FROM = 100_000;

/**
 * A change as its pill shows it: a big number written short ("+$1,234,567 vs
 * last year" reads "+$1.2M vs last year") and a long fraction kept to two
 * places ("+12.3456%" reads "+12.35%"). A pill is a glance at how far it
 * moved; screen readers and Copy text keep the number as written.
 */
export function roundChange(text: string): string {
  const m = /(\d[\d,]*(?:\.\d+)?|\.\d+)/.exec(text);
  if (!m) return text;
  const n = Number(m[1]!.replace(/,/g, ""));
  if (!Number.isFinite(n)) return text;
  const after = text.slice(m.index + m[1]!.length);
  let shown: string | null = null;
  // Already short as written (1,200K): left alone.
  if (n >= CHANGE_SHORT_FROM && !/^\s?(?:[KMBT]|k|bn|mn)(?![A-Za-z])/.test(after)) {
    try { shown = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n); } catch { shown = null; }
  } else if (/\.\d{3,}$/.test(m[1]!)) {
    shown = String(Math.round(n * 100) / 100);
  }
  return shown === null ? text : text.slice(0, m.index) + shown + after;
}

/** The arrow shown before a change. */
const ARROWS: Record<Trend, string> = { up: "▲", down: "▼", flat: "" };

/** The change and sparkline below or beside a stat's value, with the height they need. */
function statExtras(box: Box, d: StatLayout, ctx: LayoutContext): StatExtras & { height: number } {
  const p = ctx.props(box.node);
  const t = ctx.theme, m = ctx.measure;
  const w = Math.max(20, box.w);
  const loading = ctx.isLoading?.(box.node) ?? false;
  const center = p.oneOf("align", ["left", "center"] as const, "left") === "center";
  const raw = p.has("change") ? p.str("change").trim() : "";
  const dir: Trend | null = p.has("trend") ? p.oneOf("trend", TRENDS, "flat") : raw ? changeDirection(raw) : null;
  const goodUp = p.oneOf("good", GOOD_WAYS, "up") === "up";
  const tone = dir === "up" ? (goodUp ? "good" : "bad") : dir === "down" ? (goodUp ? "bad" : "good") : dir === "flat" ? "muted" : "accent";

  let bottom = d.valueTop + d.value.length * d.valueLH;
  let change: StatChange | null = null;
  if (p.has("change") && (raw || loading)) {
    const font = themeFont(t, 600, STAT_PILL_TEXT);
    const arrow = dir ? ARROWS[dir] : "";
    const rounded = roundChange(raw);
    const full = rounded ? (arrow ? `${arrow} ${rounded}` : rounded) : "";
    // While loading, the size the placeholders take.
    const valueW = loading ? Math.min(w, Math.max(56, d.size * 3.2)) : m.width(d.value[0] ?? "", themeFont(t, d.weight, d.size));
    // The change sits in a tinted pill, so it reads as one figure beside the value.
    const natural = loading ? 48 : m.width(full, font) + STAT_PILL_X * 2;
    const inline = d.value.length === 1 && w >= STAT_INLINE_MIN && valueW + STAT_CHANGE_GAP + natural <= w;
    // Too long for its pill: the figure alone, whole, before cutting anything short.
    const room = w - STAT_PILL_X * 2;
    const figure = !inline && raw && m.width(full, font) > room ? changeFigure(rounded) : null;
    const short = figure ? (arrow ? `${arrow} ${figure}` : figure) : full;
    const text = inline ? full : ellipsize(short, room, font, m);
    const width = loading ? natural : m.width(text, font) + STAT_PILL_X * 2;
    // y is the pill's middle. Beside the value it lines up with the middle of the value's capitals.
    if (inline) change = { text, width, valueW, inline, y: bottom - d.size * 0.36 };
    else {
      // A little space above, so the value's descenders stay clear of it.
      const pillH = sizesOf(t).pill, above = isSoft(t) ? t.space.sm + 2 : t.space.xs + 2;
      change = { text, width, valueW, inline, y: bottom + above + pillH / 2 };
      bottom += above + pillH;
    }
  }

  let spark: StatSpark | null = null;
  if (p.has("spark")) {
    const sw = Math.min(w, SPARK_MAX_W);
    const sx = center ? (w - sw) / 2 : 0;
    const sy = bottom + t.space.sm;
    spark = { points: [], x: sx, y: sy, w: sw, h: SPARK_H };
    if (!loading) spark.points = sparkPoints(p.expr("spark"), spark, box.node.line, ctx);
    bottom = sy + SPARK_H;
  }
  // The detail line goes under everything else.
  const detailTop = bottom + STAT_DETAIL_GAP + (spark ? t.space.xs : 0);
  if (d.detail.length) bottom = detailTop + d.detail.length * STAT_DETAIL_LH;
  return { ...d, extras: true, change, spark, dir, tone, detailTop, height: bottom + 6 };
}

/** Where a sparkline's numbers go in its area. Anything that isn't a number is left out, with a warning. */
function sparkPoints(list: Value | undefined, area: Omit<StatSpark, "points">, line: number, ctx: LayoutContext): StatSpark["points"] {
  if (list === undefined || list === null) return [];
  if (!isList(list)) {
    ctx.warn?.(`stat on line ${line}: spark should be a list of numbers, like spark={[12, 15, 14, 19]}`);
    return [];
  }
  const nums = list.filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  if (nums.length < list.length && list.some((v) => isRecord(v))) {
    ctx.warn?.(`stat on line ${line}: spark is a list of records; it takes numbers. Take one field of each with pluck(), like spark={pluck(sales, 'revenue')}`);
  } else if (nums.length < list.length) ctx.warn?.(`stat on line ${line}: spark has ${list.length - nums.length} entries that aren't numbers, so they're left out. Give a list of numbers, like spark={[12, 15, 14, 19]}`);
  if (nums.length < 2) return [];
  // Halves, so the range can't overflow for values near the largest number.
  const lo = Math.min(...nums), hi = Math.max(...nums);
  const span = hi / 2 - lo / 2;
  const inner = area.h - 2 * SPARK_INSET;
  const stepX = (area.w - 2 * SPARK_INSET) / (nums.length - 1);
  return nums.map((v, i) => ({
    x: area.x + SPARK_INSET + i * stepX,
    y: area.y + SPARK_INSET + (span > 0 ? inner * (1 - (v / 2 - lo / 2) / span) : inner / 2),
  }));
}

function statToneColor(theme: Theme, tone: StatExtras["tone"]): string {
  return theme.colors[tone];
}

function paintStatExtras(box: Box, ctx: PaintContext, e: StatExtras, at: { x: number; vx: number; center: boolean; reveal: number; rise: number; base: number }): void {
  const { g, theme } = ctx;
  if (e.change) {
    const c = e.change;
    const left = c.inline ? (at.center ? at.vx : at.x) + c.valueW + STAT_CHANGE_GAP : at.center ? at.x - c.width / 2 : at.x;
    const mid = box.y + c.y + at.rise;
    const color = e.tone === "muted" ? theme.colors.muted : statToneColor(theme, e.tone);
    const pillH = sizesOf(theme).pill;
    const soft = isSoft(theme);
    ctx.roundRect(left, mid - pillH / 2, c.width, pillH, soft ? pillH / 2 : ctx.theme.radius.sm);
    fillTint(g, color, soft ? 0.12 : 0.085);
    // A hairline gives the pill a crisp, quiet edge. (A small bar inside its left edge read as a
    // stray "|" before the arrow, so it's gone.)
    if (!soft) {
      g.save();
      g.strokeStyle = color;
      g.lineWidth = 1;
      g.globalAlpha *= 0.16;
      g.stroke();
      g.restore();
    }
    g.font = ctx.font(600, STAT_PILL_TEXT);
    g.fillStyle = color;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(c.text, left + c.width / 2, mid + 1);
    g.textBaseline = "alphabetic";
  }
  const s = e.spark;
  if (s && s.points.length > 1) {
    const color = e.tone === "muted" ? theme.colors.accent : statToneColor(theme, e.tone);
    g.save();
    // The line draws in from the left once the data arrives.
    if (at.reveal < 1) {
      g.beginPath();
      g.rect(box.x + s.x - 4, box.y + s.y - 4, (s.w + 8) * easeOut(at.reveal), s.h + 8);
      g.clip();
    }
    g.globalAlpha = at.base;
    g.lineJoin = "round";
    g.lineCap = "round";
    const points = s.points.map((pt, i) => ({
      x: pt.x, y: ctx.tween(box.node, `stat:spark:y:${i}`, pt.y, 440),
    }));
    const end = points[points.length - 1]!;
    // A flat line: no wash under it and no glow, only a small dot at the latest value.
    g.beginPath();
    traceLine(g, points, box.x, box.y);
    g.strokeStyle = color;
    g.lineWidth = 2.15;
    g.stroke();
    g.beginPath();
    g.arc(box.x + end.x, box.y + end.y, 2.5, 0, Math.PI * 2);
    g.fillStyle = color;
    g.fill();
    g.restore();
  }
}

function paintStatExtrasLoading(box: Box, ctx: PaintContext, e: StatExtras, v: { x: number; y: number; w: number; h: number; center: boolean }): void {
  const pillH = 10;
  const lh = Math.round(ctx.theme.text.body * 1.35);
  const changeW = e.change?.width ?? 0;
  // A change beside a centred value: centre the pair.
  const pair = e.change?.inline && v.center ? v.w + STAT_CHANGE_GAP + changeW : v.w;
  const vx = v.center ? v.x - pair / 2 : v.x;
  const top = box.y + e.valueTop;
  paintGhost(ctx, { x: box.x, y: top, w: box.w, h: box.h - e.valueTop }, (s) => {
    s.rect(vx, v.y, v.w, v.h, ctx.theme.radius.sm);
    const c = e.change;
    if (c) {
      if (c.inline) s.pill(vx + v.w + STAT_CHANGE_GAP, v.y + v.h - pillH, changeW, pillH);
      else s.pill(v.center ? v.x - changeW / 2 : v.x, box.y + c.y - lh / 2 - pillH / 2 + 1, changeW, pillH);
    }
    const sp = e.spark;
    if (sp) {
      const x0 = box.x + sp.x, bottom = box.y + sp.y + sp.h, n = SPARK_GHOST.length;
      s.g.moveTo(x0, bottom);
      SPARK_GHOST.forEach((f, i) => s.g.lineTo(x0 + (sp.w * i) / (n - 1), bottom - sp.h * f));
      s.g.lineTo(x0 + sp.w, bottom);
      s.g.closePath();
    }
  });
}

/** A slim track: it's a measure, not a control. */
/** The bar's thickness: a little more in the soft look, where it's shaded. */
const progressH = (theme: Theme): number => (isSoft(theme) ? 8 : 6);
const PROGRESS_SHOWS = ["percent", "value"] as const;

/** A progress bar's readout: 60% or 3 / 5, rounded to at most two places. */
function progressReadout(p: PropReader): string {
  const show = p.has("show") ? p.oneOf("show", PROGRESS_SHOWS, "percent") : null;
  if (!show) return "";
  const max = p.num("max", 100) || 1, value = p.num("value", 0);
  const short = (n: number) => String(Math.round(n * 100) / 100);
  return show === "percent" ? `${Math.round(Math.max(0, Math.min(1, value / max)) * 100)}%` : `${short(value)} / ${short(max)}`;
}

export const progress: ComponentDef = {
  type: "progress",
  category: "feedback",
  description: "A horizontal bar showing how far a value is toward a maximum.",
  picks: [{ for: "how much of one total is done, such as pages read of a manual", write: "progress value=read max=pages" }],
  props: {
    value: { type: "number", required: true, description: "Current amount, usually an {expression}." },
    max: { type: "number", default: 100, description: "The full amount (default 100)." },
    label: { type: "string", description: "Optional caption above the bar." },
    tone: toneProp,
    show: { type: "enum", values: PROGRESS_SHOWS, description: "A readout: percent (60%) or value (3 / 5)." },
  },
  example: `state done=3
progress value={done} max=5 label="{done} of 5 steps"`,
  semantics(box, ctx) {
    const p = ctx.props(box.node);
    const max = p.num("max", 100) || 1;
    return { role: "progressbar", name: p.str("label") || ctx.textBefore() || "Progress", value: { now: p.num("value", 0), min: 0, max } };
  },
  layout(box, ctx) {
    const p = ctx.props(box.node);
    box.h = p.has("label") || p.has("show") ? 20 + progressH(ctx.theme) : progressH(ctx.theme);
  },
  minWidth: () => 80,
  paint(box, ctx) {
    const p = ctx.props(box.node);
    const g = ctx.g;
    let y = box.y;
    if (p.has("label") || p.has("show")) {
      g.font = ctx.font(400, 13);
      g.textBaseline = "top";
      g.fillStyle = ctx.theme.colors.muted;
      // The readout sits at the right end of the label's line; the label gives way to it.
      const readout = progressReadout(p);
      const readoutW = readout ? g.measureText(readout).width + 12 : 0;
      g.textAlign = "left";
      if (p.has("label")) g.fillText(fitText(g, p.str("label"), Math.max(0, box.w - readoutW)), box.x, y);
      if (readout) { g.textAlign = "right"; g.fillText(readout, box.x + box.w, y); }
      y += 20;
    }
    const PROGRESS_H = progressH(ctx.theme);
    const max = p.num("max", 100) || 1;
    const target = Math.max(0, Math.min(1, p.num("value", 0) / max));
    const f = ctx.tween(box.node, "progress:fill", target, 480);
    ctx.roundRect(box.x, y, box.w, PROGRESS_H, PROGRESS_H / 2);
    fillTint(g, ctx.theme.colors.ink, 0.1);
    if (f > 0) {
      ctx.roundRect(box.x, y, Math.max(PROGRESS_H, box.w * f), PROGRESS_H, PROGRESS_H / 2);
      const tone = p.oneOf("tone", TONES, "accent");
      const c = ctx.theme.colors;
      const end = box.x + Math.max(PROGRESS_H, box.w * f);
      const shadedBar = (color: string) => (isSoft(ctx.theme) ? shaded(g, ctx.theme, color, end, 0, box.x, 0) : color);
      if (tone === "accent" && c.accent2 !== c.accent) {
        // The accent gradient spans the whole track, so a fuller bar reaches further into it.
        const fill = g.createLinearGradient(box.x, 0, box.x + box.w, 0);
        fill.addColorStop(0, c.accent);
        fill.addColorStop(1, c.accent2);
        g.fillStyle = fill;
      } else g.fillStyle = shadedBar(tone === "default" || tone === "accent" ? accentFillOf(ctx.theme) : tone === "warn" ? c.warnFill : toneColor(ctx.theme, tone));
      g.fill();
    }
  },
};

const BADGE_TONES = PILL_TONES;

export const badge: ComponentDef = {
  type: "badge",
  category: "content",
  description: "A small rounded label for a status or a short tag, like Shipped or New.",
  text: { description: "The label, one or two words.", required: true },
  props: {
    tone: { type: "enum", values: BADGE_TONES, default: "accent", description: "Color role: accent, good, warn, bad or muted." },
    variant: { type: "enum", values: PILL_VARIANTS, default: "soft", description: "soft (tint), solid or outline." },
    icon: iconBefore("label"),
    dot: { type: "boolean", default: true, description: "The small dot before the label, which marks a status. dot=false for tags, categories and counts." },
  },
  example: `badge "Shipped" tone=good
badge "Design" dot=false`,
  check: (props) => iconProblems(props.icon, "icon"),
  semantics(box, ctx) {
    return { role: "text", name: ctx.props(box.node).text() };
  },
  layout(box, ctx) {
    box.h = sizesOf(ctx.theme).badge;
    // A badge takes its label's width, so rows keep tags together instead of spreading them out.
    box.w = Math.min(box.w, badgeWidth(ctx.props(box.node), ctx));
  },
  minWidth: (node, ctx) => Math.min(140, badgeWidth(ctx.props(node), ctx)),
  paint(box, ctx) {
    const p = ctx.props(box.node);
    const tone = p.oneOf("tone", BADGE_TONES, "accent");
    // Layout already sized the box to the label.
    paintPill(ctx, box, p.text(), toneColor(ctx.theme, tone), p.oneOf("variant", PILL_VARIANTS, "soft"), badgeLead(p));
  },
};

/** What starts a badge: its icon, else the status dot, unless dot=false. */
function badgeLead(p: PropReader): "dot" | IconName | null {
  const icon = p.str("icon");
  if (isIconName(icon)) return icon;
  return p.bool("dot", true) ? "dot" : null;
}

function badgeWidth(p: PropReader, ctx: LayoutContext): number {
  return pillWidth(ctx, p.text(), badgeLead(p));
}

const ICON_SIZES = { sm: 16, md: 20, lg: 28 } as const;
const ICON_SIZE_NAMES = ["sm", "md", "lg"] as const;

export const icon: ComponentDef = {
  type: "icon",
  category: "content",
  description: "A small symbol on its own, like a status mark or a weather sign. To start a line of text or a list row with one, use icon= on text or list-item instead.",
  props: {
    name: { type: "string", required: true, description: `Which icon: ${ICON_NAMES.join(", ")}. A few common other names (cup, stopwatch, plant-2) work too.` },
    tone: toneProp,
    size: { type: "enum", values: ICON_SIZE_NAMES, default: "md", description: "sm, md or lg." },
    label: { type: "string", description: "What the icon means, read by screen readers, when nothing beside it says so, e.g. label=\"Sunny\". Leave it out for decoration." },
  },
  example: `icon name=sun tone=warn size=lg
icon name=check-circle tone=good`,
  check: (props) => iconProblems(props.name, "name"),
  semantics(box, ctx) {
    // An icon decorates unless it's given a meaning of its own.
    const label = ctx.props(box.node).str("label");
    return label ? { role: "img", name: label } : false;
  },
  layout(box, ctx) {
    box.h = ICON_SIZES[ctx.props(box.node).oneOf("size", ICON_SIZE_NAMES, "md")];
    // As wide as it's drawn (at its box's left), so a tip= points at it and hovering beside it shows nothing.
    box.w = Math.min(box.w, box.h);
  },
  minWidth: (node, ctx) => ICON_SIZES[ctx.props(node).oneOf("size", ICON_SIZE_NAMES, "md")],
  paint(box, ctx) {
    const p = ctx.props(box.node);
    const name = p.str("name");
    if (!isIconName(name)) return;
    drawIcon(ctx.g, name, box.x, box.y, box.h, toneColor(ctx.theme, p.oneOf("tone", TONES, "default")));
  },
};

const AVATAR_SIZES = { sm: 28, md: 40, lg: 56 } as const;
const AVATAR_SIZE_NAMES = ["sm", "md", "lg"] as const;
const AVATAR_TONES = ["accent", "good", "warn", "bad", "muted"] as const;

/** Up to two initials: the first letters of the first and last words. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "?";
  const first = [...words[0]!][0] ?? "";
  const last = words.length > 1 ? [...words[words.length - 1]!][0] ?? "" : "";
  return (first + last).toUpperCase();
}

/** Hues from olive to teal read as green, which a person's color never is. */
const GREEN_FROM = 60, GREEN_TO = 200;

function isGreen(color: string): boolean {
  const c = parseColor(color);
  if (!c) return false;
  const [r, g, b] = c;
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  if (!d) return false;
  const hue = 60 * (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4);
  return hue >= GREEN_FROM && hue <= GREEN_TO;
}

/** FNV-1a: the same name gets the same color on every frame, screen and visit. */
function hashOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * A person's own soft circle and the initials on it, from the theme's series
 * colors. Null where there's no color to work with: forced colors, or theme
 * colors that can't be mixed.
 */
export function personColors(theme: Theme, name: string): { fill: string; text: string } | null {
  if (isForcedColors(theme)) return null;
  const hues = seriesColors(theme).filter((color) => !isGreen(color));
  const hue = hues[hashOf(name.trim()) % hues.length];
  if (!hue) return null;
  const fill = mixColors(theme.colors.raised, hue, isDark(theme.colors.raised) ? 0.28 : 0.18);
  return fill ? { fill, text: liftUntil(hue, theme.colors.ink, [fill], SCRIM_CONTRAST) } : null;
}

export const avatar: ComponentDef = {
  type: "avatar",
  category: "content",
  description: "A person's initials in a circle, with their name and an optional detail line beside it. For a line in an activity feed (who did what, then when), put the circle alone (name=false) in a row justify=start beside rich text.",
  text: { description: "The person's name. The initials come from it.", required: true },
  props: {
    detail: { type: "string", description: "A second line under the name, like a role." },
    size: { type: "enum", values: AVATAR_SIZE_NAMES, default: "md", description: "sm, md or lg." },
    tone: { type: "enum", values: AVATAR_TONES, default: "accent", description: "Circle color role: accent, good, warn, bad or muted." },
    name: { type: "boolean", default: true, description: "Show the name beside the circle (default true)." },
  },
  example: `avatar "Ada Lovelace" detail="Trip organizer"
row justify=start align=top
  avatar "Jordan Reyes" name=false size=sm
  column gap=2
    text "**Jordan Reyes** commented on **Checkout redesign**" rich=true
    text "2h ago" style=caption tone=muted`,
  semantics(box, ctx) {
    const p = ctx.props(box.node);
    const detail = p.str("detail");
    return { role: "text", name: detail ? `${p.text()}, ${detail}` : p.text() };
  },
  layout(box, ctx) {
    const p = ctx.props(box.node);
    const d = AVATAR_SIZES[p.oneOf("size", AVATAR_SIZE_NAMES, "md")];
    const lines = p.bool("name", true) ? (p.has("detail") ? 2 : 1) : 0;
    box.h = Math.max(d, lines * Math.round(ctx.theme.text.body * 1.35));
    // As wide as it's drawn (the circle, and its name and detail when shown), so a packed row keeps
    // what's beside it close and an overlap puts a dot on it, not at the far end of the row.
    const words = lines ? 12 + Math.max(textWidth(ctx, p.text(), 600, ctx.theme.text.body), p.has("detail") ? textWidth(ctx, p.str("detail"), 400, 13) : 0) : 0;
    // A pixel spare, so a name measured a hair over a whole number isn't cut short in paint.
    box.w = Math.min(box.w, lines ? Math.ceil(d + words) + 1 : d);
  },
  minWidth(node, ctx) {
    const p = ctx.props(node);
    const d = AVATAR_SIZES[p.oneOf("size", AVATAR_SIZE_NAMES, "md")];
    return p.bool("name", true) ? d + 12 + Math.min(100, textWidth(ctx, p.text(), 600, ctx.theme.text.body)) : d;
  },
  paint(box, ctx) {
    const p = ctx.props(box.node);
    const { g, theme } = ctx;
    const d = AVATAR_SIZES[p.oneOf("size", AVATAR_SIZE_NAMES, "md")];
    // Asked for a tone, the circle is that role's; otherwise the person's own color.
    const own = p.has("tone") ? null : personColors(theme, p.text());
    const cy = box.y + box.h / 2;
    g.beginPath();
    g.arc(box.x + d / 2, cy, d / 2, 0, Math.PI * 2);
    g.fillStyle = own?.fill ?? toneColor(theme, p.oneOf("tone", AVATAR_TONES, "accent"));
    g.fill();
    g.font = ctx.font(700, Math.round(d * 0.38));
    g.fillStyle = own?.text ?? theme.colors.onAccent;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(initials(p.text()), box.x + d / 2, cy + 1);
    if (!p.bool("name", true)) return;
    const x = box.x + d + 12, maxW = Math.max(0, box.w - d - 12);
    const lh = Math.round(theme.text.body * 1.35);
    const detail = p.str("detail");
    g.textAlign = "left";
    g.font = ctx.font(600, theme.text.body);
    g.fillStyle = theme.colors.ink;
    g.fillText(fitText(g, p.text(), maxW), x, detail ? cy - lh / 2 : cy);
    if (detail) {
      g.font = ctx.font(400, 13);
      g.fillStyle = theme.colors.muted;
      g.fillText(fitText(g, detail, maxW), x, cy + lh / 2);
    }
  },
};

const CODE_SIZE = 13, CODE_LH = 20, CODE_PAD = 12;
/** The copy button: a square at the block's top right, and the header line a title takes. */
const CODE_COPY = 28, CODE_TITLE_SIZE = 12, CODE_TITLE_H = 22;

/**
 * A code element's words. Code is full of braces of its own, so {…} is worked
 * out only when it's an expression over names that exist and gives a plain
 * value ("npm i {pkg}"); any other stays as written.
 */
function codeText(p: PropReader): string {
  return splitTemplate(p.template()).map((part) => {
    if ("text" in part) return part.text;
    const asWritten = `{${part.expr}}`;
    if (checkSyntax(part.expr) !== null || identifiers(part.expr).some((n) => p.scope(n) === undefined)) return asWritten;
    const r = evaluate(part.expr, p.scope);
    return r.ok && r.value !== null && !isList(r.value) && !isRecord(r.value) ? formatValue(r.value) : asWritten;
  }).join("");
}

export const code: ComponentDef = {
  type: "code",
  category: "content",
  description: "A piece of code or a command, in a monospaced font on a tinted block.",
  text: { description: "The code, all on one line of the spec: write \\n between its lines, and \\\" for a quote. Long lines wrap.", required: true, code: true },
  props: {
    title: { type: "string", description: "A header line, e.g. a file name." },
    copy: { type: "boolean", default: false, description: "A copy button." },
  },
  example: `code "npm install sayshape"`,
  semantics(box, ctx) {
    const p = ctx.props(box.node);
    return {
      role: "code",
      name: codeText(p),
      description: p.str("title") || undefined,
      parts: p.bool("copy") ? [{ detail: "copy", role: "button" as const, name: "Copy code" }] : undefined,
    };
  },
  layout(box, ctx) {
    const p = ctx.props(box.node);
    const font = themeFont(ctx.theme, 400, CODE_SIZE, "mono");
    const title = p.str("title");
    // A title takes a header line, with the copy button at its end; with no title the button sits beside the first lines.
    const reserve = p.bool("copy") && !title ? CODE_COPY : 0;
    const lines = wrapCode(codeText(p), Math.max(20, box.w - CODE_PAD * 2 - reserve), font, ctx.measure);
    const head = title ? CODE_TITLE_H : 0;
    box.data = { lines, font, title, head };
    box.h = head + lines.length * CODE_LH + CODE_PAD * 2;
  },
  paint(box, ctx) {
    const { g, theme } = ctx;
    const p = ctx.props(box.node);
    const { lines, font, title, head } = box.data as { lines: string[]; font: string; title: string; head: number };
    ctx.roundRect(box.x, box.y, box.w, box.h, theme.radius.sm);
    fillTint(g, theme.colors.ink, 0.06);
    const copy = p.bool("copy");
    if (title) {
      g.font = ctx.font(600, CODE_TITLE_SIZE);
      g.fillStyle = theme.colors.muted;
      g.textAlign = "left";
      g.textBaseline = "middle";
      const room = box.w - CODE_PAD * 2 - (copy ? CODE_COPY : 0);
      g.fillText(fitText(g, title, Math.max(0, room)), box.x + CODE_PAD, box.y + CODE_PAD + CODE_TITLE_H / 2 - 4);
    }
    g.font = font;
    g.fillStyle = theme.colors.ink;
    g.textAlign = "left";
    g.textBaseline = "middle";
    lines.forEach((l, i) => g.fillText(l, box.x + CODE_PAD, box.y + CODE_PAD + head + CODE_LH * i + CODE_LH / 2));
    if (!copy) return;
    // A copy icon at the top right; the hit is the whole square, so it is easy to press.
    const btn = partBox(box, box.x + box.w - CODE_COPY - 4, box.y + 4, CODE_COPY, CODE_COPY);
    const hot = ctx.isHovered(box.node, "copy");
    if (hot || ctx.isFocused(box.node, "copy")) {
      ctx.roundRect(btn.x, btn.y, btn.w, btn.h, theme.radius.sm);
      if (hot) fillTint(g, theme.colors.ink, 0.08);
      if (ctx.isFocused(box.node, "copy")) { g.strokeStyle = theme.colors.focus; g.lineWidth = 2; g.stroke(); }
    }
    drawIcon(g, "copy", btn.x + (CODE_COPY - 16) / 2, btn.y + (CODE_COPY - 16) / 2, 16, hot ? theme.colors.ink : theme.colors.muted);
    ctx.addHit(btn, { detail: "copy" });
  },
  press(ctx) {
    // The host puts the text on the clipboard: a canvas can't, and a component never touches the page.
    if (ctx.target.detail !== "copy") return;
    const text = codeText(ctx.props(ctx.target.node));
    ctx.run("emit:copy:{__code}", { scope: (n) => (n === "__code" ? text : undefined) });
  },
};
