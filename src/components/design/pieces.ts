/**
 * The designs whose words don't sit in one left-hand column: an invitation and
 * a certificate (centered), a menu (items with prices) and an event ticket
 * (a main part and a stub). Each places its own runs; design.ts paints them.
 */
import { balanceText, ellipsize, fitLines, wrapText, type TextMeasurer } from "../../text";
import type { Rect } from "../../types";
import { fitTitle } from "./fit";
import type { Letters } from "./letters";
import { runner, type Run } from "./runs";

/** A thin line drawn with the words. */
export interface Rule { x: number; y: number; w: number; on: "card" | "cover"; color: "line" | "accent"; tall?: number; dashed?: boolean }
export interface MenuEntry { heading?: string; name: string; price: string; note: string }

/** What a piece is given to place. Everything is in design pixels. */
export interface Words {
  W: number; H: number; pad: number;
  title: string; subtitle: string; intro: string; brand: string; details: string[];
  letters: Letters; family: string; m: TextMeasurer;
  sizes: readonly number[]; sub: number; detail: number;
  /** A host's logo stands where the company's name would, this tall. */
  logo: number;
  runs: Run[]; rules: Rule[];
  warn: (what: string) => void;
}

/** `items=`: entries split by semicolons. "Dosas:" is a heading; "Masala dosa | $9 | Potato and onion" is an item, its price and a note. */
export function menuEntries(text: string): MenuEntry[] {
  return text.split(/[;\n]/).map((s) => s.trim()).filter(Boolean).map((entry) => {
    const [name = "", a = "", b = ""] = entry.split("|").map((s) => s.trim());
    if (!entry.includes("|") && name.endsWith(":")) return { heading: name.slice(0, -1).trim(), name: "", price: "", note: "" };
    // The price is the part with a figure in it, whichever comes first; words alone are a note.
    const swapped = a && !/\d/.test(a) && (!b || /\d/.test(b));
    return swapped ? { name, price: b, note: a } : { name, price: a, note: b };
  });
}

/** Words that keep to `most` lines, a little smaller when that helps, balanced. */
function lines(text: string, width: number, size: number, weight: number, family: string, m: TextMeasurer, most: number): { s: number; lines: string[]; font: string } {
  if (!text) return { s: size, lines: [], font: "" };
  let s = size;
  const font = (n: number) => `${weight} ${n}px ${family}`;
  while (s > size * 0.72 && wrapText(text, width, font(s), m).length > most) s -= 1;
  const all = wrapText(text, width, font(s), m);
  return { s, font: font(s), lines: all.length > most ? fitLines(text, width, font(s), m, most) : balanceText(text, width, font(s), m) };
}

/** The title at the largest size whose lines keep to `room`. */
function titled(w: Words, width: number, room: number, most: number, text = w.title, sizes = w.sizes): { size: number; lines: string[]; lh: number } {
  const { letters: L, m } = w, large = sizes.map((s) => Math.round(s * L.grow)), lead = 1.02 + L.lead;
  let f = fitTitle(text, width, large, large[0]!, L.family, m, most, L.weight);
  for (let i = 1; i < large.length && f.lines.length * Math.round(f.size * lead) > room; i++) f = fitTitle(text, width, large.slice(i), large[0]!, L.family, m, most, L.weight);
  return { ...f, lh: lead };
}

/** Details side by side in equal columns, two lines each at most; the height they take. Drawn upward from `bottom`. */
function columns(w: Words, x: number, width: number, bottom: number, on: Run["on"], centered: boolean, ruled: boolean, gap = w.detail * 1.3): number {
  const { details, m, family } = w, n = details.length;
  if (!n) return 0;
  const each = (width - gap * (n - 1)) / n;
  const fits = (s: number) => details.map((d) => wrapText(d, each, `600 ${s}px ${family}`, m)).every((l) => l.length <= 2 && l.every((v) => m.width(v, `600 ${s}px ${family}`) <= each));
  let s = w.detail;
  while (s > w.detail * 0.66 && !fits(s)) s -= 1;
  const font = `600 ${s}px ${family}`, set = details.map((d) => (fits(s) ? balanceText(d, each, font, m) : fitLines(d, each, font, m, 2)).map((l) => ellipsize(l, each, font, m)));
  const tallest = Math.max(...set.map((l) => l.length)), lh = Math.round(s * 1.32), h = tallest * lh + (ruled ? s * 0.8 : 0);
  const put = runner(w.runs, family), top = bottom - h;
  set.forEach((l, i) => {
    const left = x + i * (each + gap);
    if (ruled) w.rules.push({ x: left, y: top, w: each, on, color: "line" });
    put(l, 600, s, 1.32, top + (ruled ? s * 0.8 : 0), centered ? left + each / 2 : left, { on, center: centered });
  });
  return h;
}

/**
 * An invitation or a certificate: everything centered in `area`, as one group.
 * A certificate's details (a date, who signed) go side by side at its foot.
 */
export function centered(w: Words, area: Rect, on: Run["on"], signed: boolean): void {
  const { m, family, letters: L } = w, put = runner(w.runs, family), mid = area.x + area.w / 2, width = area.w;
  const top = area.y;
  let bottom = area.y + area.h, roof = top;
  // The company's name (or the host's logo) at the head.
  if (w.logo) roof += w.logo + w.sub * 0.6;
  if (w.brand) {
    const b = lines(w.brand, width, w.sub, 600, family, m, 1), h = put(b.lines, 600, b.s, 1.2, top, mid, { on, center: true, color: "accent", brand: true });
    if (!w.logo) roof += h + w.sub * 0.6;
  }
  if (signed) { const h = columns(w, area.x + width * (w.details.length > 2 ? 0 : 0.08), width * (w.details.length > 2 ? 1 : 0.84), bottom, on, true, true); if (h) bottom -= h + w.sub * 0.9; }
  // Smaller lines around the title, step by step, when there are too many words for the page.
  const around = (k: number) => {
    const intro = signed
      ? lines(w.intro, width, w.sub * 1.75 * k, L.weight, L.family, m, 2)
      : lines(w.intro, width * 0.86, w.sub * k, 500, family, m, 2);
    const sub = lines(w.subtitle, width * 0.86, w.sub * k, 500, family, m, 3);
    const said = signed ? [] : w.details.map((d) => lines(d, width, w.detail * k, 600, family, m, 1));
    const introH = intro.lines.length * Math.round(intro.s * 1.3), subH = sub.lines.length * Math.round(sub.s * 1.34);
    const saidH = said.reduce((a, d) => a + Math.round(d.s * 1.5), 0);
    const gaps = { intro: introH ? w.sub * 0.7 * k : 0, sub: subH ? w.sub * 0.75 * k : 0, said: saidH ? w.sub * 2.1 * k : 0 };
    const rest = introH + subH + saidH + gaps.intro + gaps.sub + gaps.said;
    const t = titled(w, width, bottom - roof - rest, signed ? 2 : 4);
    return { intro, sub, said, introH, subH, saidH, gaps, rest, t, titleH: t.lines.length * Math.round(t.size * t.lh) };
  };
  let set = around(1);
  for (let k = 0.92; k > 0.6 && roof + set.rest + set.titleH > bottom; k -= 0.08) set = around(k);
  const { intro, sub, said, introH, subH, saidH, gaps, rest, t, titleH } = set;
  // In the middle of the room left, a touch above it, where the eye expects the center.
  let y = roof + Math.max(0, (bottom - roof - rest - titleH) * 0.47);
  if (introH) y += put(intro.lines, signed ? L.weight : 500, intro.s, 1.3, y, mid, { on, center: true, color: signed ? "accent" : "muted", family: signed ? L.family : undefined }) + gaps.intro;
  y += put(t.lines, L.weight, t.size, t.lh, y, mid, { on, center: true, tight: true, track: L.track, family: L.family });
  if (subH) y += gaps.sub + put(sub.lines, 500, sub.s, 1.34, y + gaps.sub, mid, { on, center: true, color: "muted" });
  if (saidH) {
    w.rules.push({ x: mid - w.sub * 1.4, y: y + gaps.said * 0.5, w: w.sub * 2.8, on, color: "accent" });
    y += gaps.said;
    for (const d of said) y += put(d.lines, 600, d.s, 1.5, y, mid, { on, center: true });
  }
}

/** An event ticket: what, when and where on the main part, and the stub's own words beside the tear. */
export function ticket(w: Words, tear: number, on: Run["on"], stubOn: Run["on"]): void {
  const { m, family, letters: L, pad, H, W } = w, put = runner(w.runs, family), width = tear - pad * 2;
  let y = pad - 6;
  if (w.brand) { const b = lines(w.brand, width, w.detail, 600, family, m, 1), h = put(b.lines, 600, b.s, 1.2, y, pad, { on, color: "accent", brand: true }); if (!w.logo) y += h + w.detail * 0.55; }
  if (w.logo) y += w.logo + w.detail * 0.55;
  const foot = columns(w, pad, width, H - pad + 4, on, false, true), floor = H - pad + 4 - (foot ? foot + w.detail * 1.15 : 0);
  const sub = lines(w.subtitle, width, w.sub, 500, family, m, 1), subH = sub.lines.length ? Math.round(sub.s * 1.3) + w.sub * 0.35 : 0;
  const t = titled(w, width, floor - y - subH, 2), h = t.lines.length * Math.round(t.size * t.lh);
  y += Math.max(0, (floor - y - subH - h) * 0.4);
  y += put(t.lines, L.weight, t.size, t.lh, y, pad, { on, tight: true, track: L.track, family: L.family });
  if (subH) put(sub.lines, 500, sub.s, 1.3, y + w.sub * 0.35, pad, { on, color: "muted" });
  // The stub, kept when the rest is torn off, so it says which event and when again.
  const mid = (tear + W) / 2, inner = W - tear - pad * 1.1, said = w.intro || w.title;
  const foots = [w.intro ? w.title : "", w.details[0] ?? ""].filter(Boolean).map((v) => lines(v, inner, w.detail * 0.82, 600, family, m, 2));
  const footH = foots.reduce((a, f) => a + f.lines.length * Math.round(f.s * 1.3) + f.s * 0.35, 0);
  let below = H - pad + 4 - footH;
  const big = titled(w, inner, below - pad, 3, said, w.sizes.map((s) => s * 0.72)), bigH = big.lines.length * Math.round(big.size * big.lh);
  put(big.lines, L.weight, big.size, big.lh, pad + Math.max(0, (below - pad - bigH) * 0.42), mid, { on: stubOn, center: true, tight: true, track: L.track, family: L.family });
  for (const f of foots) below += put(f.lines, 600, f.s, 1.3, below, mid, { on: stubOn, center: true, color: "muted" }) + f.s * 0.35;
}

/** The space between a menu's columns, as a share of its margin. */
const GUTTER = 0.95;

/** A menu's list in `area`: headings, items with their prices on the right, and a note under each. One column, or two when that keeps it larger. */
export function menuList(w: Words, entries: readonly MenuEntry[], area: Rect, on: Run["on"]): void {
  const { m, family, letters: L } = w, put = runner(w.runs, family);
  interface Laid { e: MenuEntry; h: number; note: string[]; lead: number }
  const gutter = w.pad * GUTTER;
  const noteLines = (text: string, room: number, f: string) => { const all = balanceText(text, room, f, m); return all.length > 3 ? fitLines(text, room, f, m, 3) : all; };
  const at = (s: number, cols: number) => {
    const width = (area.w - gutter * (cols - 1)) / cols, note = Math.round(s * 0.76);
    const laid: Laid[] = entries.map((e) => e.heading
      ? { e, h: Math.round(s * 1.42 * 1.3) + s * 0.3, note: [], lead: s * 0.75 }
      : { e, note: e.note ? noteLines(e.note, width * (e.price ? 0.82 : 1), `400 ${note}px ${family}`) : [], h: 0, lead: 0 });
    for (const l of laid) if (!l.e.heading) l.h = Math.round(s * 1.35) + l.note.length * Math.round(note * 1.35) + s * 0.5;
    const tall = (from: number, to: number) => laid.slice(from, to).reduce((a, l, i) => a + l.h + (i ? l.lead : 0), 0);
    if (cols === 1) return { s, cols, width, note, laid, breaks: [0, laid.length], h: tall(0, laid.length) };
    // Where the second column starts: as even as possible, better at a heading, never just after one.
    let best = 1, cost = Infinity;
    for (let i = 1; i < laid.length; i++) {
      if (laid[i - 1]!.e.heading) continue;
      const c = Math.max(tall(0, i), tall(i, laid.length)) + (laid[i]!.e.heading ? 0 : s * 3);
      if (c < cost) { cost = c; best = i; }
    }
    return { s, cols, width, note, laid, breaks: [0, best, laid.length], h: Math.max(tall(0, best), tall(best, laid.length)) };
  };
  const names = (s: number, cols: number) => { const width = (area.w - gutter * (cols - 1)) / cols; return entries.every((e) => e.heading || m.width(e.name, `600 ${s}px ${family}`) + (e.price ? m.width(e.price, `600 ${s}px ${family}`) + s : 0) <= width); };
  let set = at(18, 2);
  for (let s = 50; s >= 18; s -= 1) {
    const cols = [1, 2].find((c) => (c === 1 || (entries.length > 5 && s <= 34)) && names(s, c) && at(s, c).h <= area.h);
    if (cols) { set = at(s, cols); break; }
  }
  const { s, width, note, laid, breaks } = set;
  // Items spread to fill the page, up to a point: a short menu isn't left with its foot empty.
  const each = breaks.slice(1).map((to, c) => to - breaks[c]! - 1), spare = Math.max(0, area.h - set.h), more = Math.min(s * (set.cols === 1 ? 1.5 : 0.85), spare / Math.max(1, ...each));
  let missed = 0;
  for (let c = 0; c < breaks.length - 1; c++) {
    const x = area.x + c * (width + gutter);
    let y = area.y;
    laid.slice(breaks[c], breaks[c + 1]).forEach((l, i) => {
      if (i) y += l.lead;
      if (y + l.h - s * 0.5 > area.y + area.h + 2) { missed += l.e.heading ? 0 : 1; return; }
      if (l.e.heading) put([ellipsize(l.e.heading, width, `${L.weight} ${Math.round(s * 1.42)}px ${L.family}`, m)], L.weight, Math.round(s * 1.42), 1.3, y, x, { on, color: "accent", family: L.family, tight: true, track: L.track });
      else {
        const f = `600 ${s}px ${family}`, room = l.e.price ? m.width(l.e.price, f) + s : 0;
        put([ellipsize(l.e.name, width - room, f, m)], 600, s, 1.35, y, x, { on });
        if (l.e.price) put([l.e.price], 600, s, 1.35, y, x + width, { on, right: true });
        put(l.note, 400, note, 1.35, y + Math.round(s * 1.35), x, { on, color: "muted" });
      }
      y += l.h + (l.e.heading ? 0 : more);
    });
  }
  if (missed) w.warn(`has more items than fit, so ${missed} of them ${missed === 1 ? "isn't" : "aren't"} shown: split it into two menus`);
}

/** A menu: its name, a line under it, the list, and the hours or address at the foot. `top` is where the words start on the page. */
export function menu(w: Words, entries: readonly MenuEntry[], banner: number, on: { head: Run["on"]; list: Run["on"] }): void {
  const { m, family, letters: L, pad, W, H } = w, put = runner(w.runs, family), width = W - pad * 2;
  const head = banner || H * 0.27, sub = lines(w.subtitle, width * 0.9, w.sub, 500, family, m, 2), subH = sub.lines.length ? sub.lines.length * Math.round(sub.s * 1.3) + w.sub * 0.4 : 0;
  let y = pad * (banner ? 0.75 : 0.95);
  if (w.brand) { const b = lines(w.brand, width, w.detail, 600, family, m, 1), h = put(b.lines, 600, b.s, 1.2, y, pad, { on: on.head, color: "accent", brand: true }); if (!w.logo) y += h + w.detail * 0.4; }
  if (w.logo) y += w.logo + w.detail * 0.4;
  const floor = banner ? banner - pad * 0.62 : head, t = titled(w, width, floor - y - subH, 2), h = t.lines.length * Math.round(t.size * t.lh);
  if (banner) y = Math.max(y, floor - subH - h);
  y += put(t.lines, L.weight, t.size, t.lh, y, pad, { on: on.head, tight: true, track: L.track, family: L.family });
  if (subH) y += w.sub * 0.4 + put(sub.lines, 500, sub.s, 1.3, y + w.sub * 0.4, pad, { on: on.head, color: "muted" });
  const start = banner ? banner + pad * 0.7 : y + pad * 0.7;
  const foot = columns(w, pad, width, H - pad * 0.75, on.list, false, true, pad * GUTTER), end = H - pad * 0.75 - (foot ? foot + pad * 0.5 : 0);
  menuList(w, entries, { x: pad, y: start, w: width, h: end - start }, on.list);
}
