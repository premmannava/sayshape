/** The kinds of part an infographic has, each laid out down the page in design pixels. */
import { liftUntil, worstContrast } from "../../contrast";
import { drawIcon, isIconName, nearestIcon, type IconName } from "../../icons";
import { fitLines, wrapText, type TextMeasurer } from "../../text";
import { isForcedColors } from "../../scrim";
import { accentFillOf, isDarkTheme, mixColors, type Theme } from "../../theme";
import { artOf, hueOf } from "../design/art";
import type { Letters } from "../design/letters";
import { runner, type Run } from "../design/runs";
import { layoutMap } from "./map";
import { cutsFor, drawCut, drawPicture, pictureFor, type Inks } from "./pictures";

export const KINDS = ["steps", "list", "timeline", "fill", "split", "count", "bars", "levels", "compare", "cycle", "figures", "map", "terms", "quiz", "number"] as const;
export type Kind = (typeof KINDS)[number];
export interface PartWords { kind: Kind; heading: string; note: string; value: string; picture: string; levels: string[]; axis: string[]; rows: string[][] }

/** What marks are drawn with. */
export interface Paint extends Inks { g: CanvasRenderingContext2D; page: string; line: string; ink: string; muted: string; dark: boolean; /** The tone of a full block of color. */ block: number; /** A tone that reads as words. */ word: (t: number) => string; /** For soft fills laid over the page. */ tint: string; round: (x: number, y: number, w: number, h: number, r: number) => void }

const BLACK = "#000000", WHITE = "#FFFFFF", NIGHT = "#15161A";
/** A tone of the accent: palest at 0, the accent itself at 0.5, deepest at 1. */
export function shade(theme: Theme, t: number): string {
  const own = accentFillOf(theme);
  // Yellow and gold go to bronze as they deepen: with black alone they turn olive.
  const hue = hueOf(own) ?? 0, night = hue > 32 && hue < 75 ? "#4A1F00" : BLACK;
  return (t < 0.5 ? mixColors(own, WHITE, (0.5 - t) * 1.6) : mixColors(own, night, (t - 0.5) * (isDarkTheme(theme) ? 1.15 : 1.3))) ?? own;
}
/** The tone a full block of color takes: the accent itself, or a little deeper where that lets white words read on a strong color like a system blue. */
export function blockTone(theme: Theme): number {
  if (worstContrast(WHITE, [shade(theme, 0.5)]) < 3.6) return 0.5;
  return [0.5, 0.53, 0.56, 0.6, 0.64].find((t) => worstContrast(WHITE, [shade(theme, t)]) >= 4.6) ?? 0.5;
}
/** White or near-black, whichever reads on a color. */
export const onColor = (color: string): string => worstContrast(WHITE, [color]) >= 4.5 || worstContrast(WHITE, [color]) > worstContrast(NIGHT, [color]) ? WHITE : NIGHT;

/** How strongly a band of the accent lies on the page. */
const BAND = 0.17;
/** The theme with the brand's own colors as its fills: the one that stands out most on the page leads, unless the first already does. */
function branded(theme: Theme): Theme {
  const given = theme.deck?.brand, page = theme.colors.raised;
  if (!given?.length || isForcedColors(theme)) return theme;
  const dark = isDarkTheme(theme), clear = (v: string) => worstContrast(v, [page]), [first = "", second] = given;
  const swap = !!second && clear(first) < (dark ? 2.6 : 3) && clear(second) > clear(first), lead = swap ? second! : first, other = swap ? first : second;
  const ink = dark ? WHITE : BLACK, main = liftUntil(lead, ink, [page], dark ? 2.6 : 1.7);
  return { ...theme, deck: { ...theme.deck, brand: other ? [main, liftUntil(other, ink, [page], dark ? 3 : 1.7)] : [main] }, colors: { ...theme.colors, accent: main, accentFill: main } };
}
/** The second color, for dots, badges and arrows: the brand's own when it has one. Else gold beside a cool accent, and the accent's palest (or deepest) tone beside a warm one. */
export function popOf(page: Theme): string {
  const own = page.deck?.brand?.[1];
  if (own) return own;
  const art = artOf(page), warm = hueOf(art.far) ?? 0;
  return art.far !== art.main && warm > 18 && warm < 60 ? art.far : shade(page, isDarkTheme(page) ? 0.08 : 0.8);
}
/** A tone near `t` that reads as words on the page: deeper on a light page, paler on a dark one. */
export function wordTone(page: Theme, t: number): string {
  const dark = isDarkTheme(page), backs = [page.colors.raised, mixColors(page.colors.raised, tintOf(page), BAND) ?? page.colors.raised];
  for (let v = t; v >= 0 && v <= 1; v += dark ? -0.04 : 0.04) { const c = shade(page, v); if (worstContrast(c, backs) >= 4.5) return c; }
  return page.colors.ink;
}

/** What the page, its bands and its soft cards are tinted with: the accent; a pale second brand color (cream, gold) on a light page; and bronze for a gold on a dark one, where gold alone looks olive. */
export function tintOf(page: Theme): string {
  const own = accentFillOf(page), second = page.deck?.brand?.[1], hue = hueOf(own) ?? 0;
  if (isDarkTheme(page)) return hue > 32 && hue < 75 ? mixColors(own, "#A0521C", 0.6) ?? own : own;
  return second && worstContrast(second, [WHITE]) < 2.8 ? second : own;
}
/** The theme an infographic is drawn in: its page a faint tint of the accent, so it reads as one piece on the chat's own page, and quiet words lifted to read on it. */
export function pageOf(host: Theme): Theme {
  const theme = branded(host), c = theme.colors, own = tintOf(theme), page = isForcedColors(theme) ? null : mixColors(c.raised, own, isDarkTheme(theme) ? 0.09 : 0.07), band = page && mixColors(page, own, BAND);
  if (!page || !band) return theme;
  // Its own near-black (or near-white) with a hint of the accent: a chat app's softer text color looks washed out on a tint.
  const dark = isDarkTheme(theme), ink = mixColors(dark ? "#FAFBFF" : "#07090E", own, 0.05) ?? c.ink;
  return { ...theme, colors: { ...c, ink, raised: page, muted: liftUntil(mixColors(ink, page, 0.3) ?? c.muted, ink, [page, band], 7), line: mixColors(page, ink, 0.17) ?? c.line } };
}

export const listOf = (v: string): string[] => v.split(/[;\n]/).map((s) => s.trim()).filter(Boolean);
/** Picture names people write where an icon goes. */
const AS_ICON: Record<string, IconName> = { bulb: "idea", drop: "droplet", coin: "dollar", person: "user", ball: "target", robot: "sparkle", bottle: "droplet", rocket: "send", apple: "bowl", cherry: "bowl", bean: "coffee" };
const iconFor = (name = ""): IconName | null => !name ? null : isIconName(name) ? name : AS_ICON[name.toLowerCase()] ?? nearestIcon(name);
/** "$1.2M" as 1200000, "56%" as 56. */
function amount(v: string): number {
  const m = /(-?[\d,]*\.?\d+)\s*([kmb])?(?![a-z])/i.exec(v);
  return m ? Number(m[1]!.replace(/,/g, "")) * ({ k: 1e3, m: 1e6, b: 1e9 }[(m[2] ?? "").toLowerCase()] ?? 1) : 0;
}

export function startPage(W: number, pad: number, phone: boolean, family: string, letters: Letters, m: TextMeasurer) {
  const runs: Run[] = [], marks: ((p: Paint) => void)[] = [], inks = new Map<Run, (p: Paint) => string>();
  return {
    W, pad, phone, family, letters, m, runs, marks, inks, wide: W - pad * 2, y: pad,
    /** Whether the page still needs its margin at the end: a block of color runs to the edge. */
    open: true,
    put: runner(runs, family),
    /** Colors the last words put. */
    ink(color: (p: Paint) => string) { inks.set(runs[runs.length - 1]!, color); },
    grown: (sizes: readonly number[]) => sizes.map((n) => Math.round(n * letters.grow)),
    /** Lines of small words, balanced, `most` at the longest. */
    words(text: string, width: number, size: number, most: number, weight = 500): string[] {
      const font = `${weight} ${size}px ${family}`;
      return !text ? [] : wrapText(text, width, font, m).length > most ? fitLines(text, width, font, m, most) : evenly(text, width, font, m);
    },
  };
}
export type Page = ReturnType<typeof startPage>;

/** Lays a part out at the page's `y` and moves it on. Gives back its words, for a screen reader. */
export function layoutPart(s: Page, p: PartWords, last: boolean, warn: (why: string) => void): string[] {
  const { pad, wide, W, phone, marks, m, family } = s, L = s.letters, large = { tight: true, track: L.track, family: L.family };
  const z = phone ? { head: 40, name: 29, body: 24 } : { head: 54, name: 33, body: 26 };
  const said = [p.heading, p.note, p.value, ...p.rows.map((r) => r.join(", "))];
  if (p.kind !== "number" && p.kind !== "count" && !p.rows.length) { warn("has no items, so nothing is drawn"); return []; }
  if ((p.kind === "number" || p.kind === "count") && !p.value) { warn("has no value=, so nothing is drawn"); return []; }
  const heading = () => {
    const size = Math.round(z.head * L.grow), font = `${L.weight} ${size}px ${L.family}`;
    if (p.heading) s.y += s.put(wrapText(p.heading, wide, font, m).length > 2 ? fitLines(p.heading, wide, font, m, 2) : evenly(p.heading, wide, font, m), L.weight, size, 1.1 + L.lead, s.y, pad, large);
    if (p.note) s.y += 8 + s.put(s.words(p.note, wide, z.body, 2), 500, z.body, 1.4, s.y + 8, pad, { color: "muted" });
    s.y += phone ? 28 : 38;
  };
  /** A soft band of color behind a part, from its first words to its end. */
  const band = (draw: () => void) => {
    const top = s.y, at = marks.length;
    s.y += pad * 0.8;
    draw();
    s.y += pad * 0.8;
    const h = s.y - top;
    marks.splice(at, 0, (q) => { q.g.globalAlpha = BAND; q.g.fillStyle = q.tint; q.g.fillRect(0, top, W, h); });
    s.open = !last;
    if (!last) s.y += pad * 0.9;
  };
  /** A name and its note, one under the other; gives back their height. */
  const pair = (name: string, note: string, x: number, y: number, w: number, center = false, large = z.name, most = 3) => {
    // A long word takes smaller letters rather than breaking in two.
    const size = [1, 0.92, 0.84, 0.76, 0.68].map((k) => Math.round(large * k)).find((v) => name.split(/\s+/).every((word) => m.width(word, `700 ${v}px ${family}`) <= w)) ?? Math.round(large * 0.68);
    const used = s.put(s.words(name, w, size, most, 700), 700, size, 1.18, y, x, { center });
    const more = s.words(note, w, z.body, 4);
    return used + (more.length ? 6 + s.put(more, 500, z.body, 1.36, y + used + 6, x, { center, color: "muted" }) : 0);
  };
  const dots = (points: [number, number][]) => marks.push((q) => { q.g.fillStyle = q.pop; for (const [x, y] of points) { q.g.beginPath(); q.g.arc(x, y, 5, 0, Math.PI * 2); q.g.fill(); } });
  const between = (a: number, b: number): number[] => { const n = Math.max(1, Math.round(Math.abs(b - a) / 24)); return Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n); };
  /** A step's disc: its icon (or number) on a tone, and its number on a badge. */
  const disc = (x: number, y: number, r: number, i: number, n: number, icon: IconName | null) => {
    const t = n < 2 ? 0.5 : 0.22 + 0.5 * i / (n - 1);
    marks.push((q) => {
      const fill = q.tone(t);
      q.g.fillStyle = fill; q.g.beginPath(); q.g.arc(x, y, r, 0, Math.PI * 2); q.g.fill();
      if (icon) { const k = r * 1.02; q.g.save(); q.g.translate(x - k / 2, y - k / 2); q.g.scale(k / 23, k / 23); drawIcon(q.g, icon, 0, 0, 23, onColor(fill)); q.g.restore(); }
      if (icon) { q.g.fillStyle = q.page; q.g.beginPath(); q.g.arc(x - r * 0.76, y - r * 0.7, r * 0.4, 0, Math.PI * 2); q.g.fill(); q.g.fillStyle = q.pop; q.g.beginPath(); q.g.arc(x - r * 0.76, y - r * 0.7, r * 0.33, 0, Math.PI * 2); q.g.fill(); }
    });
    const size = Math.round(icon ? r * 0.4 : r * 0.9);
    s.put([String(i + 1)], 700, size, 1, icon ? y - r * 0.7 - size / 2 : y - size / 2, icon ? x - r * 0.76 : x, { center: true });
    s.ink((q) => onColor(icon ? q.pop : q.tone(t)));
  };
  /** Each row's share of the whole (0 to 1), and how its amount reads. Percentages keep to 100; other amounts are shares of their sum. */
  const shares = (): { name: string; share: number; shown: string; note: string; icon: string; tone: number }[] => {
    const all = p.rows.map((r) => ({ name: r[0] ?? "", v: Math.max(0, amount(r[1] ?? "")), text: r[1] ?? "", note: r[2] ?? "", icon: r[3] ?? "" })).filter((r) => r.v > 0);
    const sum = all.reduce((a, r) => a + r.v, 0), percent = all.every((r) => /^[\d.]+\s*%?$/.test(r.text)) && sum <= 101 && sum >= 50, whole = percent && sum < 100 ? 100 : sum || 1;
    if (!all.length) warn("has no amounts in items=: write Name | 40% | note");
    return all.map((r, i) => ({ name: r.name, share: r.v / whole, shown: percent && !r.text.includes("%") ? `${r.text}%` : r.text, note: r.note, icon: r.icon, tone: all.length < 2 ? 0.5 : 0.3 + 0.55 * i / (all.length - 1) }));
  };

  switch (p.kind) {
    case "number": {
      // The figure on a full block of the accent, as large as it goes.
      const top = s.y, sizes = s.grown(phone ? [220, 190, 160, 130, 104, 84, 66, 52] : [340, 300, 260, 220, 190, 160, 134, 112, 92, 74]);
      const at = (n: number) => m.width(p.value, `${L.weight} ${n}px ${L.family}`), under = phone || at(sizes[4]!) > wide * 0.5;
      const big = sizes.find((n) => at(n) <= wide * (under ? 1 : 0.5)) ?? sizes[sizes.length - 1]!, vw = at(big), slot = marks.length;
      let y = top + pad * 0.7;
      const figure = s.runs.length;
      s.put(fitLines(p.value, wide, `${L.weight} ${big}px ${L.family}`, m, 1), L.weight, big, 0.94 + L.lead, y, pad - big * 0.03, large); s.ink((q) => onColor(q.tone(q.block)));
      const high = Math.round(big * (0.94 + L.lead)), x = under ? pad : pad + vw + 40, side = W - pad - x, hs = phone ? 36 : [44, 38, 33].find((v) => s.words(p.heading, side, v, 9, 700).length <= 3) ?? 33;
      const head = s.words(p.heading, side, hs, 4, 700), note = s.words(p.note, side, z.body + 1, 4, 500);
      const hh = head.length * Math.round(hs * 1.14) + (note.length ? 10 + note.length * Math.round((z.body + 1) * 1.38) : 0);
      // Words taller than the figure: the figure sits level with their middle.
      if (!under && hh > high) { s.runs[figure]!.y += (hh - high) / 2; }
      let yy = under ? y + high + 14 : y + Math.max(0, high - hh) / 2;
      if (head.length) { yy += s.put(head, 700, hs, 1.14, yy, x); s.ink((q) => onColor(q.tone(q.block))); }
      if (note.length) { yy += 10 + s.put(note, 500, z.body + 1, 1.38, yy + 10, x); s.ink((q) => onColor(q.tone(q.block))); }
      y = Math.max(y + high, yy);
      const share = /^(?:about |over |under |~)?(\d+(?:\.\d+)?)\s?%$/i.exec(p.value), part = share ? Math.min(100, Number(share[1])) / 100 : 0;
      if (part) {
        // A percentage is also drawn to scale.
        const at = y + 26, thick = phone ? 20 : 26;
        marks.push((q) => { const ink = onColor(q.tone(q.block)); q.g.fillStyle = ink; q.g.globalAlpha = 0.2; q.round(pad, at, wide, thick, thick / 2); q.g.fill(); q.g.globalAlpha = 1; q.round(pad, at, Math.max(thick, wide * part), thick, thick / 2); q.g.fill(); });
        y = at + thick;
      }
      y += pad * 0.75;
      marks.splice(slot, 0, (q) => { q.g.fillStyle = q.tone(q.block); q.g.fillRect(0, top, W, y - top); });
      s.y = y + (last ? 0 : pad * 0.9);
      s.open = !last;
      return said;
    }
    case "steps": {
      heading();
      const n = p.rows.length, cols = phone ? 1 : n === 3 || n === 6 || n === 9 ? 3 : n === 2 || n === 4 || n === 8 ? 2 : 1;
      if (cols === 1) {
        // One under another, joined by dots.
        const r = phone ? 44 : 56, x = pad + r + r * 0.2, tx = x + r + (phone ? 24 : 38), w = W - pad - tx;
        let was = 0;
        p.rows.forEach(([name = "", note = "", icon], i) => {
          const at = s.runs.length, h = pair(name, note, tx, 0, w), high = Math.max(h, r * 2);
          for (const run of s.runs.slice(at)) run.y += s.y + (high - h) / 2;
          const cy = s.y + high / 2;
          if (was) dots(between(was + r + 18, cy - r - 18).map((y) => [x, y]));
          disc(x, cy, r, i, n, iconFor(icon));
          was = cy;
          s.y += high + (i < n - 1 ? (phone ? 48 : 58) : 0);
        });
      } else {
        // A path that winds down the page.
        const r = cols === 3 ? 74 : 84, col = wide / cols, w = col - (cols === 3 ? 26 : 76), at: { x: number; y: number }[] = [];
        for (let i = 0; i < n; i += cols) {
          const row = p.rows.slice(i, i + cols), back = (i / cols) % 2 === 1;
          let tall = 0;
          row.forEach(([name = "", note = "", icon], k) => {
            const x = pad + col * ((back ? cols - 1 - k : k) + 0.5), y = s.y + r;
            at.push({ x, y });
            disc(x, y, r, i + k, n, iconFor(icon));
            tall = Math.max(tall, r * 2 + 20 + pair(name, note, x, y + r + 20, w, true, cols === 3 ? z.name - 2 : z.name));
          });
          s.y += tall + (i + cols < n ? 48 : 0);
        }
        at.forEach((b, i) => {
          const a = at[i - 1];
          if (!a) return;
          if (a.y === b.y) { const d = Math.sign(b.x - a.x); return dots(between(a.x + d * (r + 22), b.x - d * (r + 22)).map((x) => [x, a.y])); }
          // Round the outside, clear of the words between the rows.
          const d = a.x > W / 2 ? 1 : -1, edge = d > 0 ? W - pad * 0.36 : pad * 0.36, c = 30, x0 = a.x + d * (r + 22), path: [number, number][] = [[x0, a.y], [edge - d * c, a.y]];
          for (let k = 1; k <= 8; k++) { const t = k * Math.PI / 16; path.push([edge - d * c + d * c * Math.sin(t), a.y + c - c * Math.cos(t)]); }
          for (let k = 0; k <= 8; k++) { const t = k * Math.PI / 16; path.push([edge - d * c + d * c * Math.cos(t), b.y - c + c * Math.sin(t)]); }
          path.push([x0, b.y]);
          dots(spaced(path));
        });
      }
      break;
    }
    case "list": {
      // Things with no order: an icon on a tile beside each (over each in threes), and no numbers or path.
      heading();
      const n = p.rows.length, cols = phone || n === 1 ? 1 : n % 3 === 0 && n < 9 ? 3 : 2, gap = 40, w = (wide - gap * (cols - 1)) / cols, tile = cols === 3 ? 84 : 76;
      for (let i = 0; i < n; i += cols) {
        const y0 = s.y;
        let tall = 0;
        p.rows.slice(i, i + cols).forEach(([name = "", note = "", icon], k) => {
          const x = pad + k * (w + gap), draws = iconFor(icon) ?? "check";
          marks.push((q) => { const fill = q.tone(q.block); q.g.fillStyle = fill; q.round(x, y0, tile, tile, 14); q.g.fill(); const size = tile * 0.58; q.g.translate(x + (tile - size) / 2, y0 + (tile - size) / 2); q.g.scale(size / 23, size / 23); drawIcon(q.g, draws, 0, 0, 23, onColor(fill)); });
          if (cols === 3) { tall = Math.max(tall, tile + 20 + pair(name, note, x, y0 + tile + 20, w)); return; }
          const at = s.runs.length, h = pair(name, note, x + tile + 24, 0, w - tile - 24), off = y0 + Math.max(0, (tile - h) / 2);
          for (const run of s.runs.slice(at)) run.y += off;
          tall = Math.max(tall, tile, h);
        });
        s.y += tall + (i + cols < n ? 40 : 0);
      }
      break;
    }
    case "terms": {
      // Words and their meanings, a line between each: the word beside its meaning, or over it on a phone.
      heading();
      const gap = phone ? 0 : 40, tw = phone ? wide : Math.min(wide * 0.36, Math.max(...p.rows.map((r) => m.width(r[0] ?? "", `700 ${z.name}px ${family}`))) + 2), x = phone ? pad : pad + tw + gap, w = W - pad - x;
      p.rows.forEach(([word = "", ...rest], i) => {
        if (i) { const y = s.y; marks.push((q) => { q.g.fillStyle = q.line; q.g.fillRect(pad, y - 1, wide, 2); }); s.y += phone ? 20 : 22; }
        const name = s.put(s.words(word, tw, z.name, 3, 700), 700, z.name, 1.18, s.y, pad); s.ink((q) => q.word(q.dark ? 0.36 : 0.62));
        const y = phone ? s.y + name + 6 : s.y + 3, more = s.put(s.words(rest.filter(Boolean).join(". "), w, z.body + 1, 6), 500, z.body + 1, 1.38, y, x);
        s.y = Math.max(s.y + name, y + more) + (i < p.rows.length - 1 ? (phone ? 20 : 22) : 0);
      });
      break;
    }
    case "quiz": {
      // Questions with a line to write on, then the answers together at the end, where they can be covered.
      heading();
      const r = phone ? 24 : 28, x = pad + r * 2 + 22, w = W - pad - x, n = p.rows.length;
      p.rows.forEach(([question = ""], i) => {
        const lines = s.words(question, w, z.name - 3, 4, 650), high = Math.round((z.name - 3) * 1.25), y = s.y, cy = y + r;
        marks.push((q) => { q.g.fillStyle = q.tone(q.block); q.g.beginPath(); q.g.arc(pad + r, cy, r, 0, Math.PI * 2); q.g.fill(); });
        s.put([String(i + 1)], 700, r, 1, cy - r / 2, pad + r, { center: true }); s.ink((q) => onColor(q.tone(q.block)));
        const used = s.put(lines, 650, z.name - 3, 1.25, y + Math.max(0, r - high / 2), x), rule = y + Math.max(r * 2, used) + (phone ? 40 : 46);
        marks.push((q) => { q.g.fillStyle = q.line; q.g.fillRect(x, rule, w, 2); });
        s.y = rule + (i < n - 1 ? 30 : 0);
      });
      const answers = p.rows.map((row, i) => ({ n: i + 1, text: row.slice(1).filter(Boolean).join(". ") })).filter((a) => a.text);
      if (answers.length) {
        s.y += pad * 0.7;
        band(() => {
          s.y += s.put(["Answers"], 700, z.name - 3, 1.2, s.y, pad) + 14;
          const cols = phone || answers.some((a) => a.text.length > 60) ? 1 : 2, gap = 40, w = (wide - gap * (cols - 1)) / cols, per = Math.ceil(answers.length / cols), top = s.y;
          let end = top;
          for (let c = 0; c < cols; c++) {
            let y = top;
            for (const a of answers.slice(c * per, c * per + per)) {
              const x0 = pad + c * (w + gap);
              s.put([`${a.n}`], 700, z.body, 1.36, y, x0);
              y += s.put(s.words(a.text, w - 46, z.body, 4), 500, z.body, 1.36, y, x0 + 46) + 10;
            }
            end = Math.max(end, y - 10);
          }
          s.y = end;
        });
        return said;
      }
      break;
    }
    case "timeline": {
      heading();
      const size = phone ? 38 : 56, wd = Math.min(wide * 0.36, Math.max(...p.rows.map((r) => m.width(r[0] ?? "", `${L.weight} ${size}px ${L.family}`)))), x = pad + wd + (phone ? 28 : 48), tx = x + (phone ? 26 : 46), stops: number[] = [], slot = marks.length;
      p.rows.forEach(([when = "", name = "", note = ""], i) => {
        const h = pair(name, note, tx, s.y + size * 0.1, W - pad - tx);
        const fit = [size, size * 0.85, size * 0.7, size * 0.55].map(Math.round).find((v) => m.width(when, `${L.weight} ${v}px ${L.family}`) <= wd) ?? Math.round(size * 0.55);
        s.put(fitLines(when, wd, `${L.weight} ${fit}px ${L.family}`, m, 1), L.weight, fit, 1, s.y + (size - fit) / 2, pad, large); s.ink((q) => q.word(q.dark ? 0.36 : 0.62));
        stops.push(s.y + size / 2);
        s.y += Math.max(h + size * 0.1, size) + (i < p.rows.length - 1 ? 38 : 0);
      });
      marks.splice(slot, 0, (q) => {
        q.g.fillStyle = q.line; q.g.fillRect(x - 2, stops[0]!, 4, stops[stops.length - 1]! - stops[0]!);
        for (const y of stops) { q.g.fillStyle = q.page; q.g.beginPath(); q.g.arc(x, y, 15, 0, Math.PI * 2); q.g.fill(); q.g.fillStyle = q.pop; q.g.beginPath(); q.g.arc(x, y, 10, 0, Math.PI * 2); q.g.fill(); }
      });
      break;
    }
    case "fill": {
      const rows = shares(), asked = pictureFor(p.picture), name = typeof asked === "string" ? asked : "coin";
      if (!rows.length) return [];
      band(() => {
        heading();
        const rest = 1 - rows.reduce((a, r) => a + r.share, 0), cuts = cutsFor(name, [...rows.map((r) => r.share), ...(rest > 0.005 ? [rest] : [])]);
        const size = phone ? 330 : 440, px = phone ? (W - size) / 2 : pad, top = s.y, big = phone ? 58 : 72;
        marks.push((q) => drawCut(q.g, name, px, top, size, cuts, cuts.map((_, i) => rows[i] ? q.tone(rows[i]!.tone) : q.line)));
        if (phone) s.y += size + 30;
        // Each share's words sit level with its piece, moved apart where pieces are thin.
        const x = phone ? pad + 34 : pad + size + 76, w = W - pad - x, blocks = rows.map((r, i) => {
          const at = s.runs.length;
          const fit = [big, big * 0.88, big * 0.76, big * 0.64, big * 0.52].map(Math.round).find((v) => m.width(r.shown, `${L.weight} ${v}px ${L.family}`) <= w) ?? Math.round(big * 0.5);
          let h = s.put([r.shown], L.weight, fit, 1 + L.lead, 0, x, large); s.ink((q) => q.word(q.dark ? Math.min(0.5, r.tone) : Math.max(0.6, r.tone)));
          h += 4; h += pair(r.name, r.note, x, h, w);
          return { runs: s.runs.slice(at), h, mid: top + ((cuts[i - 1] ?? 0) + cuts[i]!) / 2 * size / 100, tone: r.tone };
        });
        let y = top;
        const gap = 26, ys = blocks.map((b, i) => { y = phone ? s.y + blocks.slice(0, i).reduce((a, v) => a + v.h + gap, 0) : Math.max(y, b.mid - b.h / 2); const at = y; y += b.h + gap; return at; });
        const over = phone ? 0 : Math.max(0, y - gap - (top + Math.max(size, blocks.reduce((a, b) => a + b.h + gap, -gap))));
        blocks.forEach((b, i) => {
          let at = ys[i]!;
          if (over) { let end = y - gap - over; for (let k = blocks.length - 1; k > i; k--) end = Math.min(ys[k]! + blocks[k]!.h, end) - blocks[k]!.h - gap; at = Math.min(at, end - b.h); }
          for (const r of b.runs) r.y += at;
          marks.push((q) => {
            q.g.fillStyle = q.tone(b.tone);
            q.round(x - 34, at + 6, 10, b.h - 8, 5); q.g.fill();
          });
          s.y = Math.max(s.y, at + b.h);
        });
        if (!phone) s.y = Math.max(s.y, top + size);
      });
      return said;
    }
    case "split": {
      heading();
      const rows = shares(), high = phone ? 150 : 190, top = s.y;
      if (!rows.length) return [];
      let x = pad;
      for (const r of rows) {
        const w = wide * r.share, x0 = x, fits = [104, 90, 76, 64, 54, 44, 36, 28].map((n) => Math.round(n * (phone ? 0.7 : 1))).find((n) => m.width(r.shown, `${L.weight} ${n}px ${L.family}`) <= w - 34);
        marks.push((q) => { q.g.fillStyle = q.tone(r.tone); q.round(x0, top, Math.max(4, w - 6), high, 5); q.g.fill(); });
        if (fits) { s.put([r.shown], L.weight, fits, 1, top + high - fits - 14, x + 16, large); s.ink((q) => onColor(q.tone(r.tone))); }
        x += w;
      }
      if (W - pad - x > 8) { const x0 = x; marks.push((q) => { q.g.fillStyle = q.line; q.round(x0, top, W - pad - x0, high, 5); q.g.fill(); }); }
      s.y += high + 34;
      const gap = 34, fit = (n: number) => rows.every((r) => m.width(r.shown, `700 ${z.name}px ${family}`) <= (wide - gap * (n - 1)) / n), cols = phone ? 1 : [rows.length > 4 ? 3 : rows.length, 2].find(fit) ?? 1, w = (wide - gap * (cols - 1)) / cols, tile = phone ? 62 : 70;
      for (let i = 0; i < rows.length; i += cols) {
        let tall = 0;
        rows.slice(i, i + cols).forEach((r, k) => {
          const x0 = pad + k * (w + gap), y0 = s.y, icon = iconFor(r.icon);
          marks.push((q) => { const fill = q.tone(r.tone); q.g.fillStyle = fill; q.round(x0, y0, tile, tile, 12); q.g.fill(); if (icon) { const n = tile * 0.6; q.g.translate(x0 + (tile - n) / 2, y0 + (tile - n) / 2); q.g.scale(n / 23, n / 23); drawIcon(q.g, icon, 0, 0, 23, onColor(fill)); } });
          const beside = phone || cols < 3, name = r.share * wide - 34 < 40 || !icon ? `${r.name} ${r.shown}` : r.name;
          tall = Math.max(tall, beside ? Math.max(tile, pair(name, r.note, x0 + tile + 22, y0 - 2, w - tile - 22)) : tile + 18 + pair(name, r.note, x0, y0 + tile + 18, w));
        });
        s.y += tall + (i + cols < rows.length ? 30 : 0);
      }
      break;
    }
    case "count": {
      const found = (p.value.match(/\d+/g) ?? []).map(Number), [a = 0, b = a] = found, part = found.length < 2 || !/\bto\b|:/.test(p.value), [one, two] = p.picture.split(/[;,]/).map((v) => pictureFor(v)), first = one ?? "person", second = two ?? first;
      const n = part ? b : a + b;
      if (!a || !b || n > 40 || (part && a > b)) { warn(`has value="${p.value}": write a count of up to 40, like 3 of 10, or 5 to 1`); return []; }
      band(() => {
        const size = s.grown([phone ? 84 : 124])[0]!, vw = m.width(p.value, `${L.weight} ${size}px ${L.family}`), beside = !phone && vw < wide * 0.55, top = s.y;
        s.put([p.value], L.weight, size, 1 + L.lead, s.y, pad, large); s.ink((q) => q.word(q.dark ? 0.36 : 0.62));
        const high = Math.round(size * (1 + L.lead)), x = beside ? pad + vw + 36 : pad, w = W - pad - x;
        const at = s.runs.length, h = pair(p.heading, p.note, x, 0, w, false, phone ? 30 : 36, 4), y0 = beside ? top + Math.max(0, (high - h) / 2) : top + high + 10;
        for (const r of s.runs.slice(at)) r.y += y0;
        s.y = Math.max(top + high, y0 + h) + 34;
        const arrow = part ? 0 : 1, all = n + arrow, most = phone ? (arrow ? 7 : 6) : 10,
          // Rows that come out even, where the count allows it.
          per = all <= most ? all : [most, most - 1, most - 2, most - 3, most - 4].find((v) => v >= 5 && all % v === 0) ?? most, gap = phone ? 14 : 18, cell = Math.min(phone ? 110 : 150, (wide - gap * (per - 1)) / per);
        for (let i = 0; i < n + arrow; i++) {
          const x0 = pad + (i % per) * (cell + gap), yy = s.y + Math.floor(i / per) * (cell + gap);
          marks.push((q) => {
            if (arrow && i === a) { q.g.strokeStyle = q.pop; q.g.lineWidth = cell * 0.09; q.g.lineCap = q.g.lineJoin = "round"; q.g.beginPath(); q.g.moveTo(x0 + cell * 0.16, yy + cell / 2); q.g.lineTo(x0 + cell * 0.84, yy + cell / 2); q.g.moveTo(x0 + cell * 0.6, yy + cell * 0.27); q.g.lineTo(x0 + cell * 0.84, yy + cell / 2); q.g.lineTo(x0 + cell * 0.6, yy + cell * 0.73); q.g.stroke(); return; }
            drawPicture(q.g, part || i < a ? first : second, x0, yy, cell, q, part && i >= a ? mixColors(q.page, q.ink, 0.2) ?? q.line : undefined);
          });
        }
        s.y += Math.ceil((n + arrow) / per) * (cell + gap) - gap;
      });
      return said;
    }
    case "bars": {
      heading();
      const rows = p.rows.map((r) => ({ name: r[0] ?? "", v: Math.max(0, amount(r[1] ?? "")), shown: r[1] ?? "", note: r[2] ?? "" })), most = Math.max(...rows.map((r) => r.v)) || 1;
      const upright = rows.length >= 4 && rows.length <= (phone ? 5 : 9) && rows.every((r) => !r.note && m.width(r.name, `500 ${z.body}px ${family}`) < wide / rows.length - 8 && m.width(r.shown, `700 ${z.body}px ${family}`) < wide / rows.length - 4);
      if (upright) {
        const high = phone ? 260 : 340, gap = phone ? 12 : 22, w = (wide - gap * (rows.length - 1)) / rows.length, base = s.y + 40 + high;
        rows.forEach((r, i) => {
          const x = pad + i * (w + gap), h = Math.max(6, high * r.v / most), top = r.v === most;
          marks.push((q) => { q.g.fillStyle = top ? q.tone(0.42) : q.tone(q.dark ? 0.82 : 0.24); q.round(x, base - h, w, h, 5); q.g.fill(); });
          s.put([r.shown], 700, z.body, 1.2, base - h - 38, x + w / 2, { center: true });
          s.put([r.name], 500, z.body, 1.2, base + 14, x + w / 2, { center: true, color: "muted" });
        });
        s.y = base + 48;
      } else rows.forEach((r, i) => {
        const thick = phone ? 34 : 44, vw = m.width(r.shown, `700 ${z.name}px ${family}`), name = s.words(r.name, wide - vw - 24, z.name, 1, 600);
        s.put([r.shown], 700, z.name, 1.2, s.y, W - pad, { right: true });
        s.y += s.put(name, 600, z.name, 1.2, s.y, pad) + 10;
        const y = s.y, top = r.v === most, w = Math.max(10, wide * r.v / most);
        marks.push((q) => { q.g.fillStyle = q.line; q.g.globalAlpha = 0.55; q.round(pad, y, wide, thick, 6); q.g.fill(); q.g.globalAlpha = 1; q.g.fillStyle = top ? q.tone(0.42) : q.tone(q.dark ? 0.72 : 0.34); q.round(pad, y, Math.max(12, w), thick, 6); q.g.fill(); });
        s.y += thick;
        if (r.note) s.y += 8 + s.put(s.words(r.note, wide, z.body, 2), 500, z.body, 1.36, s.y + 8, pad, { color: "muted" });
        s.y += i < rows.length - 1 ? 30 : 0;
      });
      break;
    }
    case "levels": {
      const way = p.rows.map(([name = "", len = "1"]) => ({ at: p.levels.findIndex((v) => v.toLowerCase() === name.toLowerCase()), len: amount(len) })).filter((q) => q.at >= 0 && q.len > 0), n = p.levels.length;
      if (way.length < 2 || n < 2) { warn("needs levels= and at least two items= named after them"); return []; }
      if (way.length < p.rows.length) warn(`has ${p.rows.length - way.length} items whose names aren't in levels=, so they aren't drawn`);
      band(() => {
        heading();
        const row = phone ? 78 : 94, label = Math.min(wide * 0.3, Math.max(...p.levels.map((v) => m.width(v, `650 ${z.body}px ${family}`))) + 30), x0 = pad + label, w = W - pad - x0, sum = way.reduce((a, q) => a + q.len, 0), thick = row * 0.58, y0 = s.y;
        const mid = (i: number) => y0 + row * (i + 0.5);
        p.levels.forEach((v, i) => { s.put(fitLines(v, label - 20, `650 ${z.body}px ${family}`, m, 1), 650, z.body, 1, mid(i) - z.body / 2, pad); marks.push((q) => { q.g.fillStyle = q.line; q.g.fillRect(x0, mid(i) - 1, w, 2); }); });
        marks.push((q) => {
          let x = x0;
          q.g.fillStyle = q.tone(0.55);
          way.forEach((v, i) => { const was = way[i - 1]; if (was) { q.g.globalAlpha = 0.6; q.g.fillRect(x - 2.5, Math.min(mid(was.at), mid(v.at)), 5, Math.abs(mid(v.at) - mid(was.at))); q.g.globalAlpha = 1; } x += w * v.len / sum; });
          x = x0;
          for (const v of way) { const long = w * v.len / sum; q.g.fillStyle = q.tone(0.14 + 0.62 * v.at / (n - 1)); q.round(x - 2.5, mid(v.at) - thick / 2, long + 5, thick, Math.min(10, (long + 5) / 2)); q.g.fill(); x += long; }
        });
        s.y += row * n + 14;
        p.axis.forEach((v, i) => s.put([v], 500, phone ? 21 : 24, 1.2, s.y, x0 + w * i / Math.max(1, p.axis.length - 1), { color: "muted", ...(i === p.axis.length - 1 && i ? { right: true } : i ? { center: true } : {}) }));
        s.y += p.axis.length ? 28 : 0;
      });
      return said;
    }
    case "map":
      band(() => layoutMap(s, p, { heading, amount, pair, name: z.name, body: z.body }, warn));
      return said;
    case "cycle": {
      // Steps that come round again: discs on a ring with arrows between, and their words beside it (under it on a phone).
      const n = p.rows.length;
      if (n < 3 || n > 8) { warn(`has ${n} items: a cycle takes 3 to 8`); return []; }
      band(() => {
        heading();
        const size = phone ? 400 : 400, r = n > 6 ? 40 : n > 4 ? 48 : 56, R = size / 2 - r, cx = phone ? W / 2 : pad + size / 2, listX = phone ? pad : pad + size + 60, w = W - pad - listX, num = phone ? 44 : 48;
        const top = s.y, at = s.runs.length, slot = marks.length, middle = pictureFor(p.picture);
        // The words first, for their height; the ring sits level with their middle.
        let y = phone ? top + size + 34 : top;
        const nums: number[] = [];
        p.rows.forEach(([name = "", note = ""], i) => { nums.push(y + num / 2); s.put([String(i + 1)], 700, 24, 1, y + num / 2 - 12, listX + num / 2, { center: true }); s.ink((q) => onColor(q.pop)); y += Math.max(num, pair(name, note, listX + num + 20, y + 4, w - num - 20)) + (i < n - 1 ? 24 : 0); });
        const high = y - top, shift = phone ? 0 : Math.max(0, (size - high) / 2), cy = phone ? top + size / 2 : top + Math.max(size, high) / 2;
        for (const run of s.runs.slice(at)) run.y += shift;
        const angle = (i: number) => -Math.PI / 2 + i * 2 * Math.PI / n, gap = (r + 16) / R;
        marks.splice(slot, 0, (q) => {
          q.g.fillStyle = q.pop;
          for (const v of nums) { q.g.beginPath(); q.g.arc(listX + num / 2, v + shift, num / 2 - 3, 0, Math.PI * 2); q.g.fill(); }
          q.g.strokeStyle = q.pop; q.g.lineWidth = 6; q.g.lineCap = q.g.lineJoin = "round";
          for (let i = 0; i < n; i++) {
            const a = angle(i) + gap, b = angle(i + 1) - gap;
            if (b - a < 0.05) continue;
            const x = cx + R * Math.cos(b), yy = cy + R * Math.sin(b), d = b + Math.PI / 2 - 0.12;
            q.g.beginPath(); q.g.arc(cx, cy, R, a, b); q.g.stroke();
            q.g.beginPath(); q.g.moveTo(x - 17 * Math.cos(d - 0.6), yy - 17 * Math.sin(d - 0.6)); q.g.lineTo(x, yy); q.g.lineTo(x - 17 * Math.cos(d + 0.6), yy - 17 * Math.sin(d + 0.6)); q.g.stroke();
          }
          if (middle) { const k = (R - r) * 1.15; drawPicture(q.g, middle, cx - k / 2, cy - k / 2, k, q); }
        });
        p.rows.forEach((row, i) => disc(cx + R * Math.cos(angle(i)), cy + R * Math.sin(angle(i)), r, i, n, iconFor(row[2])));
        s.y = phone ? y : top + Math.max(size, high);
      });
      return said;
    }
    case "figures": {
      // Several figures side by side, the first on full color.
      heading();
      const n = p.rows.length, cols = phone ? (n > 1 ? 2 : 1) : n === 3 || n > 4 ? 3 : Math.min(n, 2), gap = phone ? 16 : 22, w = (wide - gap * (cols - 1)) / cols, inner = phone ? 22 : 30;
      const size = s.grown(phone ? [58, 52, 46, 40, 35, 30] : [92, 82, 72, 64, 56, 48, 40]).find((v) => p.rows.every((r) => m.width(r[1] ?? "", `${L.weight} ${v}px ${L.family}`) <= w - inner * 2)) ?? 30;
      for (let i = 0; i < n; i += cols) {
        const row = p.rows.slice(i, i + cols), top = s.y, slot = marks.length;
        // A last row with fewer is stretched to fill the width.
        const wide1 = (wide - gap * (row.length - 1)) / row.length;
        let tall = 0;
        row.forEach(([name = "", value = "", note = ""], k) => {
          const x = pad + k * (wide1 + gap) + inner, lead = i + k === 0, room = wide1 - inner * 2;
          let y = top + inner;
          const say = (lines: string[], weight: number, px: number, line: number, color: (q: Paint) => string, more: Partial<Run> & { family?: string } = {}) => { if (lines.length) { y += s.put(lines, weight, px, line, y, x, more); s.ink(color); } };
          say(s.words(name, room, z.body, 2, 600), 600, z.body, 1.25, (q) => lead ? onColor(q.tone(q.block)) : q.muted);
          y += 6;
          say(fitLines(value, room, `${L.weight} ${size}px ${L.family}`, m, 1), L.weight, size, 1.05 + L.lead, (q) => lead ? onColor(q.tone(q.block)) : q.word(q.dark ? 0.36 : 0.62), large);
          y += note ? 6 : 0;
          say(s.words(note, room, z.body - 2, 3, 500), 500, z.body - 2, 1.34, (q) => lead ? onColor(q.tone(q.block)) : q.ink);
          tall = Math.max(tall, y + inner - top);
        });
        marks.splice(slot, 0, (q) => row.forEach((_, k) => { const x = pad + k * (wide1 + gap); q.g.fillStyle = i + k === 0 ? q.tone(q.block) : q.tint; q.g.globalAlpha = i + k === 0 ? 1 : q.dark ? 0.2 : 0.17; q.round(x, top, wide1, tall, 12); q.g.fill(); }));
        s.y = top + tall + (i + cols < n ? gap : 0);
      }
      break;
    }
    case "compare": {
      heading();
      const rows = p.rows.slice(0, 3), cols = phone ? 1 : rows.length, gap = 24, w = (wide - gap * (cols - 1)) / cols, inner = phone ? 30 : 36, top = s.y, tops: number[] = [], bottoms: number[] = [];
      rows.forEach((r, i) => {
        const x = pad + (cols === 1 ? 0 : i * (w + gap)), t = rows.length === 1 ? 0.5 : i === 0 ? 0.36 : i === rows.length - 1 ? 0.78 : 0.56, ink = (q: Paint) => onColor(q.tone(t));
        let y = cols === 1 && i ? bottoms[i - 1]! + gap : top;
        tops.push(y); y += inner;
        const size = [46, 42, 38, 34, 30].map((v) => Math.round(v * L.grow)).find((v) => wrapText(r[0] ?? "", w - inner * 2, `${L.weight} ${v}px ${L.family}`, m).length <= 1) ?? 30, font = `${L.weight} ${size}px ${L.family}`;
        y += s.put(fitLines(r[0] ?? "", w - inner * 2, font, m, 2), L.weight, size, 1.12 + L.lead, y, x + inner, large) + 18; s.ink(ink);
        for (const point of r.slice(1).filter(Boolean)) {
          const lines = s.words(point, w - inner * 2 - 26, z.body + 1, 5, 500), y1 = y;
          marks.push((q) => { q.g.fillStyle = ink(q); q.g.beginPath(); q.g.arc(x + inner + 6, y1 + (z.body + 1) * 0.68, 5.5, 0, Math.PI * 2); q.g.fill(); });
          y += s.put(lines, 500, z.body + 1, 1.34, y, x + inner + 26) + 12; s.ink(ink);
        }
        bottoms.push(y - 12 + inner);
      });
      const end = Math.max(...bottoms), slot = rows.map((_, i) => ({ x: pad + (cols === 1 ? 0 : i * (w + gap)), y: tops[i]!, h: (cols === 1 ? bottoms[i]! : end) - tops[i]!, t: rows.length === 1 ? 0.5 : i === 0 ? 0.36 : i === rows.length - 1 ? 0.78 : 0.56 }));
      marks.unshift((q) => { for (const b of slot) { q.g.fillStyle = q.tone(b.t); q.round(b.x, b.y, w, b.h, 14); q.g.fill(); } });
      s.y = end;
      break;
    }
  }
  s.y += last ? pad * 0.6 : pad * 1.05;
  s.open = true;
  return said;
}

/** Lines as even as they can be in the fewest that fit, so no word is left alone in the middle or at the end. */
function evenly(text: string, width: number, font: string, m: TextMeasurer): string[] {
  const words = text.split(/\s+/), n = words.length, count = wrapText(text, width, font, m).length;
  if (count < 2 || n > 60) return wrapText(text, width, font, m);
  const long = (a: number, b: number) => m.width(words.slice(a, b).join(" "), font), aim = Math.min(width, long(0, n) / count * 1.06);
  // best[k][i]: the least unevenness of the first i words on k lines, and where the last of them starts.
  let best: ([number, number[]] | null)[] = Array.from({ length: n + 1 }, (_, i) => i ? null : [0, []]);
  for (let k = 0; k < count; k++) {
    const next: typeof best = Array.from({ length: n + 1 }, () => null);
    for (let i = 1; i <= n; i++) for (let a = i - 1; a >= 0; a--) {
      const w = long(a, i), was = best[a];
      if (w > width) break;
      if (!was) continue;
      const cost = was[0] + (w - aim) ** 2;
      if (!next[i] || cost < next[i]![0]) next[i] = [cost, [...was[1], a]];
    }
    best = next;
  }
  const starts = best[n]?.[1];
  return starts ? starts.map((a, i) => words.slice(a, starts[i + 1] ?? n).join(" ")) : wrapText(text, width, font, m);
}

/** Points along a path of straight pieces, evenly apart. */
function spaced(path: [number, number][], gap = 24): [number, number][] {
  const out: [number, number][] = [path[0]!];
  let left = gap;
  for (let i = 1; i < path.length; i++) {
    let [x, y] = path[i - 1]!;
    const [tx, ty] = path[i]!;
    let len = Math.hypot(tx - x, ty - y);
    while (len >= left) { x += (tx - x) * left / len; y += (ty - y) * left / len; len -= left; left = gap; out.push([x, y]); }
    left -= len;
  }
  return out;
}
