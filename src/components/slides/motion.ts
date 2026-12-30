/**
 * How a slide comes in the first time it's seen: its words, figure, rows and
 * panel take short turns, in reading order. Everything runs on the engine's
 * clock (PaintContext.progress), which plays each slide once, starts when it's
 * in sight, and is over at once with reduced motion or in a saved picture.
 */
import type { PaintContext } from "../../component";
import { easeOut } from "../../ghost";
import type { Mood } from "../design/looks";
import type { Arriving } from "../design/runs";
import type { Box } from "../../types";

/** Every slide is at rest by then, however many parts it has. */
export const ENTRANCE_MS = 950;

interface Tempo { gap: number; ms: number; rise: number; spring?: boolean }
/** Soft moods take their time, bold is quick, playful overshoots a little. */
const TEMPO: Record<Mood | "plain", Tempo> = {
  plain: { gap: 90, ms: 420, rise: 18 },
  calm: { gap: 110, ms: 560, rise: 12 },
  elegant: { gap: 120, ms: 560, rise: 10 },
  bold: { gap: 60, ms: 300, rise: 30 },
  playful: { gap: 80, ms: 460, rise: 26, spring: true },
};

/** Past 1 and back: a small bounce. */
const spring = (t: number): number => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2);

export interface Entrance {
  /** Whether the slide is at rest. */
  done: boolean;
  /** A turn's progress, 0 to 1, eased (never past 1). */
  at(turn: number): number;
  /** Like `at`, over most of the entrance: for a figure counting up, which has to be seen to. */
  long(turn: number): number;
  /** Where a line whose turn this is should be drawn, and how clear. */
  words(turn: number): Arriving;
}

const REST: Arriving = { alpha: 1, dx: 0, dy: 0 };
const STILL: Entrance = { done: true, at: () => 1, long: () => 1, words: () => REST };

/** The entrance of a slide with this many turns, as it is this frame. */
export function entranceOf(box: Box, ctx: PaintContext, mood: Mood | undefined, turns: number, still: boolean): Entrance {
  if (still || !ctx.motion) return STILL;
  const p = ctx.progress(box, "slide", ENTRANCE_MS, "linear");
  if (p >= 1) return STILL;
  const { gap: usual, ms, rise, spring: springs } = TEMPO[mood ?? "plain"];
  // Many parts take closer turns, so the last is still in place in time.
  const gap = Math.min(usual, (ENTRANCE_MS - ms) / Math.max(1, turns - 1)), now = p * ENTRANCE_MS;
  const raw = (turn: number) => Math.min(1, Math.max(0, (now - turn * gap) / ms));
  return {
    done: false,
    at: (turn) => easeOut(raw(turn)),
    long: (turn) => easeOut(Math.min(1, Math.max(0, (now - turn * gap) / (ENTRANCE_MS * 0.95 - turn * gap)))),
    words: (turn) => {
      const t = raw(turn), e = springs ? spring(t) : easeOut(t);
      return { alpha: t <= 0 ? 0 : Math.min(1, easeOut(t) * 1.1), dx: 0, dy: rise * (1 - e) };
    },
  };
}

/** A figure on its way up from zero, written as the finished one is. One with no number in it, or several, or that is a year, is left as it is. */
export function countTo(text: string, t: number): string {
  if (t >= 1) return text;
  const found = text.match(/\d[\d,]*(?:\.\d+)?/g);
  if (found?.length !== 1) return text;
  const whole = found[0]!, value = Number(whole.replace(/,/g, "")), decimals = whole.split(".")[1]?.length ?? 0;
  if (!Number.isFinite(value) || (text.trim() === whole && /^(19|20)\d\d$/.test(whole))) return text;
  const [int = "0", rest] = (value * t).toFixed(decimals).split(".");
  const grouped = whole.includes(",") ? int.replace(/\B(?=(\d{3})+$)/g, ",") : int;
  return text.replace(whole, rest ? `${grouped}.${rest}` : grouped);
}
