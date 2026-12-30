/**
 * What a slide or a design (a business card) paints behind its words: a
 * full-color background with fine flowing lines on it.
 *
 * Every color comes from the theme: its accent makes the background, and its
 * chart colors tint the lines, so a deck follows the host's theme or brand
 * without a spec naming a color. Chart colors in the green to teal range are
 * left out of the art: beside most accents they read as a status.
 */
import { liftUntil, lumOf, worstContrast } from "../../contrast";
import { fillSamples, richer } from "../../fills";
import { isForcedColors, SCRIM_CONTRAST } from "../../scrim";
import type { Rect } from "../../types";
import { accentFillOf, isDarkTheme, mixColors, parseColor, seriesColors, type Theme } from "../../theme";

const BLACK = "#000000", WHITE = "#FFFFFF";
const mix = (a: string, b: string, k: number): string => mixColors(a, b, k) ?? a;

/** An opening slide's background: a gradient from its bottom left (deep, where the title is) to its top right. */
export interface Cover { deep: string; mid: string; bright: string; text: string }

/** How a cover uses the accent: at full strength, almost black with a hint of it, or a pale wash of it. */
export type Tone = "full" | "deep" | "pale";

/** Above this luminance, white words can't sit on an accent without turning it muddy: the cover is light, with dark words. */
const LIGHT_ACCENT = 0.42;

function coverOf(theme: Theme, tone: Tone): Cover | null {
  if (isForcedColors(theme)) return null;
  // On a mood's page the accent was moved to read there; a panel takes the color it came from.
  const own = pageFrom.get(theme)?.art.main ?? accentFillOf(theme);
  const lum = lumOf(own);
  if (lum === null || mixColors(own, BLACK, 0.5) === null) return null;
  if (tone === "pale") {
    const deep = mix(own, WHITE, 0.8), mid = mix(own, WHITE, 0.86), bright = mix(own, WHITE, 0.74);
    return { deep, mid, bright, text: liftUntil(mix(own, BLACK, 0.62), BLACK, [deep, mid, bright], 7) };
  }
  if (tone === "deep") return { deep: mix(own, BLACK, 0.88), mid: mix(own, BLACK, 0.8), bright: mix(own, BLACK, 0.6), text: WHITE };
  const dark = isDarkTheme(theme);
  if (!dark && lum > LIGHT_ACCENT) {
    const deep = own, bright = mix(own, WHITE, 0.45), mid = mix(own, WHITE, 0.15);
    return { deep, mid, bright, text: liftUntil(mix(own, BLACK, 0.8), BLACK, fillSamples(deep, bright), 7) };
  }
  // A dark theme's accent is often a pastel: deepened and enriched first, so the cover is a color and not a tint.
  let base = lum > 0.25 ? richer(mix(own, BLACK, 0.3), 1.4) ?? own : own;
  if (dark) base = mix(base, BLACK, 0.12);
  // Deeper a step at a time until white reads across the part words can reach.
  for (let i = 0; i < 12 && worstContrast(WHITE, [mix(base, BLACK, 0.3), base]) < 3.6; i++) base = mix(base, BLACK, 0.06);
  let mid = mix(base, BLACK, 0.34);
  for (let i = 0; i < 12 && worstContrast(WHITE, [mid]) < 7; i++) mid = mix(mid, BLACK, 0.08);
  return { deep: mix(base, BLACK, dark ? 0.78 : 0.68), mid, bright: base, text: WHITE };
}

const covers = new WeakMap<Theme, Map<Tone, Theme>>();
/** For a theme made by coverTheme: what to paint under it. */
const madeFrom = new WeakMap<Theme, { cover: Cover; art: Art }>();

/** The cover a coverTheme theme goes on, or undefined for any other theme. */
export const coverSource = (theme: Theme): { cover: Cover; art: Art } | undefined => madeFrom.get(theme);

/** The theme for everything on an opening slide: words in the cover's text color, quiet ones lifted until they read. */
export function coverTheme(theme: Theme, tone: Tone = "full"): Theme {
  // An opening slide's own theme stays as it is.
  if (madeFrom.has(theme)) return theme;
  let per = covers.get(theme);
  if (!per) covers.set(theme, (per = new Map()));
  const known = per.get(tone);
  if (known) return known;
  const cover = coverOf(theme, tone), art = artOf(theme);
  let out = theme;
  if (cover) {
    const bgs = fillSamples(cover.deep, cover.mid);
    const lift = (color: string, min = SCRIM_CONTRAST) => liftUntil(color, cover.text, bgs, min);
    const c = theme.colors, quiet = lift(mix(cover.mid, cover.text, 0.76));
    const colors: Theme["colors"] = {
      ...c, surface: cover.mid, raised: cover.mid, ink: cover.text, muted: quiet,
      line: mix(cover.mid, cover.text, 0.28), control: lift(mix(cover.mid, cover.text, 0.5), 3),
      accent: cover.text, accent2: cover.text, accentFill: cover.text, onAccent: cover.mid, focus: cover.text,
      good: lift(c.good), warn: lift(c.warn), bad: lift(c.bad),
      series1: lift(c.series1, 3), series2: lift(c.series2, 3), series3: lift(c.series3, 3),
      series4: lift(c.series4, 3), series5: lift(c.series5, 3), series6: lift(c.series6, 3),
    };
    out = { ...theme, colors };
    madeFrom.set(out, { cover, art });
  }
  per.set(tone, out);
  return out;
}

const pages = new WeakMap<Theme, Map<string, Theme>>();
/** For a theme made by pageTheme: the colors its page and any art on it are painted in. */
const pageFrom = new WeakMap<Theme, { cover: Cover; art: Art; to: string }>();

/** The page a pageTheme theme is for, or undefined for any other theme. */
export const pageSource = (theme: Theme): { cover: Cover; art: Art; to: string } | undefined => pageFrom.get(theme);

/**
 * The theme for a slide inside a deck with a mood: a deep page or a soft one,
 * tinted with `color` (the accent unless given). Unlike a cover's, the accent
 * and the chart colors stay colors, moved just far enough to read on the page.
 */
export function pageTheme(theme: Theme, kind: "deep" | "soft", color?: string): Theme {
  if (isForcedColors(theme) || pageFrom.has(theme)) return theme;
  const own = color ?? accentFillOf(theme), key = `${kind}:${own}`;
  let per = pages.get(theme);
  if (!per) pages.set(theme, (per = new Map()));
  const known = per.get(key);
  if (known) return known;
  const c = theme.colors, dark = kind === "deep" || isDarkTheme(theme);
  let from: string, to: string;
  if (kind === "deep") { from = mix(own, BLACK, 0.88); to = mix(own, BLACK, 0.8); }
  else if (dark) { from = mix(c.raised, own, 0.1); to = mix(c.raised, own, 0.2); }
  else { from = mix(own, WHITE, 0.93); to = mix(own, WHITE, 0.86); }
  if (mixColors(from, to, 0.5) === null) return theme;
  const mid = mix(from, to, 0.5), bgs = [from, mid, to], ink = dark ? WHITE : liftUntil(mix(own, BLACK, 0.78), BLACK, bgs, 9);
  const lift = (v: string, min: number) => liftUntil(v, dark ? WHITE : BLACK, bgs, min);
  const accent = lift(own, SCRIM_CONTRAST), fill = lift(own, 3);
  const colors: Theme["colors"] = {
    ...c, surface: mid, raised: mid, ink, muted: lift(mix(mid, ink, 0.62), SCRIM_CONTRAST), line: mix(mid, ink, 0.18), control: lift(mix(mid, ink, 0.45), 3),
    accent, accent2: accent, accentFill: fill, onAccent: worstContrast(WHITE, [accent]) >= SCRIM_CONTRAST ? WHITE : mix(own, BLACK, 0.85), focus: accent,
    good: lift(c.good, SCRIM_CONTRAST), warn: lift(c.warn, SCRIM_CONTRAST), bad: lift(c.bad, SCRIM_CONTRAST),
    series1: fill, series2: lift(c.series2, 3), series3: lift(c.series3, 3), series4: lift(c.series4, 3), series5: lift(c.series5, 3), series6: lift(c.series6, 3),
  };
  const out: Theme = { ...theme, colors };
  // White text marks the cover as dark, which is how the art tells the two apart.
  pageFrom.set(out, { cover: { deep: from, mid, bright: dark ? mix(own, BLACK, 0.5) : mix(own, WHITE, 0.75), text: dark ? WHITE : ink }, art: { ...artOf(theme), main: own }, to });
  per.set(key, out);
  return out;
}

/** The accent and the chart colors that go with it (never green or teal, nor the golds that turn olive on a dark page), for a deck whose slides take turns with them. */
export function pageColors(theme: Theme): string[] {
  const main = accentFillOf(theme);
  return [main, ...seriesColors(theme).slice(1).filter((s) => { const h = hueOf(s); return h !== null && (h < 40 || h > 210); })];
}

/** The colors the art is drawn in: the accent, and the chart colors nearest to and furthest from it. */
export interface Art { main: string; near: string; far: string }

export function hueOf(color: string): number | null {
  const p = parseColor(color);
  if (!p) return null;
  const [r, g, b] = p, max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (d < 40) return null;
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return h * 60;
}

export function artOf(theme: Theme): Art {
  const main = accentFillOf(theme), at = hueOf(main);
  const apart = (h: number) => (at === null ? h : Math.min(Math.abs(h - at), 360 - Math.abs(h - at)));
  const found = seriesColors(theme)
    .map((color) => ({ color, hue: hueOf(color) }))
    .filter((s): s is { color: string; hue: number } => s.hue !== null && (s.hue < 70 || s.hue > 195) && apart(s.hue) > 18)
    .sort((a, b) => apart(a.hue) - apart(b.hue));
  return { main, near: found[0]?.color ?? main, far: found[found.length - 1]?.color ?? main };
}

/** Where the lines run, in design pixels from the slide's top left. */
export interface Flow { lines: number; y: number; height: number; swing: number; rise: number; alpha: number; width: number }

/** Fine lines flowing left to right, spreading and drawing together; clear on the left, where the words are. */
export function paintFlow(g: CanvasRenderingContext2D, x0: number, y0: number, f: Flow, stops: readonly [string, string, string], t = 1): void {
  if (t <= 0) return;
  // The lines draw themselves from the left.
  const w = f.width, end = (w + 12) * (0.12 + 0.88 * t);
  const fade = g.createLinearGradient(x0, 0, x0 + w, 0);
  const p = parseColor(stops[0]) ?? [0, 0, 0, 1];
  fade.addColorStop(0, `rgba(${Math.round(p[0])}, ${Math.round(p[1])}, ${Math.round(p[2])}, 0)`);
  fade.addColorStop(0.4, stops[0]);
  fade.addColorStop(0.72, stops[1]);
  fade.addColorStop(1, stops[2]);
  g.save();
  g.strokeStyle = fade;
  g.lineCap = "round";
  const alpha = g.globalAlpha;
  for (let i = 0; i < f.lines; i++) {
    const u = i / Math.max(1, f.lines - 1) - 0.5;
    g.globalAlpha = alpha * f.alpha * (0.25 + 0.75 * Math.pow(Math.max(0, Math.cos(u * Math.PI)), 0.8));
    g.lineWidth = i % 9 === 0 ? 1.8 : 0.85;
    g.beginPath();
    for (let x = -8; x <= end; x += 12) {
      const k = x / w;
      const spread = f.height * (0.18 + 0.82 * Math.pow(Math.sin(k * 2.5 + 0.35), 2));
      const y = f.y + Math.sin(k * 4.1 + 0.6) * f.swing - k * f.rise + u * spread + Math.sin(k * 7 + u * 5) * 12;
      if (x < 0) g.moveTo(x0 + x, y0 + y); else g.lineTo(x0 + x, y0 + y);
    }
    g.stroke();
  }
  g.restore();
}

/** What a cover is decorated with. */
export const ART_KINDS = ["flow", "disc", "blocks", "blobs", "dots", "letter"] as const;
export type ArtKind = (typeof ART_KINDS)[number];

/** What art needs to know about the words on it. */
export interface Around {
  /** Where words are, in the same coordinates as the cover: solid shapes keep out of these. */
  avoid?: readonly Rect[];
  /** The letter the "letter" art draws, and its typeface. */
  initial?: string;
  family?: string;
  /** Only a panel beside or above the words, so the art may fill it. */
  panel?: boolean;
  /** Small and quiet in the top right corner, on a slide whose words are the point. */
  corner?: boolean;
  /** How far the art has come in, 0 to 1 (1 unless given). */
  t?: number;
}

interface Scene { g: CanvasRenderingContext2D; x: number; y: number; w: number; h: number; cover: Cover; art: Art; light: boolean; around: Around; t: number }

/** A cover's background, inside the clip of the piece it's on. */
export function paintCover(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, cover: Cover, art: Art, kind: ArtKind = "flow", around: Around = {}): void {
  const bg = g.createLinearGradient(x, y + h, x + w * 0.9, y - h * 0.1);
  bg.addColorStop(0, cover.deep);
  bg.addColorStop(0.5, cover.mid);
  bg.addColorStop(1, cover.bright);
  g.fillStyle = bg;
  g.fillRect(x, y, w, h);
  paintArt(g, x, y, w, h, cover, art, kind, around);
}

/** The art alone, over a background already painted. */
export function paintArt(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, cover: Cover, art: Art, kind: ArtKind, around: Around = {}): void {
  const light = cover.text !== WHITE, t = around.t ?? 1;
  // In a corner a giant letter or a whole disc is too much.
  const drawn = !around.corner ? kind : kind === "letter" ? "flow" : kind === "disc" ? "blobs" : kind;
  if (drawn !== "flow") {
    const scene: Scene = { g, x, y, w, h, cover, art, light, around, t };
    g.save();
    ({ disc: paintDisc, blocks: paintBlocks, blobs: paintBlobs, dots: paintDots, letter: paintLetter })[drawn](scene);
    g.restore();
    return;
  }
  if (around.corner) {
    const line = light ? mix(cover.mid, cover.text, 0.5) : mix(art.main, WHITE, 0.35);
    paintFlow(g, x, y, { lines: 26, y: h * 0.12, height: h * 0.3, swing: h * 0.05, rise: h * 0.05, alpha: 0.5, width: w }, [line, art.near, light ? art.far : mix(art.far, WHITE, 0.3)], t);
    return;
  }
  // A soft glow in the chart color nearest the accent, in the corner away from the words.
  const p = parseColor(light ? mix(art.near, WHITE, 0.3) : art.near) ?? [0, 0, 0, 1];
  const tint = (a: number) => `rgba(${Math.round(p[0])}, ${Math.round(p[1])}, ${Math.round(p[2])}, ${a})`;
  const glow = g.createRadialGradient(x + w * 0.98, y + h * 0.16, 0, x + w * 0.98, y + h * 0.16, w * 0.5);
  glow.addColorStop(0, tint(light ? 0.45 : 0.75));
  glow.addColorStop(0.5, tint(light ? 0.16 : 0.26));
  glow.addColorStop(1, tint(0));
  g.fillStyle = glow;
  g.fillRect(x, y, w, h);
  const line = light ? mix(cover.deep, cover.text, 0.55) : mix(cover.bright, WHITE, 0.45);
  const end = light ? mix(art.far, cover.text, 0.2) : mix(art.far, WHITE, 0.35);
  paintFlow(g, x, y, { lines: 54, y: h * 0.36, height: h * 0.6, swing: h * 0.089, rise: h * 0.104, alpha: light ? 0.6 : 0.85, width: w }, [line, light ? cover.text : mix(line, WHITE, 0.6), end], t);
}

const rgba = (color: string, a: number): string => {
  const p = parseColor(color) ?? [0, 0, 0, 1];
  return `rgba(${Math.round(p[0])}, ${Math.round(p[1])}, ${Math.round(p[2])}, ${a})`;
};

/** A chart color for a large shape words may run over: deepened until large type reads on it, or softened on a light cover. */
function under(color: string, light: boolean): string {
  if (light) return mix(color, WHITE, 0.4);
  let out = color;
  for (let i = 0; i < 12 && worstContrast(WHITE, [out]) < 3.4; i++) out = mix(out, BLACK, 0.07);
  return richer(out, 1.15) ?? out;
}

/** A large disc lit from its top, sinking into the background, with fine rings spreading from it. */
function paintDisc({ g, x, y, w, h, cover, art, light, t }: Scene): void {
  // Rises into place.
  g.globalAlpha *= Math.min(1, t * 1.6);
  g.translate(0, h * 0.14 * (1 - t));
  const tall = h > w * 1.1, r = tall ? Math.min(w * 0.4, h * 0.34) : h * 0.37;
  const cx = x + w * (tall ? 0.62 : 0.72), cy = y + h * (tall ? 0.33 : 0.46);
  const glow = g.createRadialGradient(cx, cy, r * 0.6, cx, cy, r * 2.1);
  glow.addColorStop(0, rgba(art.near, light ? 0.24 : 0.5));
  glow.addColorStop(1, rgba(art.near, 0));
  g.fillStyle = glow;
  g.fillRect(x, y, w, h);
  g.lineWidth = 1.2;
  for (let i = 1; i <= 16; i++) {
    g.strokeStyle = rgba(light ? cover.text : mix(cover.bright, WHITE, 0.6), 0.42 * (1 - i / 17));
    g.beginPath();
    g.arc(cx, cy, r + i * r * 0.085, 0, Math.PI * 2);
    g.stroke();
  }
  const disc = g.createLinearGradient(cx + r * 0.3, cy - r, cx - r * 0.3, cy + r);
  disc.addColorStop(0, under(art.far, light));
  disc.addColorStop(0.5, under(art.near, light));
  disc.addColorStop(1, light ? cover.deep : cover.mid);
  g.fillStyle = disc;
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.fill();
}

/** Square tiles of simple shapes stepping down from the top right corner, clear of the words. */
function paintBlocks({ g, x, y, w, h, cover, art, light, around, t }: Scene): void {
  const panel = !!around.panel, s = panel ? Math.min(w / 2, h / (h > w ? 3 : 2)) : Math.min(w, h) / (around.corner ? 6.4 : 5.6), steps = panel ? 99 : around.corner ? 3 : 5;
  const inks = [art.far, art.near, light ? cover.text : mix(cover.bright, WHITE, 0.82), art.main, light ? mix(art.main, WHITE, 0.55) : cover.deep];
  const clear = (tx: number, ty: number) => !(around.avoid ?? []).some((a) => tx < a.x + a.w && tx + s > a.x && ty < a.y + a.h && ty + s > a.y);
  // A column stops at the first words it meets, so no tile is left on its own below them.
  const stopped = new Set<number>(), stops = !panel || h > w;
  for (let row = 0; row * s < h; row++) {
    for (let col = 0; col * s < w; col++) {
      if (row + col >= steps || stopped.has(col)) continue;
      const tx = x + w - (col + 1) * s, ty = y + row * s;
      // Beside words in a wide panel, the row ends there: no sliver of a tile on their far side.
      if (!clear(tx, ty)) { if (stops) { stopped.add(col); continue; } break; }
      // A fixed walk through the inks and shapes: neighbours differ, and the same piece always looks the same.
      // They land one after another from the corner.
      const landed = Math.min(1, Math.max(0, t * 1.9 - ((row + col) / (panel ? 6 : steps)) * 0.9));
      if (landed <= 0) continue;
      const back = inks[(row * 2 + col * 3) % inks.length]!, front = inks[(row * 2 + col * 3 + 1 + (row + col) % 3) % inks.length]!;
      g.save();
      g.beginPath();
      g.rect(tx + (s / 2) * (1 - landed), ty + (s / 2) * (1 - landed), (s + 0.5) * landed, (s + 0.5) * landed);
      g.clip();
      g.fillStyle = back;
      g.fillRect(tx, ty, s + 0.5, s + 0.5);
      g.fillStyle = front;
      g.beginPath();
      switch ((row * 3 + col * 2) % 7) {
        case 0: g.moveTo(tx, ty); g.arc(tx, ty, s, 0, Math.PI / 2); break;
        case 1: g.arc(tx + s / 2, ty + s / 2, s * 0.34, 0, Math.PI * 2); break;
        case 2: g.moveTo(tx + s, ty + s); g.arc(tx + s, ty + s, s, Math.PI, Math.PI * 1.5); break;
        case 3: g.arc(tx + s / 2, ty + s, s / 2, Math.PI, Math.PI * 2); break;
        case 4: g.moveTo(tx + s, ty); g.arc(tx + s, ty, s, Math.PI / 2, Math.PI); break;
        case 5: g.moveTo(tx, ty + s); g.lineTo(tx + s, ty + s); g.lineTo(tx + s, ty); break;
        default: for (let i = 0; i < 4; i++) g.rect(tx, ty + (i * s) / 4, s, s / 8);
      }
      g.fill();
      g.restore();
    }
  }
}

/** Large soft shapes drifting in from the right, each lit from above. */
function paintBlobs({ g, x, y, w, h, cover, art, light, around, t }: Scene): void {
  const corner = !!around.corner, m = Math.min(w, h) * (corner ? 0.62 : 1) * (0.8 + 0.2 * t);
  g.globalAlpha *= Math.min(1, t * 1.4) * (corner ? 0.6 : 1);
  const blob = (cx: number, cy: number, r: number, turn: number, from: string, to: string) => {
    g.beginPath();
    for (let i = 0; i <= 96; i++) {
      const a = (i / 96) * Math.PI * 2, k = r * (1 + 0.17 * Math.sin(2 * a + turn) + 0.09 * Math.sin(3 * a - turn * 1.7));
      const px = cx + k * Math.cos(a), py = cy + k * Math.sin(a);
      if (i) g.lineTo(px, py); else g.moveTo(px, py);
    }
    const lit = g.createLinearGradient(cx + r * 0.4, cy - r, cx - r * 0.4, cy + r);
    lit.addColorStop(0, from);
    lit.addColorStop(1, to);
    g.fillStyle = lit;
    g.fill();
  };
  const near = under(art.near, light), far = under(art.far, light), base = light ? cover.bright : cover.mid;
  if (corner) y -= h * 0.1;
  blob(x + w * (corner ? 0.9 : 0.72), y + h * (corner ? 0.1 : 0.16), m * 0.62, 0.6, light ? mix(art.main, WHITE, 0.62) : cover.bright, base);
  blob(x + w * 0.98, y + h * 0.3, m * 0.44, 2.2, near, mix(near, base, 0.7));
  blob(x + w * 0.86, y + h * 0.02, m * 0.27, 4.1, far, mix(far, near, 0.6));
}

/** Dots that swell toward the top right corner, like a printed halftone. */
function paintDots({ g, x, y, w, h, cover, art, light, around, t }: Scene): void {
  const step = Math.min(w, h) / 22, reach = Math.hypot(w, h) * (around.panel ? 0.95 : around.corner ? 0.42 : 0.72);
  const ink = g.createLinearGradient(x + w, y, x + w * 0.2, y + h * 0.6);
  ink.addColorStop(0, light ? art.far : mix(art.far, WHITE, 0.12));
  ink.addColorStop(0.55, light ? art.near : mix(art.near, WHITE, 0.12));
  ink.addColorStop(1, light ? art.main : mix(cover.bright, WHITE, 0.35));
  g.fillStyle = ink;
  g.beginPath();
  for (let row = 0; row * step < h + step; row++) {
    for (let col = 0; col * step < w + step; col++) {
      const px = x + w - (col + (row % 2) / 2) * step, py = y + row * step;
      const r = step * 0.52 * Math.pow(Math.max(0, 1 - Math.hypot(x + w - px, py - y) / reach), 1.15) * Math.min(1, Math.max(0, t * 2 - Math.hypot(x + w - px, py - y) / reach));
      if (r < 0.7 || (around.avoid ?? []).some((a) => px > a.x - step && px < a.x + a.w + step * 0.6 && py > a.y - step * 0.6 && py < a.y + a.h + step * 0.6)) continue;
      g.moveTo(px + r, py);
      g.arc(px, py, r, 0, Math.PI * 2);
    }
  }
  g.fill();
}

/** One giant letter running off the top right, fading toward the words. */
function paintLetter({ g, x, y, w, h, cover, art, light, around, t }: Scene): void {
  g.globalAlpha *= Math.min(1, t * 1.4);
  g.translate(w * 0.06 * (1 - t), 0);
  // Behind words it's held back toward the background, so it never competes with them.
  const back = around.panel ? 0.15 : 0.5, near = mix(under(art.near, light), cover.mid, back), far = mix(under(art.far, light), cover.mid, back * 0.6);
  const face = (px: number) => `700 ${Math.round(px)}px ${around.family ?? "sans-serif"}`;
  let size = Math.min(h * 1.25, w * 1.25);
  g.font = face(size);
  // A wide letter (W, M) is brought down to leave the left side open.
  const wide = g.measureText(around.initial ?? "").width;
  if (wide > w * 0.82) size *= (w * 0.82) / wide;
  const ink = g.createLinearGradient(x + w, y, x + w - size * 0.75, y + size * 0.85);
  ink.addColorStop(0, far);
  ink.addColorStop(0.45, near);
  ink.addColorStop(1, cover.mid);
  g.fillStyle = ink;
  g.font = face(size);
  g.textAlign = "right";
  g.textBaseline = "alphabetic";
  g.fillText(around.initial ?? "", x + w * 1.05, y + size * 0.78);
}
