/** Large type that fits, for slides and designs: the same rules whatever shape they're drawn on. */
import { balanceText, fitLines, wrapText, type TextMeasurer } from "../../text";

/** Large type is set tighter, as a share of its size. */
export const TRACK = -0.035;

/**
 * The largest size that keeps a title to two lines (`most`, three unless
 * given, from `three` down) without breaking a word; at the smallest, it's cut there.
 */
export function fitTitle(text: string, width: number, sizes: readonly number[], three: number, family: string, m: TextMeasurer, most = 3, weight = 700): { size: number; lines: string[] } {
  const font = (s: number) => `${weight} ${s}px ${family}`;
  for (const size of sizes) {
    if (text.split(/\s+/).some((w) => m.width(w, font(size)) > width)) continue;
    const lines = wrapText(text, width, font(size), m);
    // Balanced, so no word is left alone on the last line.
    if (lines.length > (size <= three ? most : 2)) continue;
    const set = joined(balanceText(text, width, font(size), m), (l) => m.width(l, font(size)) <= width);
    if (set.slice(0, -1).some((l) => / [&+]$/.test(l)) && size > sizes[Math.min(3, sizes.length - 1)]!) continue;
    return { size, lines: set };
  }
  const size = sizes[sizes.length - 1]!;
  return { size, lines: fitLines(text, width, font(size), m, most) };
}

/** "Maya & Daniel" breaks before the "&", never after it, where the next line has room. */
function joined(lines: string[], fits: (line: string) => boolean): string[] {
  const out = [...lines];
  for (let i = 0; i < out.length - 1; i++) {
    const end = / ([&+])$/.exec(out[i]!);
    if (!end || !fits(`${end[1]} ${out[i + 1]}`)) continue;
    out[i] = out[i]!.slice(0, -2);
    out[i + 1] = `${end[1]} ${out[i + 1]}`;
  }
  return out;
}

/** A figure with its unit ("9 h", "3 h 12 min") set close: at this size a full space is a hole. */
export const closeUnits = (v: string): string => v.replace(/(\d) (?=\p{L})/gu, "$1\u2009");

/** Draw with letters `px` apart (tighter when negative). Text is measured untracked, so it always fits; a browser without letterSpacing draws it as is. */
export function tracked(g: CanvasRenderingContext2D, px: number, draw: () => void): void {
  const spaced = g as CanvasRenderingContext2D & { letterSpacing?: string };
  if (px) spaced.letterSpacing = `${px}px`;
  draw();
  if (px) spaced.letterSpacing = "0px";
}
