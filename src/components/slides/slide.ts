/**
 * slide: one 16:9 slide in a deck. Its quoted text is its title, which it
 * draws itself; any elements go under it.
 *
 * A slide is the first element whose height doesn't come from what's in it:
 * it's 16:9 and as wide as its space, or 3:4 where that's narrower than
 * TALL_BELOW (a phone), laid out again for that shape so its words stay large. Its title and children are laid
 * out at a fixed design size (DESIGN_W by DESIGN_H, with the theme's slide
 * tokens), then the whole slide is drawn scaled to the real width
 * (ComponentDef.childTransform), so it looks the same at every size. Short
 * content is centred under the title; tall content is scaled down to fit, to
 * MIN_FIT at the least, and past that clipped, with a warning to split it.
 */
import type { ChildTransform, ComponentDef, LayoutContext } from "../../component";
import { balanceText, ellipsize, fitLines } from "../../text";
import { isDarkTheme, type Theme } from "../../theme";
import type { Box, Rect, SayShapeNode } from "../../types";
import { statHint } from "../content";
import { coverSource, coverTheme, pageSource, paintArt, paintCover } from "../design/art";
import { closeUnits, fitTitle, tracked, TRACK } from "../design/fit";
import { HEAVY, insideTheme, photoTheme, type Look, type Mood } from "../design/looks";
import { paintLogo, paintPhoto } from "../design/picture";
import { accentWords, paintRuns, roomOf, runner, type Run } from "../design/runs";
import { composed, COMPOSED, type ComposedLayout } from "./layouts";
import { countTo, entranceOf } from "./motion";
import { slideTheme, slideTokens, stillTheme } from "./theme";

/** The size a slide is laid out at before it's scaled to its space. */
export const DESIGN_W = 960;
export const DESIGN_H = 540;
/** A slide on a phone: its design size, and the width in CSS pixels below which it's used. A deck saved as pages stays wide. */
export const TALL_W = 540, TALL_H = 720, TALL_BELOW = 440;
/** The control for moving between slides (deck.ts), in CSS pixels, and how far it sits from the slide's bottom edge. */
export const CONTROL_SIZE = 34;
export const controlOf = (h: number): { size: number; bottom: number } => ({ size: Math.min(CONTROL_SIZE, h / 6), bottom: Math.max(4, h * 0.018) });
/** The smallest tall content is scaled to before it's cut off. */
export const MIN_FIT = 0.6;
/** The sizes tried, largest first, for content too tall at full size. */
const FITS = [0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.65, MIN_FIT];

const LAYOUTS = ["title", "content", "agenda", "number", ...COMPOSED] as const;

/** The sizes that depend on a slide's shape: a wide one's, and a tall one's for a phone. */
const WIDE = {
  w: DESIGN_W, h: DESIGN_H, pad: 48,
  /** An opening title's sizes, largest first, the size it takes more than two lines from, how many, and how wide it runs (leaving the art its side). */
  cover: [104, 92, 80, 70, 60, 52], more: 80, lines: 3, coverW: 740,
  /** Smaller over a photo, so the photo is seen. */
  coverPhoto: [72, 64, 56, 48, 42],
  heading: 2,
};
const TALL: typeof WIDE = {
  w: TALL_W, h: TALL_H, pad: 36,
  cover: [92, 82, 74, 66, 58, 50, 44, 38], more: 92, lines: 5, coverW: 468,
  coverPhoto: [64, 56, 50, 44, 38],
  heading: 4,
};
/** A big number's sizes, largest first: the first that fits across the slide wins. */
const FIGURE_SIZES = [236, 210, 186, 164, 144, 136, 126, 118, 110, 102, 96, 84, 72, 62, 54];
/** The largest a big number gets with elements under it. */
const FIGURE_WITH_CONTENT = 144;
/** The most titles an agenda slide lists; the rest are counted in a last line. */
export const MAX_AGENDA = 6;
/** Where an agenda's titles start, past their numbers. */
const AGENDA_INDENT = 56;
/** How tall a host's logo is on the opening slide. */
const LOGO_H = 46;
type SlideLayout = (typeof LAYOUTS)[number];

/** Where a slide sits in its deck, set by the deck before it lays the slide out. */
export interface SlidePlace {
  index: number;
  count: number;
  numbers: boolean;
  /** What the corner says, e.g. "2 / 5" or "Appendix 1 / 2" (appendix slides aren't counted with the rest). */
  label?: string;
  /** The deck's footer=, drawn small in the bottom left of every slide. */
  footer?: string;
  /** How far through the deck this slide is (0..1), when the deck has progress=true. */
  progress?: number;
  /** The deck's main slides' titles, for a slide with layout=agenda. */
  agenda?: string[];
  /** Narrow enough for a tall slide. */
  tall?: boolean;
  /** The deck's look (mood= and variant=), for its opening slides and its section slides. */
  look?: Look;
  section?: Look;
  mood?: Mood;
  /** motion=none on the deck: nothing on its slides moves. */
  still?: boolean;
}
export const placeOf = new WeakMap<SayShapeNode, SlidePlace>();
/** How much of a slide is still covered while it fades in (0..1), set by its deck each frame. */
export const fadeOf = new WeakMap<SayShapeNode, number>();
/** How far a slide still has to come as it's pushed in (0..1, negative from the left), set by its deck each frame. */
export const pushOf = new WeakMap<SayShapeNode, number>();
/** How far it comes, in design pixels: a nudge in the direction people are going, not a trip across the screen. */
const PUSH = 56;
/** The color a slide's background mostly is, for its deck to put under the next one as it comes in. */
export const backOf = new WeakMap<SayShapeNode, string>();

export interface SlideData {
  [key: string]: unknown;
  layout: SlideLayout;
  /** Its design size and margin. */
  w: number; h: number; pad: number;
  /** What a composed layout (split, compare, steps, quote) draws itself: its words, hairlines and colored panel. */
  runs: Run[]; rules: Rect[]; panel: Rect | null;
  /** A photo's place, and its address. */
  photo: { src: string; at: Rect } | null;
  /** Where the bottom line's right end is, and whether that line is on color. */
  footRight: number; footOn: "card" | "cover" | "split";
  avoid: Rect[]; initial: string; said: string[];
  /** Its parts' turns as it comes in: each hairline's, the panel's, and how many there are. */
  ruleTurns: number[]; panelTurn: number; turns: number;
  /** Whether a mood's art sits quietly in its corner. */
  corner: boolean;
  /** Screen pixels per design pixel. */
  scale: number;
  /** How much the children are shrunk to fit (1 when they fit). */
  fit: number;
  /** The title as drawn, in design pixels from the slide's top left. */
  title: { lines: string[]; font: string; size: number; lineHeight: number; top: number; track: number };
  /** layout=number: the big number and its change, with their middles from the slide's top. */
  figure?: { text: string; font: string; size: number; middle: number; change: string; changeFont: string; changeMiddle: number };
  /** Where the eyebrow, title and subtitle start together, and the lines above and below the title. */
  headTop: number;
  eyebrow: { text: string; font: string; height: number };
  subtitle: { lines: string[]; font: string; lineHeight: number; top: number };
  /** An agenda's rows as drawn, under the title, and how tall each is. */
  agenda: { rows: string[]; font: string; rowHeight: number; top: number };
  /** The bottom line as drawn: the slide's number, and the deck's footer cut to the room beside it. */
  foot: { label: string; footer: string };
  /** Where what's on the slide stops being drawn, from the slide's top: above the bottom line, so nothing runs over the footer. */
  clipBottom: number;
  /** The children's transform from where they were laid out to the screen. */
  transform: ChildTransform;
  /** The children's height as laid out, and the room they had under the title, in design pixels. */
  content: number;
  room: number;
  clipped: boolean;
  place: SlidePlace | undefined;
}

export const dataOf = (b: Box): SlideData | undefined => b.data as SlideData | undefined;

/** The stats a slide gave hints to at its last layout, to take them back before the next. */
const hinted = new WeakMap<SayShapeNode, SayShapeNode[]>();

/**
 * Stats side by side read as one row of figures: the same size, on the same
 * line. Each stat sizes itself to its own value and label, so a long value or
 * a two-line label leaves it out of step. This finds the stats in each row or
 * grid and tells them all to use the smallest figure size and the tallest
 * label among them (statHint). True when a hint changed, so the slide lays
 * out again.
 */
function alignStats(slide: Box): boolean {
  let changed = false;
  const mine = hinted.get(slide.node) ?? [];
  const gather = (b: Box, into: Box[], depth: number) => {
    for (const c of b.children) {
      if (c.node.type === "stat") into.push(c);
      // Through a card or column around a stat, not into another row's stats.
      else if (depth < 2 && c.node.type !== "grid" && c.node.type !== "row") gather(c, into, depth + 1);
    }
  };
  const visit = (b: Box) => {
    if (b.node.type === "grid" || b.node.type === "row") {
      const stats: Box[] = [];
      gather(b, stats, 0);
      const sized = stats.map((s) => s.data as { size?: number; label?: string[] } | undefined).filter((d) => typeof d?.size === "number");
      if (stats.length > 1 && sized.length === stats.length) {
        const size = Math.min(...sized.map((d) => d!.size!));
        const labelLines = Math.max(...sized.map((d) => d!.label?.length ?? 0));
        if (sized.some((d) => d!.size !== size || (d!.label?.length ?? 0) !== labelLines)) {
          for (const s of stats) {
            const had = statHint.get(s.node);
            if (had?.size !== size || had?.labelLines !== labelLines) changed = true;
            statHint.set(s.node, { size, labelLines });
            if (!mine.includes(s.node)) mine.push(s.node);
          }
        }
      }
    }
    b.children.forEach(visit);
  };
  slide.children.forEach(visit);
  hinted.set(slide.node, mine);
  return changed;
}

/** Lists and tables sit straight on the slide, not in a box of their own (a card's keep the card's). */
function unbox(b: Box): void {
  for (const c of b.children) {
    if (c.node.type === "list" || c.node.type === "table") c.data = { ...c.data, embeddedInCard: true };
    else if (c.node.type !== "card") unbox(c);
  }
}

/** Which theme a slide's words and elements take: a cover's, a photo's, or the plain slide's. */
function themeOf(theme: Theme, node: SayShapeNode): Theme {
  const place = placeOf.get(node), layout = node.props.layout;
  const t = slideTheme(theme, place?.tall ? "tall" : layout === "split" ? "side" : "wide");
  const opens = layout === "title" || layout === "section";
  const out = node.props.photo && (opens || layout === "quote") ? photoTheme(t)
    : opens ? coverTheme(t, (layout === "title" ? place?.look : place?.section)?.[1] ?? (layout === "title" ? "full" : "deep"))
    : insideTheme(t, place?.mood, layout, place?.index ?? 0);
  return place?.still ? stillTheme(out) : out;
}

function layoutChildren(box: Box, ctx: LayoutContext, x: number, y: number, w: number, gap: number): number {
  let at = y;
  const kids = ctx.visibleChildren(box.node);
  kids.forEach((k, i) => {
    const kb = ctx.layout(k, x, at, w);
    box.children.push(kb);
    at += kb.h + (i < kids.length - 1 ? gap : 0);
  });
  return kids.length ? at - y : 0;
}

/** A slide's plain background: two shades of its color, corner to corner. */
function washOf(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, from: string, to: string): void {
  const wash = g.createLinearGradient(x, y + h, x + w, y);
  wash.addColorStop(0, from);
  wash.addColorStop(1, to);
  g.fillStyle = wash;
  g.fillRect(x, y, w, h);
}
/** Lines of about the same length, so no word is left alone on the last; cut off past `most`. */
function evenLines(text: string, width: number, font: string, ctx: LayoutContext, most: number): string[] {
  const even = balanceText(text, width, font, ctx.measure);
  return even.length > most ? fitLines(text, width, font, ctx.measure, most) : even;
}

export const slide: ComponentDef = {
  type: "slide",
  category: "layout",
  description: "One 16:9 slide in a deck, with its title drawn large at the top and the slide's content under it: keep each to one idea, and write the title as the point it makes, not a label. What doesn't fit is shrunk, then cut off, and a table or list shows about five rows, so show the top few with take() and sort(), a total or a chart in place of every row; write money one way through the deck, and a stat's change= as a short signed figure such as change=\"+1.4 h\", with good=down where lower is better (costs, reply time).",
  text: { description: "The slide's title, e.g. Three numbers that sum up the quarter." },
  props: {
    layout: { type: "enum", values: LAYOUTS, default: "content", description: "title for the opening slide (a large title with its children under it, centred on the slide), content for the rest (title at the top, children below), agenda for a slide that lists the other slides' titles by itself, number for one big number (value=) that fills the slide, with the title saying what it is, split for words on the left with a chart or a photo filling the right, compare for before= and after=, steps for numbered points=, section for a full-color break before a new part, quote for a person's words (the title) with who said them in subtitle=." },
    before: { type: "string", description: "layout=compare: the old value, then a semicolon and what it is, e.g. before=\"9 h; First reply in June\"." },
    after: { type: "string", description: "layout=compare: the new one, drawn largest, e.g. after=\"3 h; First reply in September\"." },
    points: { type: "string", description: "layout=steps: up to 6 points separated by semicolons, each with an optional | and a date or detail, e.g. points=\"Hire two in support | November; Open the Denver warehouse | December\"." },
    photo: { type: "string", description: "A picture's address: behind the words of a title, section or quote slide, or beside those of a split one." },
    value: { type: "string", description: "layout=number: the number, as people write it, e.g. value=\"$4.82M\"." },
    change: { type: "string", description: "layout=number: how much it moved, e.g. change=\"+18%\"." },
    eyebrow: { type: "string", description: "A few words above the title, in the accent color, e.g. eyebrow=\"Q3 2026\" or the section's name." },
    subtitle: { type: "string", description: "A quieter line under the title, e.g. subtitle=\"Prepared for the board\"." },
    appendix: { type: "boolean", default: false, description: "true for a backup slide after the main ones: it's left out of the slide count and the agenda, and numbered as Appendix." },
  },
  children: "any",
  parents: ["deck"],
  example: `slide "What we do next"
  list
    list-item "Hire two in support"
    list-item "Open the Denver office"`,
  theme: themeOf,
  layout(box, ctx) {
    const p = ctx.props(box.node);
    const t = ctx.theme;
    const k = slideTokens(t);
    const layout = p.oneOf("layout", LAYOUTS, "content");
    const place = placeOf.get(box.node);
    const tall = !!place?.tall, S = tall ? TALL : WIDE;
    const W = S.w, H = S.h, pad = S.pad;
    const scale = box.w / W;
    box.h = box.w * (H / W);
    const width = W - pad * 2;
    const cover = layout === "title" || layout === "section";
    const text = p.text().trim();
    const photo = p.str("photo").trim();
    if (photo && !cover && layout !== "quote" && layout !== "split") ctx.warn?.(`slide "${text}" on line ${box.node.line} has a photo, which layout=${layout} doesn't show: use title, section, quote or split`);
    const kids = ctx.visibleChildren(box.node).length > 0;
    const heavy = place?.mood ? HEAVY[place.mood] : 700;
    // Split, compare, steps and quote place their own words; the rest share the title at the top.
    const made = (COMPOSED as readonly string[]).includes(layout) && layout !== "section"
      ? composed(layout as ComposedLayout, { p, ctx, W, H, pad, tall, title: text, photo, kids, line: box.node.line, heavy }) : null;
    const value = layout === "number" && p.has("value") ? closeUnits(p.str("value").trim()) : "";
    const opening = cover && text ? fitTitle(text, S.coverW, photo ? S.coverPhoto : S.cover, photo ? S.coverPhoto[0]! : S.more, t.font.family, ctx.measure, S.lines, heavy) : null;
    const size = opening?.size ?? (value ? t.text.title : k.heading.slide);
    const font = `${heavy} ${size}px ${t.font.family}`;
    const lineHeight = Math.round(size * (cover ? 1.02 : 1.15));
    const lines = made ? [] : opening?.lines ?? (text ? evenLines(text, width, font, ctx, S.heading) : []);
    const titleOnlyH = lines.length * lineHeight;
    const gap = t.space.lg;
    const eyebrowText = !made && p.has("eyebrow") ? ellipsize(p.str("eyebrow").trim(), width, `600 ${t.text.caption}px ${t.font.family}`, ctx.measure) : "";
    // The big number under the title, with its change below it; the subtitle comes after them.
    const hasKids = kids;
    const figureSizes = hasKids ? FIGURE_SIZES.filter((s) => s <= FIGURE_WITH_CONTENT) : FIGURE_SIZES;
    const figureSize = figureSizes.find((s) => ctx.measure.width(value, `${heavy} ${s}px ${t.font.family}`) <= width) ?? figureSizes[figureSizes.length - 1]!;
    const figureFont = `${heavy} ${figureSize}px ${t.font.family}`;
    const figureH = value ? Math.round(figureSize * 1.12) : 0;
    const changeFont = `700 ${k.heading.slide}px ${t.font.family}`;
    const changeText = value && p.has("change") ? ellipsize(p.str("change").trim(), width, changeFont, ctx.measure) : "";
    const changeH = changeText ? Math.round(k.heading.slide * 1.25) : 0;
    const eyebrow = { text: eyebrowText, font: `600 ${t.text.caption}px ${t.font.family}`, height: eyebrowText ? Math.round(t.text.caption * 1.4) + t.space.xs : 0 };
    const subFont = `400 ${t.text.lead}px ${t.font.family}`;
    const subLines = !made && p.has("subtitle") && p.str("subtitle").trim() ? evenLines(p.str("subtitle").trim(), width, subFont, ctx, tall ? 3 : 2) : [];
    const subLH = Math.round(t.text.lead * 1.35);
    const subH = subLines.length ? t.space.sm + subLines.length * subLH : 0;
    // The eyebrow, title and subtitle together: everything below treats them as the title.
    const headH = eyebrow.height + titleOnlyH + subH;
    // Alone on its slide, the number sits in the middle of the room under the title.
    const figureGap = !value ? 0 : hasKids ? t.space.sm : Math.max(0, (H - pad * 2 - headH - figureH - changeH) / 2 - t.space.sm);
    const titleH = headH + figureGap + figureH + changeH;
    const afterTitle = titleH ? (cover ? t.space.md : gap) : 0;
    // An agenda's rows are drawn by the slide under its title, and anything written under it comes after them.
    const agendaFont = `600 ${tall ? t.text.body : t.text.lead}px ${t.font.family}`;
    const rowHeight = Math.round(t.text.lead * (tall ? 2.6 : 2.05));
    const titles = layout === "agenda" ? place?.agenda ?? [] : [];
    const listed = titles.length > MAX_AGENDA ? titles.slice(0, MAX_AGENDA - 1) : titles;
    // Each row's number is drawn apart, in the accent.
    const rows = listed.map((s) => (tall ? fitLines(s, width - AGENDA_INDENT, agendaFont, ctx.measure, 2).join("\n") : ellipsize(s, width - AGENDA_INDENT, agendaFont, ctx.measure)));
    if (titles.length > listed.length) rows.push(`and ${titles.length - listed.length} more`);
    const agendaH = rows.length * rowHeight;
    // The bottom line: the footer gets what the number, and a host's logo, leave it.
    const footFont = `500 ${t.text.caption}px ${t.font.family}`;
    const label = place?.numbers ? place.label ?? `${place.index + 1} / ${place.count}` : "";
    const beside = (label ? ctx.measure.width(label, footFont) + t.space.md : 0) + (t.deck?.logo && layout !== "title" ? W / 5 + t.space.sm : 0);
    const foot = { label, footer: place?.footer ? ellipsize(place.footer, Math.max(0, (made?.footRight ?? W - pad) - pad - beside), footFont, ctx.measure) : "" };

    // Laid out at design size where the content starts under the title. Centring and
    // shrinking to fit go in the transform, never by moving boxes: elements keep
    // positions of their own in box.data (a list's dividers), which moving wouldn't update.
    const content0 = made?.content;
    const x0 = box.x + (content0?.x ?? pad), across = content0?.w ?? width;
    const agendaTop = pad + titleH + afterTitle;
    const top = content0?.y ?? agendaTop + (agendaH ? agendaH + gap : 0);
    // Last time's hints go first: the values may have changed since.
    for (const n of hinted.get(box.node) ?? []) statHint.delete(n);
    hinted.delete(box.node);
    // At a smaller size the content is laid out that much wider, so it still fills the slide
    // across: a grid gets another column, where shrinking alone would leave empty margins.
    const lay = (f: number): number => {
      const once = () => { box.children.length = 0; const h = layoutChildren(box, ctx, x0, box.y + top, across / f, gap); unbox(box); return h; };
      const h = once();
      return alignStats(box) ? once() : h;
    };
    let content = lay(1);
    const usable = H - pad * 2;
    const room = content0?.h ?? Math.max(0, H - pad - top);
    let titleTop = pad, shiftY = 0, fit = 1;
    const offX = 0;
    if (!(cover && titleH + afterTitle + content <= usable) && content > room) {
      fit = MIN_FIT;
      let found = false;
      for (const f of FITS) {
        const h = lay(f);
        if (h * f <= room + 0.5) { fit = f; content = h; found = true; break; }
      }
      if (!found) content = lay(MIN_FIT);
    }
    if (cover && titleH + afterTitle + content <= usable) {
      // The opening slide: title and what's under it together.
      // They sit at the bottom left, clear of the art, just above the bottom line.
      const all = titleH + (content ? afterTitle + content : 0), control = controlOf(box.h);
      // Clear of the control for moving between slides, which shows over the slide's bottom.
      const clear = (place?.count ?? 1) > 1 ? (control.size + control.bottom) / scale + t.space.sm - pad : 0;
      titleTop = pad + usable - all - Math.min(Math.max(t.space.sm, clear), Math.max(t.space.sm, usable - all));
      shiftY = titleTop - pad;
    } else if (content <= room) shiftY = cover || agendaH ? 0 : (room - content) / 2;
    const clipped = content * fit > room + 0.5;
    if (clipped) {
      const name = text ? `"${text}"` : "without a title";
      ctx.warn?.(`slide ${name} on line ${box.node.line} has too much on it to fit, even at ${Math.round(MIN_FIT * 100)}% size, so its bottom is cut off. Split it into two slides`);
    }
    // Design point (as laid out) to screen: shrink to fit about the content's top left
    // (centred across), move down to centre it, then scale the slide about its top left.
    const cy0 = box.y + top;
    const transform: ChildTransform = {
      scale: scale * fit,
      dx: box.x + scale * (x0 + offX - fit * x0 - box.x),
      dy: box.y + scale * (cy0 + shiftY - fit * cy0 - box.y),
    };
    const data: SlideData = {
      layout, w: W, h: H, pad, scale, fit, transform, content, room, clipped, place,
      runs: made?.runs ?? [], rules: made?.rules ?? [], panel: made?.panel ?? null,
      photo: !photo ? null : cover || layout === "quote" ? { src: photo, at: { x: 0, y: 0, w: W, h: H } } : made?.photo ? { src: photo, at: made.photo } : null,
      footRight: made?.footRight ?? W - pad, footOn: made?.footOn ?? "card", said: made?.said ?? [],
      ruleTurns: made?.ruleTurns ?? [], panelTurn: made?.panelTurn ?? 0, turns: 1, corner: false, avoid: [], initial: ([...text][0] ?? "").toUpperCase(),
      title: { lines, font, size, lineHeight, top: titleTop + eyebrow.height, track: size >= 40 ? size * (cover ? TRACK : -0.02) : 0 },
      headTop: titleTop,
      eyebrow,
      subtitle: { lines: subLines, font: subFont, lineHeight: subLH, top: titleTop + eyebrow.height + titleOnlyH + figureGap + figureH + changeH + t.space.sm },
      agenda: { rows, font: agendaFont, rowHeight, top: agendaTop },
      foot,
      clipBottom: (H - pad) * scale,
    };
    if (value) {
      const at = titleTop + eyebrow.height + titleOnlyH + figureGap;
      data.figure = {
        text: ellipsize(value, width, figureFont, ctx.measure), font: figureFont, size: figureSize, middle: at + figureH / 2,
        change: changeText, changeFont, changeMiddle: at + figureH + changeH / 2,
      };
    }
    if (cover) {
      // Where the words are, for art that keeps clear of them.
      const said: Run[] = [];
      runner(said, t.font.family)(lines, heavy, size, lineHeight / size, data.title.top, pad, { tight: true });
      data.avoid = said.map((run) => roomOf(run, t.space.md, ctx.measure));
      const under = titleTop + eyebrow.height + titleOnlyH;
      data.avoid.push({ x: 0, y: under, w: W * 0.6, h: H - under });
      if (eyebrow.height) data.avoid.push({ x: 0, y: titleTop - t.space.sm, w: W * 0.5, h: eyebrow.height + t.space.sm });
      if (t.deck?.logo && layout === "title") data.avoid.push({ x: 0, y: 0, w: W * 0.4, h: pad + LOGO_H + t.space.sm });
    }
    const agendaTurns = data.agenda.rows.length;
    data.turns = 1 + Math.max(lines.length + 1, value ? 4 : 0, agendaTurns, data.panelTurn + 1, ...data.runs.map((run) => (run.turn ?? 0) + (run.each ? run.lines.length - 1 : 0)));
    // A mood's art goes only where the slide's own words are all there is: never behind a chart, a table or a list.
    data.corner = !!place?.mood && !kids && !photo && (layout === "number" || layout === "quote" || layout === "steps" || layout === "agenda");
    if (data.corner) {
      const m = ctx.measure, edge = t.space.md;
      const own: Run[] = [], put = runner(own, t.font.family);
      put(lines, heavy, size, lineHeight / size, data.title.top, pad);
      if (data.figure) put([data.figure.text], heavy, figureSize, 1, data.figure.middle - figureSize / 2, pad, { tight: true });
      data.avoid = [...own, ...data.runs].map((run) => roomOf(run, edge, m));
      const first = data.rules[0]?.y ?? (agendaTurns ? agendaTop : null);
      if (first !== null) data.avoid.push({ x: 0, y: first - edge / 2, w: W, h: H - first });
    }
    box.data = data;
  },
  childTransform: (box) => {
    const d = dataOf(box), push = pushOf.get(box.node) ?? 0;
    return d ? (push ? { ...d.transform, dx: d.transform.dx + push * PUSH * d.scale } : d.transform) : null;
  },
  clipChildren: (box) => ({ x: box.x, y: box.y, w: box.w, h: dataOf(box)?.clipBottom ?? box.h }),
  semantics(box, ctx) {
    const d = dataOf(box);
    const name = ctx.text(box.node) || undefined;
    const p = ctx.props(box.node);
    // The lines the slide draws itself are read with it: they have no element of their own.
    const said = [
      d?.place ? `Slide ${d.place.label ? d.place.label.replace(" / ", " of ") : `${d.place.index + 1} of ${d.place.count}`}` : "",
      p.has("eyebrow") ? p.str("eyebrow").trim() : "",
      d?.figure ? [d.figure.text, d.figure.change].filter(Boolean).join(", ") : "",
      p.has("subtitle") && !d?.said.length ? p.str("subtitle").trim() : "",
      ...(d?.agenda.rows ?? []).map((row) => row.replace("\n", " ")),
      ...(d?.said ?? []),
    ].filter(Boolean).join(". ");
    return { role: "group", roleDescription: "slide", ...(name ? { name } : {}), ...(said ? { description: said } : {}) };
  },
  paint(box, ctx) {
    const d = dataOf(box);
    if (!d) return;
    const { g, theme } = ctx;
    const c = theme.colors;
    const { w: W, h: H, pad } = d;
    const s = d.scale;
    const push = pushOf.get(box.node) ?? 0;
    const into = entranceOf(box, ctx, d.place?.mood, d.turns, !!d.place?.still);
    /** Draw something whose turn this is, on its way to its place. */
    const come = (turn: number, draw: () => void) => {
      if (into.done) { draw(); return; }
      const a = into.words(turn);
      if (a.alpha <= 0) return;
      g.save();
      g.globalAlpha *= a.alpha;
      g.translate(a.dx, a.dy);
      draw();
      g.restore();
    };
    g.save();
    // Drawn at design size, scaled about the slide's top left like its children.
    g.transform(s, 0, 0, s, box.x * (1 - s), box.y * (1 - s));
    // A host saving slides as pages (theme.deck.square) gets them without the rounded frame.
    const square = theme.deck?.square === true;
    if (square) { g.beginPath(); g.rect(box.x, box.y, d.w, d.h); }
    else ctx.roundRect(box.x, box.y, d.w, d.h, theme.radius.lg);
    g.fillStyle = c.raised;
    g.fill();
    const opening = coverSource(theme), page = pageSource(theme);
    backOf.set(box.node, opening?.cover.mid ?? c.raised);
    // Under any panel or photo, which run to the slide's edge.
    if (!square && !opening && !page) {
      g.lineWidth = 1 / s;
      g.strokeStyle = c.line;
      g.stroke();
    }
    const shot = d.photo ? ctx.image(d.photo.src) : null, picture = shot?.status === "ready" ? shot.image : undefined;
    // Panels and photos on a plain slide are painted, and their words written, in the cover's colors.
    const over = opening ? theme : d.photo ? photoTheme(theme) : coverTheme(theme), full = opening ?? coverSource(over);
    g.save();
    g.clip();
    const at = d.photo?.at;
    const place = d.place;
    if (opening && !(picture && at)) {
      // A quote has plain color behind it: its words are the picture.
      const look = d.layout === "title" ? place?.look : place?.section;
      if (d.layout === "quote" && !place?.mood) { g.fillStyle = opening.cover.mid; g.fillRect(box.x, box.y, W, H); }
      else if (d.layout !== "title" && d.layout !== "section") washOf(g, box.x, box.y, W, H, opening.cover.mid, opening.cover.bright);
      else paintCover(g, box.x, box.y, W, H, opening.cover, opening.art, look?.[0] ?? "flow", { avoid: d.avoid.map((a) => ({ ...a, x: a.x + box.x, y: a.y + box.y })), initial: d.initial, family: theme.font.family, t: into.at(0) });
    } else if (page) washOf(g, box.x, box.y, W, H, page.cover.deep, page.to);
    // Bold's plain slides get theirs in the colors a pale or deep cover would.
    const quiet = opening ?? page ?? (d.corner ? coverSource(coverTheme(theme, isDarkTheme(theme) ? "deep" : "pale")) : undefined);
    if (d.corner && quiet) {
      paintArt(g, box.x, box.y, W, H, quiet.cover, quiet.art, place?.look?.[0] ?? "flow", { corner: true, avoid: d.avoid.map((a) => ({ ...a, x: a.x + box.x, y: a.y + box.y })), t: into.at(1) });
    }
    if (d.panel && full) {
      // It slides in from the edge it sits against.
      const wait = 1 - into.at(d.panelTurn), tall = d.panel.w === W;
      const r = { ...d.panel, x: d.panel.x + box.x + (tall ? 0 : wait * d.panel.w), y: d.panel.y + box.y + (tall ? wait * d.panel.h : 0) };
      const shade = g.createLinearGradient(r.x, r.y + r.h, r.x + r.w, r.y);
      shade.addColorStop(0, full.cover.mid);
      shade.addColorStop(1, full.cover.bright);
      g.fillStyle = shade;
      g.fillRect(r.x, r.y, r.w, r.h);
    }
    if (at && full) {
      const r = { ...at, x: at.x + box.x, y: at.y + box.y };
      g.beginPath();
      g.rect(r.x, r.y, r.w, r.h);
      g.clip();
      const whole = d.layout !== "split", first = d.layout === "quote" ? Math.min(...d.runs.map((n) => n.y - n.lh / 2)) : d.headTop;
      if (picture) paintPhoto(g, picture, r, full.cover, full.art.main, whole ? box.y + first : null, false);
      else if (!whole) paintCover(g, r.x, r.y, r.w, r.h, full.cover, full.art, place?.look?.[0] ?? "flow", { panel: true, initial: d.initial, family: theme.font.family });
    }
    g.restore();
    if (square) { g.beginPath(); g.rect(box.x, box.y, W, H); }
    else ctx.roundRect(box.x, box.y, W, H, theme.radius.lg);
    const t = d.title;
    if (place?.progress !== undefined) {
      // How far through the deck, along the bottom edge, inside the frame's corners.
      g.save();
      if (square) { g.beginPath(); g.rect(box.x, box.y, d.w, d.h); }
      else ctx.roundRect(box.x, box.y, d.w, d.h, theme.radius.lg);
      g.clip();
      g.fillStyle = c.accent;
      g.fillRect(box.x, box.y + H - theme.space.xs, W * Math.min(1, Math.max(0, place.progress)), theme.space.xs);
      g.restore();
    }
    // Everything but the background comes in with the push.
    g.save();
    g.translate(push * PUSH, 0);
    g.textAlign = "left";
    g.textBaseline = "middle";
    if (d.eyebrow.text) come(0, () => {
      g.fillStyle = c.accent;
      g.font = d.eyebrow.font;
      g.fillText(d.eyebrow.text, box.x + pad, box.y + d.headTop + (d.eyebrow.height - theme.space.xs) / 2);
    });
    t.lines.forEach((line, i) => come(i, () => {
      g.fillStyle = c.ink;
      g.font = t.font;
      tracked(g, t.track, () => g.fillText(line, box.x + pad, box.y + t.top + t.lineHeight * (i + 0.5)));
    }));
    const n = d.figure;
    if (n) {
      // Counts up in place, already at its finished size.
      come(1, () => {
        g.fillStyle = c.ink;
        g.font = n.font;
        // Set a hair left, so the figure's own side space doesn't make it look indented under the title.
        tracked(g, n.size * TRACK, () => g.fillText(countTo(n.text, into.long(1)), box.x + pad - n.size * 0.03, box.y + n.middle + n.size * 0.04));
      });
      if (n.change) come(3, () => {
        g.font = n.changeFont;
        g.fillStyle = accentWords(theme);
        g.fillText(n.change, box.x + pad, box.y + n.changeMiddle);
      });
    }
    if (d.subtitle.lines.length) come(n ? 4 : t.lines.length, () => {
      g.fillStyle = c.muted;
      g.font = d.subtitle.font;
      d.subtitle.lines.forEach((line, i) => g.fillText(line, box.x + pad, box.y + d.subtitle.top + d.subtitle.lineHeight * (i + 0.5)));
    });
    d.agenda.rows.forEach((row, i) => come(i + 1, () => {
      const y = box.y + d.agenda.top + d.agenda.rowHeight * (i + 0.5), more = d.place?.agenda && d.place.agenda.length > d.agenda.rows.length && i === d.agenda.rows.length - 1;
      g.font = d.agenda.font;
      if (!more) {
        g.fillStyle = accentWords(theme);
        g.fillText(String(i + 1), box.x + pad, y);
      }
      g.fillStyle = more ? c.muted : c.ink;
      const parts = row.split("\n"), lh = theme.text.body * 1.2;
      parts.forEach((part, k) => g.fillText(part, box.x + pad + AGENDA_INDENT, y + (k - (parts.length - 1) / 2) * lh));
      g.fillStyle = c.line;
      g.fillRect(box.x + pad, box.y + d.agenda.top + d.agenda.rowHeight * i - 0.5, W - pad * 2, 1);
    }));
    d.rules.forEach((r, i) => come(d.ruleTurns[i] ?? 0, () => { g.fillStyle = c.line; g.fillRect(box.x + r.x, box.y + r.y, r.w, r.h); }));
    paintRuns(g, box.x, box.y, d.runs, theme, over, into.done ? undefined : into.words);
    g.restore();
    // The bottom line: the host's logo and the deck's footer on the left, the slide's number on the right.
    const baseY = box.y + H - pad / 2;
    let leftX = box.x + pad;
    const logo = theme.deck?.logo ? ctx.image(theme.deck.logo) : null;
    if (logo?.status === "ready" && logo.image) {
      // Large at the top of the opening slide, small in the corner of the rest; on a patch where it wouldn't show.
      const first = d.layout === "title", h = first ? LOGO_H : Math.round(pad * (opening || d.footOn === "cover" ? 0.58 : 0.5));
      const behind = picture && at && d.layout !== "split" ? null : opening ? opening.cover.mid : d.footOn === "cover" && full ? full.cover.mid : c.raised;
      const w = paintLogo(ctx, logo.image, { x: leftX, y: first ? box.y + pad : baseY - h / 2, h, maxW: first ? W * 0.36 : W / 5 }, behind);
      if (!first) leftX += w + theme.space.sm;
    }
    g.textBaseline = "middle";
    g.font = ctx.font(500, theme.text.caption);
    g.fillStyle = d.footOn === "cover" ? over.colors.muted : c.muted;
    if (d.foot.footer) g.fillText(d.foot.footer, leftX, baseY);
    if (d.foot.label) {
      // On a panel, it comes with the panel.
      if (d.footOn !== "card") g.globalAlpha *= into.at(d.panelTurn);
      g.textAlign = "right";
      g.fillStyle = d.footOn === "card" ? c.muted : over.colors.muted;
      g.fillText(d.foot.label, box.x + d.footRight, baseY);
    }
    g.restore();
  },
  // A slide that has just been moved to fades in: its own surface over it, clearing (the deck's transition=fade).
  paintOver(box, ctx) {
    const d = dataOf(box);
    const cover = fadeOf.get(box.node) ?? 0;
    if (!d || cover <= 0) return;
    const { g, theme } = ctx;
    const s = d.scale;
    g.save();
    g.transform(s, 0, 0, s, box.x * (1 - s), box.y * (1 - s));
    g.globalAlpha *= Math.min(1, cover);
    if (theme.deck?.square) { g.beginPath(); g.rect(box.x, box.y, d.w, d.h); }
    else ctx.roundRect(box.x, box.y, d.w, d.h, theme.radius.lg);
    g.fillStyle = theme.colors.raised;
    g.fill();
    g.restore();
  },
};
