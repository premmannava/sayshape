/**
 * design: a finished piece at a real-world size, such as a business card. The
 * spec picks a size and a layout and gives the words; the engine chooses the
 * type sizes, the places and the art, as it does for a slide, in the theme's
 * colors.
 *
 * Like a slide, it's laid out at a fixed design size and drawn scaled to its
 * space. A trial with one size: a new one is a row in SIZES.
 */
import type { ComponentDef } from "../../component";
import { liftUntil } from "../../contrast";
import { SCRIM_CONTRAST } from "../../scrim";
import { ellipsize, fitLines, wrapText } from "../../text";
import { isDarkTheme, type Theme } from "../../theme";
import type { Box } from "../../types";
import { coverSource, coverTheme, paintCover } from "./art";
import { fitTitle, tracked, TRACK } from "./fit";

const SIZE_NAMES = ["business-card"] as const;
/** Each size's design pixels, margin, and how wide it's drawn at most on screen. */
const SIZES: Record<(typeof SIZE_NAMES)[number], { w: number; h: number; pad: number; max: number }> = {
  // 3.5 by 2 inches, 240 design pixels to the inch.
  "business-card": { w: 840, h: 480, pad: 56, max: 460 },
};
const LAYOUTS = ["split", "clean", "cover"] as const;
type DesignLayout = (typeof LAYOUTS)[number];

/** A run of lines as drawn: its left edge (or right, for align right) and first line's middle, in design pixels. */
interface Run { lines: string[]; font: string; size: number; lh: number; x: number; y: number; color: "ink" | "muted" | "accent"; on: "card" | "cover"; right?: boolean; tight?: boolean }
interface DesignData { [key: string]: unknown; scale: number; w: number; h: number; layout: DesignLayout; panel: number; runs: Run[]; said: string }

const dataOf = (b: Box): DesignData | undefined => b.data as DesignData | undefined;
/** The accent for words on a plain card: a pale brand color (yellow) is deepened until it reads. */
export const accentWords = (theme: Theme): string => liftUntil(theme.colors.accent, theme.colors.ink, [theme.colors.raised], SCRIM_CONTRAST);
const parts = (v: string): string[] => v.split(/[;\n]/).map((s) => s.trim()).filter(Boolean);

export const design: ComponentDef = {
  type: "design",
  category: "layout",
  optIn: true,
  description: "A finished design at a real size, such as a business card: give the words and pick a layout, and it chooses the type, places and art.",
  text: { description: "The main words: the person's name, or the company's on a card's back.", required: true },
  props: {
    size: { type: "enum", values: SIZE_NAMES, default: "business-card", description: "What it is." },
    layout: { type: "enum", values: LAYOUTS, default: "split", description: "split (a color panel beside the words), clean (words on a plain card) or cover (full color with large words, for a card's back)." },
    subtitle: { type: "string", description: "The line under the main words, e.g. a job title." },
    brand: { type: "string", description: "The company's name." },
    details: { type: "string", description: "Contact lines, separated by semicolons, e.g. details=\"maya@northwind.com; northwind.com\"." },
  },
  example: `design "Maya Chen" size=business-card subtitle="Head of Sales" brand="Northwind" details="maya@northwind.com; +1 602 555 0142; northwind.com"`,
  minWidth: () => 200,
  layout(box, ctx) {
    const p = ctx.props(box.node), t = ctx.theme, m = ctx.measure, family = t.font.family;
    const size = SIZES[p.oneOf("size", SIZE_NAMES, "business-card")];
    const layout = p.oneOf("layout", LAYOUTS, "split");
    const { w: W, h: H, pad } = size;
    box.w = Math.min(box.w, size.max);
    const scale = box.w / W;
    box.h = H * scale;
    const title = p.text().trim(), subtitle = p.str("subtitle").trim(), brand = p.str("brand").trim(), details = parts(p.str("details"));
    const runs: Run[] = [];
    const put = (lines: string[], weight: number, s: number, lead: number, top: number, x: number, rest: Partial<Run> = {}): number => {
      const lh = Math.round(s * lead);
      if (lines.length) runs.push({ lines, font: `${weight} ${s}px ${family}`, size: s, lh, x, y: top + lh / 2, color: "ink", on: "card", ...rest });
      return lines.length * lh;
    };
    const panel = layout === "split" ? Math.round(W * 0.36) : 0;

    if (layout === "cover") {
      const width = W - pad * 2 - 80;
      const f = fitTitle(title, width, [104, 92, 80, 70, 60, 52], 70, family, m);
      const sub = subtitle ? fitLines(subtitle, width, `500 28px ${family}`, m, 2) : [];
      const titleH = f.lines.length * Math.round(f.size * 1.02), subH = sub.length ? 14 + sub.length * 37 : 0;
      const top = H - pad + 6 - titleH - subH;
      put(f.lines, 700, f.size, 1.02, top, pad, { on: "cover", tight: true });
      put(sub, 500, 28, 1.32, top + titleH + 14, pad, { on: "cover", color: "muted" });
      if (brand) put([ellipsize(brand, width, `600 28px ${family}`, m)], 600, 28, 1.2, pad - 6, pad, { on: "cover" });
    } else {
      const x = panel ? panel + 52 : pad, right = W - (panel ? 44 : pad), width = right - x;
      if (brand && panel) {
        const inside = panel - 40 - 28;
        const f = fitTitle(brand, inside, [44, 40, 36, 32, 28, 24, 21], 28, family, m);
        // At the panel's foot, level with the last contact line and clear of the art above.
        put(f.lines, 700, f.size, 1.08, H - pad + 6 - f.lines.length * Math.round(f.size * 1.08), 40, { on: "cover", tight: true });
      }
      const f = fitTitle(title, panel ? width : W - pad * 2, panel ? [58, 52, 46, 40, 35, 30] : [84, 74, 64, 56, 48, 40], panel ? 35 : 48, family, m);
      let y = pad - 8;
      y += put(f.lines, 700, f.size, 1.06, y, x, { tight: true });
      if (subtitle) {
        let ss = 27;
        while (ss > 20 && wrapText(subtitle, width, `500 ${ss}px ${family}`, m).length > 2) ss -= 1;
        y += 8 + put(fitLines(subtitle, width, `500 ${ss}px ${family}`, m, 2), 500, ss, 1.3, y + 8, x, { color: "accent" });
      }
      // The company on a plain card: bottom right, in the accent, with the details keeping clear of it.
      let beside = 0;
      if (brand && !panel) {
        const b = fitTitle(brand, 236, [34, 30, 26, 23, 20], 23, family, m), blh = Math.round(b.size * 1.12);
        beside = Math.max(...b.lines.map((l) => m.width(l, `700 ${b.size}px ${family}`))) + 28;
        put(b.lines, 700, b.size, 1.12, H - pad + 6 - b.lines.length * blh, right, { right: true, color: "accent", tight: true });
      }
      const room = H - pad + 6 - (y + 20), across = width - beside;
      let s = 26;
      const fits = () => details.every((d) => m.width(d, `400 ${s}px ${family}`) <= across) && details.length * Math.round(s * 1.45) <= room;
      while (s > 18 && !fits()) s -= 1;
      const lh = Math.round(s * 1.45), most = Math.max(1, Math.floor(room / lh));
      if (details.length > most) ctx.warn?.(`design "${title}" on line ${box.node.line} has more details than fit, so the last ${details.length - most} aren't shown`);
      const shown = details.slice(0, most).map((d) => ellipsize(d, across, `400 ${s}px ${family}`, m));
      put(shown, 400, s, 1.45, H - pad + 6 - shown.length * lh, x);
    }
    const data: DesignData = { scale, w: W, h: H, layout, panel, runs, said: [subtitle, brand, ...details].filter(Boolean).join(". ") };
    box.data = data;
  },
  semantics(box, ctx) {
    const said = dataOf(box)?.said;
    return { role: "group", roleDescription: "business card", name: ctx.text(box.node), ...(said ? { description: said } : {}) };
  },
  paint(box, ctx) {
    const d = dataOf(box);
    if (!d) return;
    const { g, theme } = ctx, c = theme.colors, s = d.scale;
    const over: Theme = coverTheme(theme), full = coverSource(over);
    g.save();
    g.transform(s, 0, 0, s, box.x * (1 - s), box.y * (1 - s));
    const radius = 20, path = () => ctx.roundRect(box.x, box.y, d.w, d.h, radius);
    // Lying on the page: a soft shadow under it, then a hairline.
    path();
    g.save();
    g.shadowColor = c.shadow;
    g.shadowBlur = 26 * s;
    g.shadowOffsetY = 8 * s;
    g.fillStyle = c.raised;
    g.fill();
    g.restore();
    const colored = d.layout === "cover" ? d.w : d.panel;
    if (colored) {
      g.save();
      path();
      g.clip();
      g.beginPath();
      g.rect(box.x, box.y, colored, d.h);
      g.clip();
      // A narrow panel shows the right part of a wider cover, so its lines keep their sweep.
      const wide = d.panel ? Math.max(colored, d.h * 1.25) : colored;
      if (full) paintCover(g, box.x + colored - wide, box.y, wide, d.h, full.cover, full.art);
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
