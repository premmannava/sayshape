/**
 * The theme inside a slide: the theme's slide tokens (larger type, spacing,
 * corners and controls, since a slide is laid out 960 px wide and then
 * scaled), or, for a theme without them, its own tokens scaled up.
 */
import type { Theme } from "../../theme";

type SlideTokens = NonNullable<Theme["slide"]>;

/** How much larger than the screen's tokens a theme without slide tokens draws inside a slide. */
const FALLBACK_SCALE = 1.6;

const up = <T extends Record<string, number>>(o: T): T =>
  Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Math.round(v * FALLBACK_SCALE)])) as T;

/** A theme's slide tokens, or its own scaled up. */
export function slideTokens(t: Theme): SlideTokens {
  return t.slide ?? {
    space: up(t.space),
    radius: up(t.radius),
    text: up(t.text),
    control: up(t.control),
    heading: { cover: Math.round(t.text.display * FALLBACK_SCALE * 1.25), slide: Math.round(t.text.display * FALLBACK_SCALE * 0.85) },
  };
}

/** How a slide's elements are sized: across a wide slide, in the side of one beside its words, or on a tall slide for a phone. */
export type SlideFit = "wide" | "side" | "tall";

/** Charts fill the room a slide has, with thicker bars than a chat's. */
const CHARTS: Record<SlideFit, NonNullable<NonNullable<Theme["sizes"]>["chart"]>> = {
  wide: { plotMax: 262, plotShare: 0.4, roundMax: 270, roundShare: 0.5, barMax: 88, barShare: 0.64, barAcross: 1.8 },
  side: { plotMax: 352, plotShare: 0.74, roundMax: 320, roundShare: 0.7, barMax: 88, barShare: 0.72, barAcross: 2.4 },
  tall: { plotMax: 380, plotShare: 0.82, roundMax: 320, roundShare: 0.7, barMax: 80, barShare: 0.7, barAcross: 2.2 },
};

const stilled = new WeakMap<Theme, Theme>();
/** The same theme with a slide's motion off (deck motion=none): its charts read it too. */
export function stillTheme(t: Theme): Theme {
  let s = stilled.get(t);
  if (!s) stilled.set(t, (s = { ...t, deck: { ...t.deck, still: true } }));
  return s;
}

const made = new WeakMap<Theme, Map<SlideFit, Theme>>();
/** Themes made here: a slide inside a slide keeps the same sizes. */
const own = new WeakSet<Theme>();

/** The theme a slide and everything on it is laid out and painted with. The same object for the same theme and fit, so layout can reuse its context. */
export function slideTheme(t: Theme, fit: SlideFit = "wide"): Theme {
  if (own.has(t)) return t;
  let per = made.get(t);
  if (!per) made.set(t, (per = new Map()));
  let s = per.get(fit);
  if (!s) {
    const k = slideTokens(t);
    // The compact scale's gaps, one-line list items, part sizes and phone sizes are for a chat column, not a slide: left out.
    const { gaps: _gaps, listInline: _listInline, sizes: _sizes, phone: _phone, scale: _scale, ...rest } = t;
    s = {
      ...rest, space: k.space, radius: k.radius, text: k.text, control: k.control, zoom: k.text.body / Math.max(1, t.text.body),
      // A list's rows start level with the title (the slide draws them without a box).
      sizes: { listPadX: 0, listPadY: 17, listIcon: 30, listIconGap: 18, chart: CHARTS[fit] },
    };
    per.set(fit, s);
    own.add(s);
  }
  return s;
}
