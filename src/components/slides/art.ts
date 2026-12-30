/**
 * What a slide paints behind its words: the opening slide's full-color
 * background, and the fine flowing lines on it and on a big-number slide.
 *
 * Every color comes from the theme: its accent makes the background, and its
 * chart colors tint the lines, so a deck follows the host's theme or brand
 * without a spec naming a color. Chart colors in the green to teal range are
 * left out of the art: beside most accents they read as a status.
 */
import { liftUntil, lumOf, worstContrast } from "../../contrast";
import { fillSamples, richer } from "../../fills";
import { isForcedColors, SCRIM_CONTRAST } from "../../scrim";
import { accentFillOf, isDarkTheme, mixColors, parseColor, seriesColors, type Theme } from "../../theme";

const BLACK = "#000000", WHITE = "#FFFFFF";
const mix = (a: string, b: string, k: number): string => mixColors(a, b, k) ?? a;

/** An opening slide's background: a gradient from its bottom left (deep, where the title is) to its top right. */
export interface Cover { deep: string; mid: string; bright: string; text: string }

/** Above this luminance, white words can't sit on an accent without turning it muddy: the cover is light, with dark words. */
const LIGHT_ACCENT = 0.42;

function coverOf(theme: Theme): Cover | null {
  if (isForcedColors(theme)) return null;
  const own = accentFillOf(theme);
  const lum = lumOf(own);
  if (lum === null || mixColors(own, BLACK, 0.5) === null) return null;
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

const covers = new WeakMap<Theme, { theme: Theme; cover: Cover | null; art: Art }>();
/** For a theme made by coverTheme: what to paint under it. */
const madeFrom = new WeakMap<Theme, { cover: Cover; art: Art }>();

/** The cover a coverTheme theme goes on, or undefined for any other theme. */
export const coverSource = (theme: Theme): { cover: Cover; art: Art } | undefined => madeFrom.get(theme);

/** The theme for everything on an opening slide: words in the cover's text color, quiet ones lifted until they read. */
export function coverTheme(theme: Theme): Theme {
  // An opening slide's own theme stays as it is.
  if (madeFrom.has(theme)) return theme;
  const known = covers.get(theme);
  if (known) return known.theme;
  const cover = coverOf(theme), art = artOf(theme);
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
  covers.set(theme, { theme: out, cover, art });
  return out;
}

/** The colors the art is drawn in: the accent, and the chart colors nearest to and furthest from it. */
export interface Art { main: string; near: string; far: string }

function hueOf(color: string): number | null {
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
export function paintFlow(g: CanvasRenderingContext2D, x0: number, y0: number, f: Flow, stops: readonly [string, string, string]): void {
  const w = f.width;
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
    for (let x = -8; x <= w + 12; x += 12) {
      const k = x / w;
      const spread = f.height * (0.18 + 0.82 * Math.pow(Math.sin(k * 2.5 + 0.35), 2));
      const y = f.y + Math.sin(k * 4.1 + 0.6) * f.swing - k * f.rise + u * spread + Math.sin(k * 7 + u * 5) * 12;
      if (x < 0) g.moveTo(x0 + x, y0 + y); else g.lineTo(x0 + x, y0 + y);
    }
    g.stroke();
  }
  g.restore();
}

/** An opening slide's background, inside the slide's own clip. */
export function paintCover(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, cover: Cover, art: Art): void {
  const bg = g.createLinearGradient(x, y + h, x + w * 0.9, y - h * 0.1);
  bg.addColorStop(0, cover.deep);
  bg.addColorStop(0.5, cover.mid);
  bg.addColorStop(1, cover.bright);
  g.fillStyle = bg;
  g.fillRect(x, y, w, h);
  const light = cover.text !== WHITE;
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
  paintFlow(g, x, y, { lines: 54, y: h * 0.36, height: h * 0.6, swing: 48, rise: 56, alpha: light ? 0.6 : 0.85, width: w }, [line, light ? cover.text : mix(line, WHITE, 0.6), end]);
}
