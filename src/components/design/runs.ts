/** Lines of words placed by the engine on a slide or design: what they say, where they go, and which background they're on. */
import { liftUntil } from "../../contrast";
import { SCRIM_CONTRAST } from "../../scrim";
import type { TextMeasurer } from "../../text";
import type { Theme } from "../../theme";
import type { Rect } from "../../types";
import { tracked, TRACK } from "./fit";

/** A run of lines as drawn: its left edge (or right, for align right) and first line's middle, in design pixels. */
export interface Run {
  lines: string[]; font: string; size: number; lh: number; x: number; y: number;
  color: "ink" | "muted" | "accent"; on: "card" | "cover"; right?: boolean; tight?: boolean;
  /** The company's name, which a host's logo takes the place of. */
  brand?: boolean;
  /** On a slide: its turn as the slide comes in (0 first). With `each`, every line takes the next turn. */
  turn?: number; each?: boolean;
  /** x is the lines' middle. */
  center?: boolean;
  /** How much closer the letters sit, as a share of the size, in a typeface of its own (TRACK unless given). */
  track?: number;
}

/** The accent for words on a plain card: a pale brand color (yellow) is deepened until it reads. */
export const accentWords = (theme: Theme): string => liftUntil(theme.colors.accent, theme.colors.ink, [theme.colors.raised], SCRIM_CONTRAST);

/** Adds runs to a list; gives back how tall each came out. */
export function runner(runs: Run[], family: string) {
  return (lines: string[], weight: number, s: number, lead: number, top: number, x: number, { family: own, ...rest }: Partial<Run> & { family?: string } = {}): number => {
    const lh = Math.round(s * lead);
    if (lines.length) runs.push({ lines, font: `${weight} ${s}px ${own ?? family}`, size: s, lh, x, y: top + lh / 2, color: "ink", on: "card", ...rest });
    return lines.length * lh;
  };
}

/** The space a run takes, with a margin around it, for art that keeps clear of words. */
export function roomOf(r: Run, margin: number, m: TextMeasurer): Rect {
  const w = Math.max(...r.lines.map((l) => m.width(l, r.font) + (r.tight && r.size >= 60 ? (r.track ?? TRACK) * r.size * l.length : 0)));
  return { x: (r.right ? r.x - w : r.center ? r.x - w / 2 : r.x) - margin, y: r.y - r.lh / 2 - margin * 0.4, w: w + margin * 2, h: r.lines.length * r.lh + margin * 0.8 };
}

/** How far a line is from its place, and how clear, while a slide comes in. */
export interface Arriving { alpha: number; dx: number; dy: number }

/** Draws runs from (ox, oy): those on the card in `card`'s colors, those on color or a photo in `cover`'s. */
export function paintRuns(g: CanvasRenderingContext2D, ox: number, oy: number, runs: readonly Run[], card: Theme, cover: Theme, arriving?: (turn: number) => Arriving): void {
  g.textBaseline = "middle";
  for (const r of runs) {
    g.font = r.font;
    g.textAlign = r.right ? "right" : r.center ? "center" : "left";
    g.fillStyle = r.on === "cover" ? cover.colors[r.color] : r.color === "accent" ? accentWords(card) : card.colors[r.color];
    tracked(g, r.tight ? r.size * (r.track ?? (r.size >= 60 ? TRACK : -0.02)) : 0, () => r.lines.forEach((line, i) => {
      const a = arriving?.((r.turn ?? 0) + (r.each ? i : 0));
      if (a && a.alpha <= 0) return;
      const alpha = g.globalAlpha;
      if (a) g.globalAlpha = alpha * a.alpha;
      g.fillText(line, ox + r.x + (a?.dx ?? 0), oy + r.y + r.lh * i + (a?.dy ?? 0));
      g.globalAlpha = alpha;
    }));
  }
  g.textAlign = "left";
}
