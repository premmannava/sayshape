/**
 * design: a finished piece at a real-world size, such as a business card. The
 * spec picks a size and a layout and gives the words; the engine chooses the
 * type sizes, the places and the art, as it does for a slide, in the theme's
 * colors.
 *
 * Like a slide, it's laid out at a fixed design size and drawn scaled to its
 * space. A trial with three sizes: a new one is a row in SIZES.
 */
import type { ComponentDef } from "../../component";
import { liftUntil } from "../../contrast";
import { SCRIM_CONTRAST } from "../../scrim";
import { balanceText, ellipsize, fitLines, wrapText } from "../../text";
import { isDarkTheme, type Theme } from "../../theme";
import type { Box } from "../../types";
import { coverSource, coverTheme, paintCover, type ArtKind } from "./art";
import { fitTitle, tracked, TRACK } from "./fit";

const SIZE_NAMES = ["business-card", "poster", "social-post"] as const;
type SizeName = (typeof SIZE_NAMES)[number];

/** One size: its shape, and the type sizes it tries, largest first. Everything is in design pixels. */
interface Size {
  /** What it's called to a screen reader. */
  name: string;
  w: number; h: number; pad: number; radius: number;
  /** How wide it's drawn at most on screen, in CSS pixels. */
  max: number;
  art: ArtKind;
  /** layout=split: the color panel's share of the piece, beside the words or above them. */
  panel: number; panelOn: "left" | "top";
  /** Title sizes for each layout, and the size each takes `lines` lines from. */
  cover: readonly number[]; split: readonly number[]; clean: readonly number[];
  threeFrom: { cover: number; split: number; clean: number };
  lines: number;
  sub: number; detail: number; brand: readonly number[];
}

const SIZES: Record<SizeName, Size> = {
  // 3.5 by 2 inches, 240 design pixels to the inch.
  "business-card": {
    name: "business card", w: 840, h: 480, pad: 56, radius: 20, max: 460, art: "flow", panel: 0.36, panelOn: "left",
    cover: [104, 92, 80, 70, 60, 52], split: [58, 52, 46, 40, 35, 30], clean: [84, 74, 64, 56, 48, 40],
    threeFrom: { cover: 70, split: 35, clean: 48 }, lines: 3, sub: 27, detail: 26, brand: [34, 30, 26, 23, 20],
  },
  // 18 by 24 inches.
  poster: {
    name: "poster", w: 900, h: 1200, pad: 68, radius: 14, max: 460, art: "disc", panel: 0.52, panelOn: "top",
    cover: [184, 164, 146, 130, 114, 100, 86, 74, 64], split: [124, 110, 98, 86, 76, 66, 58], clean: [190, 168, 148, 130, 114, 100, 86, 74],
    threeFrom: { cover: 164, split: 98, clean: 168 }, lines: 4, sub: 38, detail: 32, brand: [40, 36, 32, 28],
  },
  // A square for a feed: few words, very large.
  "social-post": {
    name: "social post", w: 900, h: 900, pad: 68, radius: 14, max: 460, art: "flow", panel: 0.42, panelOn: "top",
    cover: [156, 140, 124, 110, 96, 84, 72, 62], split: [104, 92, 82, 72, 64, 56], clean: [150, 134, 118, 104, 92, 80, 68],
    threeFrom: { cover: 140, split: 82, clean: 134 }, lines: 4, sub: 38, detail: 32, brand: [40, 36, 32, 28],
  },
};
const LAYOUTS = ["split", "clean", "cover"] as const;
type DesignLayout = (typeof LAYOUTS)[number];

/** A run of lines as drawn: its left edge (or right, for align right) and first line's middle, in design pixels. */
interface Run { lines: string[]; font: string; size: number; lh: number; x: number; y: number; color: "ink" | "muted" | "accent"; on: "card" | "cover"; right?: boolean; tight?: boolean }
interface DesignData { [key: string]: unknown; scale: number; w: number; h: number; size: Size; layout: DesignLayout; panel: { w: number; h: number } | null; runs: Run[]; said: string }

const dataOf = (b: Box): DesignData | undefined => b.data as DesignData | undefined;
/** The accent for words on a plain card: a pale brand color (yellow) is deepened until it reads. */
export const accentWords = (theme: Theme): string => liftUntil(theme.colors.accent, theme.colors.ink, [theme.colors.raised], SCRIM_CONTRAST);
const parts = (v: string): string[] => v.split(/[;\n]/).map((s) => s.trim()).filter(Boolean);

export const design: ComponentDef = {
  type: "design",
  category: "layout",
  optIn: true,
  description: "A finished design at a real size, such as a business card, a poster or a social post: give the words and pick a layout, and it chooses the type, places and art.",
  text: { description: "The main words: the event or offer, the person's name, or the company's on a card's back.", required: true },
  props: {
    size: { type: "enum", values: SIZE_NAMES, default: "business-card", description: "What it is." },
    layout: { type: "enum", values: LAYOUTS, default: "split", description: "split (a color panel with the words beside or below it), clean (words on a plain background) or cover (full color with large words, for posters and a card's back)." },
    subtitle: { type: "string", description: "The line under the main words, e.g. a job title or what the event is." },
    brand: { type: "string", description: "The company's name." },
    details: { type: "string", description: "Contact lines, or the date, place and price, separated by semicolons, e.g. details=\"maya@northwind.com; northwind.com\"." },
  },
  example: `design "Maya Chen" size=business-card subtitle="Head of Sales" brand="Northwind" details="maya@northwind.com; +1 602 555 0142; northwind.com"`,
  minWidth: () => 200,
  layout(box, ctx) {
    const p = ctx.props(box.node), t = ctx.theme, m = ctx.measure, family = t.font.family;
    const size = SIZES[p.oneOf("size", SIZE_NAMES, "business-card")];
    const layout = p.oneOf("layout", LAYOUTS, size.panelOn === "top" ? "cover" : "split");
    const { w: W, h: H, pad } = size;
    box.w = Math.min(box.w, size.max);
    const scale = box.w / W;
    box.h = H * scale;
    const title = p.text().trim(), subtitle = p.str("subtitle").trim(), brand = p.str("brand").trim(), details = parts(p.str("details"));
    const runs: Run[] = [];
    // Letters sit inside their line, so lines at the top and bottom edges move out a little to look level with the margin.
    const first = pad - 8, last = H - pad + 6;
    const put = (lines: string[], weight: number, s: number, lead: number, top: number, x: number, rest: Partial<Run> = {}): number => {
      const lh = Math.round(s * lead);
      if (lines.length) runs.push({ lines, font: `${weight} ${s}px ${family}`, size: s, lh, x, y: top + lh / 2, color: "ink", on: "card", ...rest });
      return lines.length * lh;
    };
    /** The subtitle's lines, a little smaller when that keeps it to two. */
    const subtitleIn = (width: number): { s: number; lines: string[] } => {
      let s = size.sub;
      const font = (n: number) => `500 ${n}px ${family}`, wrapped = (n: number) => wrapText(subtitle, width, font(n), m).length;
      while (s > size.sub * 0.74 && wrapped(s) > 2) s -= 1;
      return { s, lines: !subtitle ? [] : wrapped(s) > 2 ? fitLines(subtitle, width, font(s), m, 2) : balanceText(subtitle, width, font(s), m) };
    };
    /** The details' lines, as large as fits; one that doesn't fit at the smallest is cut, and warned about. */
    const detailsIn = (width: number, room: number): { s: number; lines: string[]; h: number } => {
      const least = size.detail * 0.7, weight = layout === "cover" ? 600 : 400;
      let s = size.detail;
      const fits = () => details.every((d) => m.width(d, `${weight} ${s}px ${family}`) <= width) && details.length * Math.round(s * 1.45) <= room;
      while (s > least && !fits()) s -= 1;
      const lh = Math.round(s * 1.45), most = Math.max(1, Math.floor(room / lh));
      if (details.length > most) ctx.warn?.(`design "${title}" on line ${box.node.line} has more details than fit, so the last ${details.length - most} aren't shown`);
      const lines = details.slice(0, most).map((d) => ellipsize(d, width, `${weight} ${s}px ${family}`, m));
      return { s, lines, h: lines.length * lh };
    };
    const panel = layout !== "split" ? null
      : size.panelOn === "left" ? { w: Math.round(W * size.panel), h: H } : { w: W, h: Math.round(H * size.panel) };

    if (layout === "cover") {
      const wide = W - pad * 2, width = size.panelOn === "left" ? wide - 80 : wide;
      // From the bottom up: the details, the line under the title, the title. A card's back leaves its details to the front.
      const d = size.panelOn === "left" ? { s: 0, lines: [], h: 0 } : detailsIn(wide, H * 0.2);
      let y = last - d.h;
      if (d.lines.length) { put(d.lines, 600, d.s, 1.45, y, pad, { on: "cover" }); y -= size.detail * 0.95; }
      const sub = subtitleIn(width);
      if (sub.lines.length) { y -= sub.lines.length * Math.round(sub.s * 1.32); put(sub.lines, 500, sub.s, 1.32, y, pad, { on: "cover", color: "muted" }); y -= size.sub * 0.52; }
      const f = fitTitle(title, width, size.cover, size.threeFrom.cover, family, m, size.lines);
      put(f.lines, 700, f.size, 0.98, y - f.lines.length * Math.round(f.size * 0.98), pad, { on: "cover", tight: true });
      if (brand) put([ellipsize(brand, width, `700 ${size.brand[0]!}px ${family}`, m)], 700, size.brand[0]!, 1.2, first, pad, { on: "cover", tight: true });
    } else {
      const beside = panel && size.panelOn === "left" ? panel.w : 0, under = panel && size.panelOn === "top" ? panel.h : 0;
      const x = beside ? beside + 52 : pad, right = W - (beside ? 44 : pad), width = right - x;
      if (brand && panel) {
        // In the panel: at a side panel's foot, level with the last contact line; at the top of one above the words.
        const f = fitTitle(brand, beside ? beside - 68 : width, beside ? [44, 40, 36, 32, 28, 24, 21] : size.brand, 28, family, m);
        put(f.lines, 700, f.size, 1.08, beside ? last - f.lines.length * Math.round(f.size * 1.08) : first, beside ? 40 : pad, { on: "cover", tight: true });
      }
      const which = panel ? "split" : "clean";
      const top = under ? under + 44 : first, sub = subtitleIn(width);
      // The title gives way to the details, never the other way round: a poster can't lose its date or place.
      const below = (sub.lines.length ? size.sub * 0.35 + sub.lines.length * Math.round(sub.s * 1.3) : 0) + 20 + details.length * Math.round(size.detail * 0.8 * 1.45);
      const titleFrom = (from: number) => fitTitle(title, width, size[which].slice(from), size.threeFrom[which], family, m, under ? 3 : size.lines);
      let f = titleFrom(0);
      for (let i = 1; i < size[which].length && top + f.lines.length * Math.round(f.size * 1.06) + below > last; i++) f = titleFrom(i);
      let y = top;
      y += put(f.lines, 700, f.size, f.size > 90 ? 0.98 : 1.06, y, x, { tight: true });
      if (sub.lines.length) y += size.sub * 0.35 + put(sub.lines, 500, sub.s, 1.3, y + size.sub * 0.35, x, { color: "accent" });
      // The company on a plain piece: bottom right, in the accent, with the details keeping clear of it.
      let taken = 0;
      if (brand && !panel) {
        const b = fitTitle(brand, W * 0.28, size.brand, 23, family, m);
        taken = Math.max(...b.lines.map((l) => m.width(l, `700 ${b.size}px ${family}`))) + 28;
        put(b.lines, 700, b.size, 1.12, last - b.lines.length * Math.round(b.size * 1.12), right, { right: true, color: "accent", tight: true });
      }
      const d = detailsIn(width - taken, last - (y + 20));
      put(d.lines, 400, d.s, 1.45, last - d.h, x);
    }
    const data: DesignData = { scale, w: W, h: H, size, layout, panel, runs, said: [subtitle, brand, ...details].filter(Boolean).join(". ") };
    box.data = data;
  },
  semantics(box, ctx) {
    const d = dataOf(box), said = d?.said;
    return { role: "group", roleDescription: d?.size.name ?? "design", name: ctx.text(box.node), ...(said ? { description: said } : {}) };
  },
  paint(box, ctx) {
    const d = dataOf(box);
    if (!d) return;
    const { g, theme } = ctx, c = theme.colors, s = d.scale;
    const over: Theme = coverTheme(theme), full = coverSource(over);
    g.save();
    g.transform(s, 0, 0, s, box.x * (1 - s), box.y * (1 - s));
    const radius = d.size.radius, path = () => ctx.roundRect(box.x, box.y, d.w, d.h, radius);
    // Lying on the page: a soft shadow under it, then a hairline.
    path();
    g.save();
    g.shadowColor = c.shadow;
    g.shadowBlur = 26 * s;
    g.shadowOffsetY = 8 * s;
    g.fillStyle = c.raised;
    g.fill();
    g.restore();
    const colored = d.layout === "cover" ? { w: d.w, h: d.h } : d.panel;
    if (colored) {
      g.save();
      path();
      g.clip();
      g.beginPath();
      g.rect(box.x, box.y, colored.w, colored.h);
      g.clip();
      // A narrow panel shows the right part of a wider cover, so its lines keep their sweep.
      const wide = Math.max(colored.w, d.panel && d.size.panelOn === "left" ? d.h * 1.25 : 0);
      if (full) paintCover(g, box.x + colored.w - wide, box.y, wide, colored.h, full.cover, full.art, d.size.art);
      g.restore();
    }
    if (d.layout !== "cover" || !full) {
      path();
      g.lineWidth = 1 / s;
      g.strokeStyle = c.line;
      if (isDarkTheme(theme) || !colored || !full) g.stroke();
    }
    g.textBaseline = "middle";
    for (const r of d.runs) {
      g.font = r.font;
      g.textAlign = r.right ? "right" : "left";
      g.fillStyle = r.on === "cover" ? over.colors[r.color] : r.color === "accent" ? accentWords(theme) : c[r.color];
      tracked(g, r.tight ? r.size * (r.size >= 60 ? TRACK : -0.02) : 0, () => r.lines.forEach((line, i) => g.fillText(line, box.x + r.x, box.y + r.y + r.lh * i)));
    }
    g.restore();
  },
};
