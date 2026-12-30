/** The looks a design or a deck can have: which art, and how it uses the accent. A mood names a short list of them. */
import { ART_KINDS, coverSource, coverTheme, type ArtKind, type Tone } from "./art";
import type { Theme } from "../../theme";

export type Look = readonly [ArtKind, Tone];
export const MOODS = ["calm", "bold", "elegant", "playful"] as const;
export type Mood = (typeof MOODS)[number];

/** What each mood chooses from, best first: variant= walks along the row. */
const MOOD_LOOKS: Record<Mood, readonly Look[]> = {
  calm: [["blobs", "pale"], ["flow", "full"], ["disc", "pale"], ["dots", "pale"]],
  bold: [["blocks", "full"], ["letter", "full"], ["dots", "deep"], ["disc", "full"]],
  elegant: [["flow", "deep"], ["letter", "deep"], ["disc", "deep"], ["flow", "pale"]],
  playful: [["blocks", "pale"], ["dots", "full"], ["blobs", "full"], ["disc", "pale"]],
};

/** The look for a mood and variant (1, 2, 3...). With no mood: the piece's own art, then the others. */
export function lookFor(mood: Mood | undefined, variant: number, own: ArtKind): Look {
  const looks = mood ? MOOD_LOOKS[mood] : [own, ...ART_KINDS.filter((k) => k !== own)].map((k) => [k, "full"] as const);
  return looks[(Math.max(1, Math.round(variant) || 1) - 1) % looks.length]!;
}

/** The theme for words on a photo: white over a shade of the accent, or over its near-black when the accent is light (yellow). */
export function photoTheme(theme: Theme): Theme {
  const full = coverTheme(theme, "full"), source = coverSource(full);
  return source && source.cover.text !== "#FFFFFF" ? coverTheme(theme, "deep") : full;
}
