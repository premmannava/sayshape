/**
 * scale=lg|xl|full on text and chart, and bars=thin|thick on chart: named steps
 * that draw one element larger, for a poster, a menu or a wall screen.
 *
 * Each works by giving that element a theme of its own (ComponentDef.theme),
 * made from the one around it, so an element without them takes exactly the
 * path it always did. Like image's shape= and zoom=, they stay out of the
 * model guide until a host asks for them (GuideOptions.scale).
 */
import type { PropDef } from "./component";
import { CHART_SIZES, sizesOf, type ChartSizes, type Theme } from "./theme";
import type { SayShapeNode } from "./types";

export const SCALES = ["lg", "xl", "full"] as const;
export const BARS = ["thin", "thick"] as const;
type Scale = (typeof SCALES)[number];
type Bars = (typeof BARS)[number];

export const SCALE_PROP: PropDef = { type: "enum", optIn: true, values: SCALES, description: "Draws it larger: lg, xl or full (the largest). For a poster, a menu, a wall screen, or when asked for bigger; leave it out otherwise." };
export const BARS_PROP: PropDef = { type: "enum", optIn: true, values: BARS, description: "bar, hbar, stacked and waterfall: thinner or thicker bars than usual." };

/** Words grow this much; text shrinks back where its longest word doesn't fit (content.ts). */
const TEXT = { lg: 1.5, xl: 2.2, full: 3.2 } as const;
/** A chart grows more than its labels do: they only have to be read from as far away as it is. */
const CHART = {
  lg: { words: 1.15, plotMax: 340, plotShare: 0.5, roundMax: 260, roundShare: 0.5, bars: 1.4 },
  xl: { words: 1.35, plotMax: 460, plotShare: 0.56, roundMax: 380, roundShare: 0.6, bars: 1.9 },
  full: { words: 1.6, plotMax: 640, plotShare: 0.62, roundMax: 560, roundShare: 0.75, bars: 2.6 },
} as const;
const THICKNESS = {
  thin: { barMax: 0.45, barShare: 0.35, barAcross: 0.6 },
  thick: { barMax: 2, barShare: 0.85, barAcross: 1.9 },
} as const;

const oneOf = <T extends string>(v: unknown, all: readonly T[]) => (all as readonly unknown[]).includes(v) ? (v as T) : undefined;
const words = (t: Theme, by: number): Theme["text"] => Object.fromEntries(Object.entries(t.text).map(([k, v]) => [k, Math.round(v * by)])) as Theme["text"];

const made = new WeakMap<Theme, Map<string, Theme>>();
const plain = new WeakMap<Theme, Theme>();
/** The same theme and choice give the same theme back: layouts and sizes are kept per theme. */
function remember(theme: Theme, key: string, make: () => Theme): Theme {
  let per = made.get(theme);
  if (!per) made.set(theme, (per = new Map()));
  let out = per.get(key);
  if (!out) { per.set(key, (out = make())); plain.set(out, theme); }
  return out;
}

/** The theme a scaled one was made from, or the theme itself. */
export const plainTheme = (theme: Theme): Theme => plain.get(theme) ?? theme;

/** A size the painter fixes for small figures on bars, grown as much as the chart's labels are (unchanged without scale=), and to a slide's size on a slide. */
export const grown = (size: number, theme: Theme): number => {
  const usual = plainTheme(theme), k = (theme.zoom ?? 1) * (usual === theme ? 1 : theme.text.caption / usual.text.caption);
  return k === 1 ? size : Math.round(size * k);
};

export function textTheme(theme: Theme, node: SayShapeNode): Theme {
  const scale = oneOf<Scale>(node.props.scale, SCALES);
  return scale ? remember(theme, `text:${scale}`, () => ({ ...theme, text: words(theme, TEXT[scale]) })) : theme;
}

export function chartTheme(theme: Theme, node: SayShapeNode): Theme {
  const scale = oneOf<Scale>(node.props.scale, SCALES), bars = oneOf<Bars>(node.props.bars, BARS);
  if (!scale && !bars) return theme;
  return remember(theme, `chart:${scale ?? ""}:${bars ?? ""}`, () => {
    const was: ChartSizes = { ...CHART_SIZES, ...sizesOf(theme).chart }, big = scale && CHART[scale], thick = bars && THICKNESS[bars];
    const chart: ChartSizes = {
      plotMax: big ? Math.max(was.plotMax, big.plotMax) : was.plotMax,
      plotShare: big ? Math.max(was.plotShare, big.plotShare) : was.plotShare,
      roundMax: big ? Math.max(was.roundMax, big.roundMax) : was.roundMax,
      roundShare: big ? Math.max(was.roundShare, big.roundShare) : was.roundShare,
      barMax: Math.round(was.barMax * (big?.bars ?? 1) * (thick?.barMax ?? 1)),
      barShare: thick?.barShare ?? was.barShare,
      barAcross: was.barAcross * (thick?.barAcross ?? 1),
    };
    return { ...theme, ...(big ? { text: words(theme, big.words) } : {}), sizes: { ...theme.sizes, chart } };
  });
}
