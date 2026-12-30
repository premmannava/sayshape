/** The looks a design or a deck can have: which art, and how it uses the accent. A mood names a short list of them. */
import { ART_KINDS, coverSource, coverTheme, pageColors, pageTheme, type ArtKind, type Tone } from "./art";
import { isDarkTheme, type Theme } from "../../theme";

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

/** How heavy a deck's large type is in each mood (700 with none). */
export const HEAVY: Record<Mood, number> = { calm: 600, bold: 800, elegant: 500, playful: 700 };

/**
 * The theme for a slide that isn't an opening, a section or a photo. With no
 * mood it's the plain slide's, but for a quote's wash of color. With one, the
 * mood shows on every slide: elegant is dark throughout, calm softly tinted,
 * bold puts its numbers and quotes on full color, and playful gives each
 * slide another of the theme's colors.
 */
export function insideTheme(theme: Theme, mood: Mood | undefined, layout: string | undefined, index: number): Theme {
  const loud = layout === "number" || layout === "quote";
  switch (mood) {
    case "elegant": return pageTheme(theme, "deep");
    case "calm": return pageTheme(theme, "soft");
    case "bold": return loud ? coverTheme(theme, "full") : theme;
    case "playful": { const colors = pageColors(theme); return pageTheme(theme, "soft", colors[index % colors.length]); }
    default: return layout === "quote" ? coverTheme(theme, isDarkTheme(theme) ? "deep" : "pale") : theme;
  }
}
