/**
 * The slide layouts that place all their own words: split, compare, steps
 * and quote. Each gives the words, hairlines and panel to draw, and the room
 * for the slide's elements if it has any, for a wide slide or a tall one.
 */
import type { LayoutContext, PropReader } from "../../component";
import { balanceText, ellipsize, fitLines, wrapText } from "../../text";
import type { Rect } from "../../types";
import { closeUnits, fitTitle } from "../design/fit";
import { runner, type Run } from "../design/runs";

/** section is here for its name; it's laid out as an opening slide is. */
export const COMPOSED = ["split", "compare", "steps", "section", "quote"] as const;
export type ComposedLayout = (typeof COMPOSED)[number];

/** The most points a steps slide shows. */
export const MAX_STEPS = 6;

interface Frame { p: PropReader; ctx: LayoutContext; W: number; H: number; pad: number; tall: boolean; title: string; photo: string; kids: boolean; line: number;
  /** How heavy large type is: a mood's choice. */
  heavy: number }

export interface Composed {
  runs: Run[];
  rules: Rect[];
  panel: Rect | null;
  photo: Rect | null;
  /** Room for the slide's elements, or null when this layout has none. */
  content: Rect | null;
  footRight: number;
  footOn: "card" | "cover" | "split";
  /** Each hairline's turn as the slide comes in, and the panel's. */
  ruleTurns: number[]; panelTurn: number;
  /** What it says besides its title, for a screen reader. */
  said: string[];
}

const semi = (v: string): string[] => v.split(/[;\n]/).map((s) => s.trim()).filter(Boolean);

export function composed(layout: ComposedLayout, f: Frame): Composed {
  const out: Composed = { runs: [], rules: [], panel: null, photo: null, content: null, footRight: f.W - f.pad, footOn: "card", ruleTurns: [], panelTurn: 0, said: [] };
  if (layout === "split") split(f, out);
  else if (layout === "compare") compare(f, out);
  else if (layout === "steps") steps(f, out);
  else quote(f, out);
  return out;
}

/** The slide's own subtitle and eyebrow, trimmed. */
const words = (f: Frame) => ({ sub: f.p.str("subtitle").trim(), brow: f.p.str("eyebrow").trim(), family: f.ctx.theme.font.family, m: f.ctx.measure });

/** Words on the left, a chart or a photo filling the right; on a tall slide, words above it (or a photo above the words). */
function split(f: Frame, out: Composed): void {
  const { W, H, pad, tall } = f, { sub, brow, family, m } = words(f), t = f.ctx.theme;
  const put = runner(out.runs, family);
  const photo = !!f.photo && !f.kids;
  if (f.photo && f.kids) f.ctx.warn?.(`slide "${f.title}" on line ${f.line} has both elements and a photo; layout=split has room for one, so the photo isn't shown`);
  const sizes = tall ? [44, 40, 36, 32, 28] : [50, 46, 42, 38, 34, 30, 26];
  const wide = tall ? W - pad * 2 : Math.round(W * 0.35);
  const side = pad + wide + 44;
  if (photo) {
    out.photo = tall ? { x: 0, y: 0, w: W, h: Math.round(H * 0.5) } : { x: side, y: 0, w: W - side, h: H };
    if (!tall) out.footRight = side - 32;
  }
  let y = tall && photo ? Math.round(H * 0.5) + 30 : pad - 6;
  if (brow) y += put([ellipsize(brow, wide, `600 ${t.text.caption}px ${family}`, m)], 600, t.text.caption, 1.7, y, pad, { color: "accent" });
  const title = fitTitle(f.title, wide, sizes, 999, family, m, tall ? 3 : 5, f.heavy);
  y += put(title.lines, f.heavy, title.size, 1.08, y, pad, { tight: true });
  const s = tall ? 23 : 22, font = `400 ${s}px ${family}`;
  const bottom = H - pad - (tall ? 0 : 8);
  if (sub) {
    const most = Math.max(1, Math.min(tall ? 4 : 6, Math.floor((bottom - y - 14) / (s * 1.4))));
    const lines = fitLines(sub, wide, font, m, tall && !photo ? 3 : most);
    // Beside a wide slide's chart it sits at the foot of its column, level with the chart's.
    const at = tall ? y + 12 : Math.max(y + 14, bottom - lines.length * Math.round(s * 1.4));
    put(lines, 400, s, 1.4, at, pad, { color: "muted", turn: 2 });
    if (tall) y = at + lines.length * Math.round(s * 1.4);
  }
  out.said = [brow, sub].filter(Boolean);
  if (f.kids) out.content = tall ? { x: pad, y: y + 26, w: W - pad * 2, h: Math.max(80, H - pad - y - 26) } : { x: side, y: pad, w: W - pad - side, h: H - pad * 2 };
}

/** Two values: the old one quiet, the new one large on color. */
function compare(f: Frame, out: Composed): void {
  const { W, H, pad, tall } = f, { sub, brow, family, m } = words(f), t = f.ctx.theme;
  const put = runner(out.runs, family);
  const [was = "", ...wasWhat] = semi(f.p.str("before")), [now = "", ...nowWhat] = semi(f.p.str("after"));
  if (!was || !now) f.ctx.warn?.(`slide "${f.title}" on line ${f.line} is layout=compare without ${!was && !now ? "before= and after=" : was ? "after=" : "before="}, like before="9 h; First reply in June" after="3 h; First reply in September"`);
  const panel = tall ? { x: 0, y: Math.round(H * 0.5), w: W, h: H - Math.round(H * 0.5) } : { x: Math.round(W * 0.39), y: 0, w: W - Math.round(W * 0.39), h: H };
  out.panel = panel;
  // The old value first, then the panel slides in, then the new value on it.
  out.panelTurn = 3;
  out.footOn = tall ? "cover" : "split";
  const left = tall ? W - pad * 2 : panel.x - pad - 28;
  let y = pad - 6;
  if (brow) y += put([ellipsize(brow, left, `600 ${t.text.caption}px ${family}`, m)], 600, t.text.caption, 1.7, y, pad, { color: "accent" });
  const title = fitTitle(f.title, left, tall ? [42, 38, 34, 30, 26] : [38, 35, 32, 29, 26], 999, family, m, tall ? 3 : 4, f.heavy);
  y += put(title.lines, f.heavy, title.size, 1.1, y, pad, { tight: true });
  if (sub) y += 8 + put(fitLines(sub, left, `400 21px ${family}`, m, 2), 400, 21, 1.35, y + 8, pad, { color: "muted" });
  /** A value over what it is, ending at `foot`. */
  const value = (v: string, what: string, x: number, w: number, foot: number, room: number, sizes: number[], on: Run["on"], color: Run["color"], turn: number) => {
    const said = what ? fitLines(what, w, `500 22px ${family}`, m, 2) : [];
    const below = said.length * 30;
    // The largest size whose lines, one or two, fit the room above what it is.
    let big = fitTitle(closeUnits(v), w, sizes, 60, family, m, 2, f.heavy);
    for (let i = 1; i < sizes.length && big.lines.length * big.size * 1.08 > room - below - 8; i++) big = fitTitle(closeUnits(v), w, sizes.slice(i), 60, family, m, 2, f.heavy);
    const line = big.lines.length > 1 ? 1.05 : 1;
    put(big.lines, f.heavy, big.size, line, foot - below - 8 - big.lines.length * Math.round(big.size * line), x - (on === "cover" ? big.size * 0.03 : 0), { on, color, tight: true, turn });
    put(said, 500, 22, 1.36, foot - below, x, { on, color: on === "cover" ? "ink" : "muted", turn });
  };
  const foot = H - pad - 10;
  if (tall) {
    value(was, wasWhat.join(", "), pad, left, panel.y - 26, panel.y - 26 - y - 10, [92, 80, 70, 60, 50, 42, 34, 28], "card", "muted", 1);
    value(now, nowWhat.join(", "), pad, left, foot, panel.h - pad - 10 - 24, [210, 186, 164, 144, 126, 110, 96, 82, 70, 58, 46, 36], "cover", "ink", 4);
  } else {
    value(was, wasWhat.join(", "), pad, left, foot, foot - y - 16, [128, 112, 98, 84, 72, 60, 50, 42, 34, 28], "card", "muted", 1);
    value(now, nowWhat.join(", "), panel.x + pad, panel.w - pad * 2, foot, foot - pad, [300, 264, 232, 204, 178, 156, 136, 118, 102, 88, 74, 62, 50, 40], "cover", "ink", 4);
  }
  out.said = [brow, sub, was && `Before: ${[was, ...wasWhat].join(", ")}`, now && `After: ${[now, ...nowWhat].join(", ")}`].filter(Boolean);
}

/** Numbered points down the slide, each with a hairline above it. */
function steps(f: Frame, out: Composed): void {
  const { W, H, pad, tall } = f, { sub, brow, family, m } = words(f), t = f.ctx.theme;
  const put = runner(out.runs, family), width = W - pad * 2;
  const all = semi(f.p.str("points")).map((s) => { const [what = "", when = ""] = s.split("|").map((x) => x.trim()); return { what, when }; });
  if (!all.length && !f.kids) f.ctx.warn?.(`slide "${f.title}" on line ${f.line} is layout=steps without points=, like points="Hire two in support | November; Open the Denver warehouse | December"`);
  if (all.length > MAX_STEPS) f.ctx.warn?.(`slide "${f.title}" on line ${f.line} has ${all.length} points; a slide shows ${MAX_STEPS}. Split it into two slides`);
  const list = all.slice(0, MAX_STEPS);
  let y = pad - 6;
  if (brow) y += put([ellipsize(brow, width, `600 ${t.text.caption}px ${family}`, m)], 600, t.text.caption, 1.7, y, pad, { color: "accent" });
  const title = fitTitle(f.title, width, list.length > 4 ? (tall ? [40, 36, 32, 28] : [42, 38, 34, 30]) : tall ? [50, 45, 40, 36, 32] : [58, 52, 46, 40, 36], tall ? 999 : 46, family, m, tall ? 3 : 2, f.heavy);
  y += put(title.lines, f.heavy, title.size, 1.06, y, pad, { tight: true });
  if (sub) y += 8 + put(fitLines(sub, width, `400 24px ${family}`, m, 2), 400, 24, 1.35, y + 8, pad, { color: "muted" });
  out.said = [brow, sub, ...list.map((s, i) => `${i + 1}. ${[s.what, s.when].filter(Boolean).join(", ")}`)].filter(Boolean);
  if (!list.length) { if (f.kids) out.content = { x: pad, y: y + 24, w: width, h: H - pad - y - 24 }; return; }
  const top = y + (list.length > 4 ? 16 : 26), h = Math.min(tall ? 170 : 128, (H - pad - 6 - top) / list.length);
  const num = Math.round(Math.min(tall ? 62 : 72, h * (tall ? 0.5 : 0.62))), x = pad + Math.max(52, Math.round(num * 1.25));
  const whenFont = `400 ${list.length > 4 ? 20 : 23}px ${family}`, whenW = tall ? 0 : Math.max(0, ...list.map((s) => m.width(s.when, whenFont)));
  const room = W - pad - x - (whenW ? Math.min(whenW, width * 0.3) + 28 : 0);
  // One size for every point: the largest that keeps each to the lines its row has.
  const deep = (s: number) => Math.max(1, Math.floor((h - 12 - (tall && list.some((q) => q.when) ? 26 : 0)) / (s * 1.16)));
  let s = tall ? 30 : 36;
  while (s > 20 && list.some((q) => wrapText(q.what, room, `600 ${s}px ${family}`, m).length > Math.min(2, deep(s)))) s -= 1;
  list.forEach((q, i) => {
    const at = top + i * h, mid = at + h / 2;
    const turn = i + 1;
    out.rules.push({ x: pad, y: Math.round(at), w: width, h: 1 });
    out.ruleTurns.push(turn);
    put([String(i + 1)], f.heavy, num, 1, mid - num / 2, pad - num * 0.03, { color: "accent", tight: true, turn });
    const font = `600 ${s}px ${family}`, most = Math.min(2, deep(s));
    const what = wrapText(q.what, room, font, m).length > most ? fitLines(q.what, room, font, m, most) : balanceText(q.what, room, font, m);
    const lh = Math.round(s * 1.16), under = tall && q.when ? 26 : 0;
    const block = what.length * lh + under;
    put(what, 600, s, 1.16, mid - block / 2, x, { tight: s >= 28, turn });
    if (q.when && tall) put([ellipsize(q.when, room, `400 20px ${family}`, m)], 400, 20, 1.3, mid + block / 2 - 25, x, { color: "muted", turn });
    else if (q.when) put([ellipsize(q.when, width * 0.3, whenFont, m)], 400, list.length > 4 ? 20 : 23, 1.3, mid - (list.length > 4 ? 13 : 15), W - pad, { color: "muted", right: true, turn });
  });
}

/** A person's words, as large as reads well, with who said them. */
function quote(f: Frame, out: Composed): void {
  const { W, H, pad, tall } = f, { sub, brow, family, m } = words(f);
  const put = runner(out.runs, family), width = W - pad * 2 - (tall ? 0 : 60);
  // Its own quote marks are taken off: the large one says it.
  const said = f.title.replace(/^["\u201C\u201D']+|["\u201C\u201D']+$/g, "");
  const words1 = fitTitle(said, width, tall ? [50, 45, 40, 36, 32, 28, 25] : [60, 54, 48, 43, 38, 34, 30, 26], 999, family, m, tall ? 9 : 6, f.heavy);
  const who = sub ? fitLines(sub, width, `500 24px ${family}`, m, 2) : [];
  const lh = Math.round(words1.size * 1.16), mark = tall ? 120 : 130, markH = Math.round(mark * 0.52);
  const block = markH + words1.lines.length * lh + (who.length ? 26 + who.length * 32 : 0);
  // At the foot of a photo, clear of what's in it; in the middle of a plain slide.
  let y = f.photo ? H - pad - block - 12 : Math.max(pad, (H - block) / 2 - 8);
  put(["“"], 700, mark, 1, y - mark * 0.06, pad - mark * 0.05, { on: "card", color: "ink" });
  y += markH;
  y += put(words1.lines, f.heavy, words1.size, 1.16, y, pad, { tight: true, turn: 1, each: true });
  put(who, 500, 24, 1.34, y + 26, pad, { color: "muted", turn: words1.lines.length + 1 });
  out.said = [brow, sub].filter(Boolean);
}
