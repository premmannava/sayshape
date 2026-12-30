/**
 * The typeface a design's large words are set in. Each is a fixed stack: a
 * free face the host may have loaded (the connector's view carries all three),
 * then faces most devices have. Nothing a spec says makes the engine fetch a
 * font. The small words keep the theme's own face.
 */
import type { Mood } from "./looks";

export const TYPES = ["modern", "serif", "condensed", "rounded"] as const;
export type TypeName = (typeof TYPES)[number];

export interface Letters {
  family: string; weight: number;
  /** How much closer the letters sit when large, as a share of the size. */
  track: number;
  /** How much larger than the usual sizes it may go: a narrow face has the room. */
  grow: number;
  /** Added to a title's line height: tall letters need more between lines. */
  lead: number;
}

const FACES: Record<Exclude<TypeName, "modern">, Letters> = {
  serif: { family: '"DM Serif Display", "Playfair Display", "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif', weight: 400, track: -0.012, grow: 1.06, lead: 0.04 },
  condensed: { family: 'Anton, Impact, Haettenschweiler, "Arial Narrow", sans-serif-condensed, sans-serif', weight: 400, track: 0, grow: 1.16, lead: 0.12 },
  rounded: { family: 'Fredoka, "Arial Rounded MT Bold", "SF Pro Rounded", ui-rounded, Nunito, sans-serif', weight: 600, track: -0.015, grow: 1, lead: 0.02 },
};

/** The faces a host loads for the stacks above, as document.fonts.load takes them. */
export const LETTER_FACES = ['400 40px "DM Serif Display"', '400 40px Anton', '600 40px Fredoka'] as const;

/** The face each mood brings when the spec doesn't name one. */
const MOOD_TYPE: Record<Mood, TypeName> = { calm: "modern", bold: "condensed", elegant: "serif", playful: "rounded" };

/** The letters for a design: the type asked for, or its mood's, or its size's own. */
export function lettersFor(asked: TypeName | undefined, mood: Mood | undefined, own: TypeName, family: string): Letters {
  const name = asked ?? (mood ? MOOD_TYPE[mood] : own);
  return name === "modern" ? { family, weight: 700, track: -0.035, grow: 1, lead: 0 } : FACES[name];
}
