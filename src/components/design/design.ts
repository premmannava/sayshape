/**
 * design: a finished piece at a real-world size, such as a business card. The
 * spec picks a size and a layout and gives the words; the engine chooses the
 * type sizes, the places and the art, as it does for a slide, in the theme's
 * colors.
 *
 * Like a slide, it's laid out at a fixed design size and drawn scaled to its
 * space. A new size is a row in SIZES; the ones that place their words another
 * way (centered, a list, a stub) do it in pieces.ts.
 */
import type { ComponentDef } from "../../component";
import { balanceText, ellipsize, fitLines, wrapText } from "../../text";
import { isDarkTheme, type Theme } from "../../theme";
import type { Box, Rect } from "../../types";
import { coverSource, coverTheme, paintCover, type ArtKind } from "./art";
import { fitTitle } from "./fit";
import { lettersFor, TYPES, type TypeName } from "./letters";
import { lookFor, MOODS, photoTheme, type Look } from "./looks";
import { centered, menu, menuEntries, ticket, type Rule, type Words } from "./pieces";
import { paintLogo, paintPhoto, type LogoSlot } from "./picture";
import { paintRuns, roomOf, runner, type Run } from "./runs";

const SIZE_NAMES = ["business-card", "poster", "social-post", "invitation", "menu", "certificate", "ticket"] as const;
type SizeName = (typeof SIZE_NAMES)[number];

/** One size: its shape, and the type sizes it tries, largest first. Everything is in design pixels. */
interface Size {
  /** What it's called to a screen reader. */
  name: string;
  w: number; h: number; pad: number; radius: number;
  /** How wide it's drawn at most on screen, in CSS pixels. */
  max: number;
  art: ArtKind;
  /** layout=split: the color panel's share of the piece: beside the words, above them, the stub on the right, or a frame around them. */
  panel: number; panelOn: "left" | "top" | "right" | "frame";
  /** Title sizes for each layout, and the size each takes `lines` lines from. */
  cover: readonly number[]; split: readonly number[]; clean: readonly number[];
  threeFrom: { cover: number; split: number; clean: number };
  lines: number;
  sub: number; detail: number; brand: readonly number[]; logo: number;
  /** The layout it takes when none is given. */
  usual: "split" | "cover";
  /** layout=clean has a fine line around it. */
  framed?: boolean;
  /** Words lie over a panel's photo, so it's shaded under them. */
  over?: boolean;
  /** The typeface its large words take when neither type nor mood names one. */
  type?: TypeName;
  /** A card's back: its cover holds only a name and a line, and leaves the details to the front. */
  back?: boolean;
  /** Room kept clear at the top and bottom, where an app puts its own names and buttons (a story). */
  safe?: { top: number; bottom: number };
}

const CENTERED = [156, 142, 128, 114, 102, 90, 78, 68, 58] as const;
const SIZES: Record<SizeName, Size> = {
  // 3.5 by 2 inches, 240 design pixels to the inch.
  "business-card": {
    name: "business card", w: 840, h: 480, pad: 56, radius: 20, max: 460, art: "flow", panel: 0.36, panelOn: "left",
    cover: [104, 92, 80, 70, 60, 52], split: [58, 52, 46, 40, 35, 30], clean: [84, 74, 64, 56, 48, 40],
    threeFrom: { cover: 70, split: 35, clean: 48 }, lines: 3, sub: 27, detail: 26, brand: [34, 30, 26, 23, 20], logo: 60, usual: "split", back: true,
  },
  // 18 by 24 inches.
  poster: {
    name: "poster", w: 900, h: 1200, pad: 68, radius: 14, max: 460, art: "disc", panel: 0.52, panelOn: "top",
    cover: [184, 164, 146, 130, 114, 100, 86, 74, 64], split: [124, 110, 98, 86, 76, 66, 58], clean: [190, 168, 148, 130, 114, 100, 86, 74],
    threeFrom: { cover: 164, split: 98, clean: 168 }, lines: 4, sub: 38, detail: 32, brand: [40, 36, 32, 28], logo: 88, usual: "cover",
  },
  // A square for a feed: few words, very large.
  "social-post": {
    name: "social post", w: 900, h: 900, pad: 68, radius: 14, max: 460, art: "flow", panel: 0.42, panelOn: "top",
    cover: [156, 140, 124, 110, 96, 84, 72, 62], split: [104, 92, 82, 72, 64, 56], clean: [150, 134, 118, 104, 92, 80, 68],
    threeFrom: { cover: 140, split: 82, clean: 134 }, lines: 4, sub: 38, detail: 32, brand: [40, 36, 32, 28], logo: 88, usual: "cover",
  },
  // 5 by 7 inches.
  invitation: {
    name: "invitation", w: 900, h: 1260, pad: 92, radius: 14, max: 440, art: "blobs", panel: 0.36, panelOn: "top",
    cover: CENTERED, split: CENTERED, clean: CENTERED, threeFrom: { cover: 0, split: 0, clean: 0 }, lines: 4,
    sub: 38, detail: 34, brand: [34], logo: 76, usual: "cover", type: "serif", framed: true,
  },
  // A letter page.
  menu: {
    name: "menu", w: 1000, h: 1294, pad: 76, radius: 12, max: 560, art: "flow", panel: 0.25, panelOn: "top",
    cover: [132, 118, 104, 92, 80, 70, 60, 52], split: [132, 118, 104, 92, 80, 70, 60, 52], clean: [132, 118, 104, 92, 80, 70, 60, 52],
    threeFrom: { cover: 0, split: 0, clean: 0 }, lines: 2, sub: 30, detail: 25, brand: [28], logo: 60, usual: "split", over: true,
  },
  // A letter page on its side.
  certificate: {
    name: "certificate", w: 1200, h: 927, pad: 84, radius: 12, max: 600, art: "flow", panel: 0.045, panelOn: "frame",
    cover: [112, 102, 92, 82, 72, 62, 54, 46], split: [112, 102, 92, 82, 72, 62, 54, 46], clean: [112, 102, 92, 82, 72, 62, 54, 46],
    threeFrom: { cover: 0, split: 0, clean: 0 }, lines: 2, sub: 32, detail: 27, brand: [30], logo: 72, usual: "split", type: "serif", framed: true,
  },
  // 5.5 by 2.2 inches, with a stub to tear off.
  ticket: {
    name: "event ticket", w: 1200, h: 480, pad: 52, radius: 22, max: 600, art: "flow", panel: 0.26, panelOn: "right",
    cover: [104, 94, 84, 74, 64, 56, 48, 40], split: [104, 94, 84, 74, 64, 56, 48, 40], clean: [104, 94, 84, 74, 64, 56, 48, 40],
    threeFrom: { cover: 0, split: 0, clean: 0 }, lines: 2, sub: 30, detail: 26, brand: [28], logo: 52, usual: "split", over: true,
  },
};
const RATIOS = ["square", "portrait", "story", "wide"] as const;
/** A social post's other shapes. The type sizes differ because the room does: a story has height to fill, a wide one has little. */
const POSTS: Record<(typeof RATIOS)[number], Size> = {
  square: SIZES["social-post"],
  // 4:5, the tallest a feed shows.
  portrait: {
    ...SIZES["social-post"], h: 1125, max: 430, panel: 0.48,
    cover: [172, 154, 138, 122, 108, 94, 82, 70], split: [116, 104, 92, 82, 72, 62], clean: [172, 154, 138, 122, 108, 94, 80, 68],
    threeFrom: { cover: 154, split: 92, clean: 154 },
  },
  // 9:16, full screen on a phone.
  story: {
    ...SIZES["social-post"], h: 1600, max: 330, art: "disc", panel: 0.5, safe: { top: 200, bottom: 290 },
    cover: [188, 168, 150, 134, 118, 104, 90, 78], split: [128, 114, 102, 90, 78, 66], clean: [188, 168, 150, 134, 118, 104, 90, 78],
    threeFrom: { cover: 168, split: 102, clean: 168 }, sub: 44, detail: 38, brand: [44, 40, 36, 32], logo: 96,
  },
  // 1.91:1, a link's picture.
  wide: {
    ...SIZES["social-post"], w: 1200, h: 628, pad: 64, max: 600, panel: 0.38, panelOn: "left",
    cover: [128, 114, 100, 88, 78, 68, 58], split: [78, 70, 62, 55, 48, 42], clean: [120, 106, 94, 84, 74, 64, 56],
    threeFrom: { cover: 88, split: 62, clean: 84 }, lines: 3, sub: 34, detail: 28, logo: 76,
  },
};
const LAYOUTS = ["split", "clean", "cover"] as const;
type DesignLayout = (typeof LAYOUTS)[number];


interface DesignData { [key: string]: unknown; scale: number; w: number; h: number; size: Size; layout: DesignLayout; panel: { w: number; h: number } | null; runs: Run[]; said: string;
  look: Look; photo: string; logo: (LogoSlot & { on: "card" | "cover" }) | null; avoid: Rect[]; wordsTop: number; initial: string;
  /** Thin lines drawn with the words, and where a ticket tears. */
  rules: Rule[]; tear: number; family: string }

const dataOf = (b: Box): DesignData | undefined => b.data as DesignData | undefined;
const parts = (v: string): string[] => v.split(/[;\n]/).map((s) => s.trim()).filter(Boolean);

export const design: ComponentDef = {
  type: "design",
  category: "layout",
  optIn: true,
  description: "A finished design at a real size, such as a business card, a poster, a social post, an invitation, a menu, a certificate or an event ticket: give the words and pick a layout, and it chooses the type, places and art.",
  text: { description: "The main words: the event or offer, the person's name, or the company's on a card's back. On a certificate, who it's for; on a menu, the place's name.", required: true },
  props: {
    size: { type: "enum", values: SIZE_NAMES, default: "business-card", description: "What it is." },
    ratio: { type: "enum", values: RATIOS, default: "square", description: "size=social-post: square (1:1), portrait (4:5, a tall feed post), story (9:16, for stories and reels, with the words clear of the app's own buttons) or wide (1.91:1, a link's picture)." },
    layout: { type: "enum", values: LAYOUTS, default: "split", description: "split (a color panel with the words beside or below it; a certificate's frame, a ticket's stub), clean (words on a plain background) or cover (full color with large words, for posters and a card's back)." },
    subtitle: { type: "string", description: "The line under the main words, e.g. a job title or what the event is." },
    mood: { type: "enum", values: MOODS, description: "How it should feel: calm, bold, elegant or playful." },
    type: { type: "enum", values: TYPES, description: "The typeface of the large words: modern (the app's own), serif (formal, classic), condensed (tall and loud) or rounded (friendly). Left out, it follows mood." },
    variant: { type: "number", default: 1, description: "Another look for the same words: 1, 2, 3. For options to choose from, write the design again with the next number." },
    photo: { type: "string", description: "A picture's address, shown behind the words (cover) or in the panel (split)." },
    intro: { type: "string", description: "The line above the main words, e.g. Together with their families, Certificate of completion, or Admit one on a ticket's stub." },
    items: { type: "string", description: "size=menu: headings and items separated by semicolons, each item as name | price | note, e.g. items=\"Dosas:; Masala dosa | $9 | Potato and onion; Drinks:; Chai | $3\"." },
    brand: { type: "string", description: "The company's name." },
    details: { type: "string", description: "Contact lines, or the date, place and price, separated by semicolons, e.g. details=\"maya@northwind.com; northwind.com\"." },
  },
  example: `design "Maya Chen" size=business-card subtitle="Head of Sales" brand="Northwind" details="maya@northwind.com; +1 602 555 0142; northwind.com"`,
  minWidth: () => 200,
  layout(box, ctx) {
    const p = ctx.props(box.node), t = ctx.theme, m = ctx.measure, family = t.font.family;
    const named = p.oneOf("size", SIZE_NAMES, "business-card");
    const size = named === "social-post" ? POSTS[p.oneOf("ratio", RATIOS, "square")] : SIZES[named];
    if (p.has("ratio") && named !== "social-post") ctx.warn?.(`design "${p.text()}" on line ${box.node.line} has ratio=, which only size=social-post takes; a ${size.name} has one shape`);
    const photo = p.str("photo").trim();
    // A menu's list needs a calm background, so its photo goes in the banner.
    const asked = p.oneOf("layout", LAYOUTS, size.usual), layout = named === "menu" && photo && asked === "cover" ? "split" : asked;
    const { w: W, h: H, pad } = size;
    box.w = Math.min(box.w, size.max);
    const scale = box.w / W;
    box.h = H * scale;
    const title = p.text().trim(), subtitle = p.str("subtitle").trim(), brand = p.str("brand").trim(), details = parts(p.str("details"));
    const runs: Run[] = [];
    const intro = p.str("intro").trim(), items = menuEntries(p.str("items")), rules: Rule[] = [];
    const mood = p.has("mood") ? p.oneOf("mood", MOODS, "calm") : undefined;
    const L = lettersFor(p.has("type") ? p.oneOf("type", TYPES, "modern") : undefined, mood, size.type ?? "modern", family);
    const large = (sizes: readonly number[]) => sizes.map((s) => Math.round(s * L.grow));
    if (items.length && named !== "menu") ctx.warn?.(`design "${title}" on line ${box.node.line} has items=, which only size=menu shows`);
    const look = lookFor(mood, p.num("variant", 1), size.art);
    if (photo && layout === "clean") ctx.warn?.(`design "${title}" on line ${box.node.line} has a photo, which layout=clean doesn't show: use cover or split`);
    // The host's logo, once for every design (Theme.deck.logo), goes where the company's name would.
    const hosts = !!t.deck?.logo;
    let logo: DesignData["logo"] = null;
    // Letters sit inside their line, so lines at the top and bottom edges move out a little to look level with the margin.
    const top0 = size.safe?.top ?? pad, bottom0 = size.safe?.bottom ?? pad;
    const first = top0 - 8, last = H - bottom0 + 6;
    const put = runner(runs, family);
    /**
     * The title, as large as its width and height allow. Three lines are tried before four: four only
     * when that keeps the type large, so a small word isn't left on a line of its own.
     */
    const titleIn = (width: number, usual: readonly number[], usualFrom: number, room: number, lead: number, most: number) => {
      const sizes = large(usual), from = Math.round(usualFrom * L.grow);
      const fit = (start: number) => {
        const three = fitTitle(title, width, sizes.slice(start), from, L.family, m, Math.min(3, most), L.weight);
        return most > 3 && three.size < sizes[Math.floor(sizes.length * 0.6)]! ? fitTitle(title, width, sizes.slice(start), from, L.family, m, most, L.weight) : three;
      };
      let f = fit(0);
      for (let i = 1; i < sizes.length && f.lines.length * Math.round(f.size * lead) > room; i++) f = fit(i);
      return f;
    };
    /** The subtitle's lines, a little smaller when that keeps it to two. */
    const subtitleIn = (width: number): { s: number; lines: string[] } => {
      let s = size.sub;
      const font = (n: number) => `500 ${n}px ${family}`, wrapped = (n: number) => wrapText(subtitle, width, font(n), m).length;
      while (s > size.sub * 0.74 && wrapped(s) > 2) s -= 1;
      return { s, lines: !subtitle ? [] : wrapped(s) > 2 ? fitLines(subtitle, width, font(s), m, 2) : balanceText(subtitle, width, font(s), m) };
    };
    /** The line above the title, on one line, and the room it takes. */
    const introIn = (width: number): { s: number; lines: string[]; h: number } => {
      let s = size.sub;
      const font = () => `600 ${s}px ${family}`;
      while (s > size.sub * 0.74 && m.width(intro, font()) > width) s -= 1;
      return intro ? { s, lines: [ellipsize(intro, width, font(), m)], h: Math.round(s * 1.3) + size.sub * 0.45 } : { s, lines: [], h: 0 };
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
      : size.panelOn === "left" || size.panelOn === "right" ? { w: Math.round(W * size.panel), h: H }
      : size.panelOn === "frame" ? { w: W, h: H } : { w: W, h: Math.round(H * size.panel) };
    const own = named === "invitation" || named === "certificate" || named === "ticket" || named === "menu";
    const tear = named === "ticket" ? W - Math.round(W * size.panel) : 0;

    if (own) {
      const words: Words = {
        W, H, pad, title, subtitle, intro, brand, details, letters: L, family, m, sizes: size[layout], sub: size.sub, detail: size.detail,
        logo: hosts ? size.logo : 0, runs, rules, warn: (what) => ctx.warn?.(`design "${title}" on line ${box.node.line} ${what}`),
      };
      const on = layout === "cover" ? "cover" as const : "card" as const, stub = panel ? "cover" as const : on;
      if (named === "ticket") ticket(words, tear, on, stub);
      else if (named === "menu") menu(words, items, panel?.h ?? 0, { head: stub, list: on });
      else {
        // An invitation's words sit under its panel; a certificate's inside its frame.
        const under = panel && size.panelOn === "top" ? panel.h : 0, edge = under ? pad * 0.7 : pad;
        centered(words, { x: pad, y: under + edge, w: W - pad * 2, h: H - under - edge - pad }, on, named === "certificate");
      }
      const banner = named === "menu" ? stub : on, middle = named === "invitation" || named === "certificate";
      if (hosts) logo = { x: middle ? W / 2 : pad, y: middle ? (panel && size.panelOn === "top" ? panel.h + pad * 0.7 : pad) : named === "menu" ? pad * 0.75 : pad - 6, h: size.logo, maxW: W * 0.34, on: banner, center: middle };
    } else if (layout === "cover") {
      const wide = W - pad * 2, width = size.panelOn === "left" ? wide - 80 : wide;
      // From the bottom up: the details, the line under the title, the title. A card's back leaves its details to the front.
      const d = size.back ? { s: 0, lines: [], h: 0 } : detailsIn(wide, H * 0.2);
      let y = last - d.h;
      if (d.lines.length) { put(d.lines, 600, d.s, 1.45, y, pad, { on: "cover" }); y -= size.detail * 0.95; }
      const sub = subtitleIn(width);
      if (sub.lines.length) { y -= sub.lines.length * Math.round(sub.s * 1.32); put(sub.lines, 500, sub.s, 1.32, y, pad, { on: "cover", color: "muted" }); y -= size.sub * 0.52; }
      // Smaller over a photo, so the photo is seen; and small enough to stay under the company's name or logo.
      const tries = photo ? size.split : size.cover, from = photo ? size.threeFrom.split : size.threeFrom.cover;
      const roof = hosts ? top0 + size.logo + size.sub * 0.5 : brand ? first + size.brand[0]! * 1.2 + size.sub * 0.4 : first;
      const lead = 0.98 + L.lead, above = introIn(width), f = titleIn(width, tries, from, y - roof - above.h, lead, size.lines);
      y -= f.lines.length * Math.round(f.size * lead);
      put(f.lines, L.weight, f.size, lead, y, pad, { on: "cover", tight: true, track: L.track, family: L.family });
      put(above.lines, 600, above.s, 1.3, y - above.h, pad, { on: "cover" });
      if (hosts) logo = { x: pad, y: top0, h: size.logo, maxW: W * 0.42, on: "cover" };
      if (brand) put([ellipsize(brand, width, `${L.weight} ${size.brand[0]!}px ${L.family}`, m)], L.weight, size.brand[0]!, 1.2, first, pad, { on: "cover", tight: true, brand: true, track: L.track / 2, family: L.family });
    } else {
      const beside = panel && size.panelOn === "left" ? panel.w : 0, under = panel && size.panelOn === "top" ? panel.h : 0;
      const x = beside ? beside + 52 : pad, right = W - (beside ? 44 : pad), width = right - x;
      if (hosts) {
        logo = beside ? { x: 40, y: H - pad, h: size.logo, maxW: beside - 76, bottom: true, on: "cover" }
          : panel ? { x: pad, y: top0, h: size.logo, maxW: W * 0.42, on: "cover" }
          : { x: right, y: H - bottom0, h: size.logo, maxW: W * 0.28, right: true, bottom: true, on: "card" };
      }
      if (brand && panel) {
        // In the panel: at a side panel's foot, level with the last contact line; at the top of one above the words.
        const f = fitTitle(brand, beside ? beside - 68 : width, beside ? [44, 40, 36, 32, 28, 24, 21] : size.brand, 28, L.family, m, 3, L.weight);
        put(f.lines, L.weight, f.size, 1.08, beside ? last - f.lines.length * Math.round(f.size * 1.08) : first, beside ? 40 : pad, { on: "cover", tight: true, brand: true, track: L.track / 2, family: L.family });
      }
      const which = panel ? "split" : "clean";
      const top = under ? under + 44 : first, sub = subtitleIn(width);
      // The title gives way to the details, never the other way round: a poster can't lose its date or place.
      const below = (sub.lines.length ? size.sub * 0.35 + sub.lines.length * Math.round(sub.s * 1.3) : 0) + 20 + details.length * Math.round(size.detail * 0.8 * 1.45);
      const above = introIn(width);
      const f = titleIn(width, size[which], size.threeFrom[which], last - top - below - above.h, (size[which][0]! > 90 ? 1.02 : 1.06) + L.lead, under ? 3 : size.lines);
      let y = top;
      put(above.lines, 600, above.s, 1.3, y, x, { color: "muted" });
      y += above.h;
      y += put(f.lines, L.weight, f.size, (f.size > 90 ? 0.98 : 1.06) + L.lead, y, x, { tight: true, track: L.track, family: L.family });
      if (sub.lines.length) y += size.sub * 0.35 + put(sub.lines, 500, sub.s, 1.3, y + size.sub * 0.35, x, { color: "accent" });
      // The company on a plain piece: bottom right, in the accent, with the details keeping clear of it.
      let taken = hosts && !panel ? W * 0.28 + 28 : 0;
      if (brand && !panel) {
        const b = fitTitle(brand, W * 0.28, size.brand, 23, L.family, m, 3, L.weight);
        taken = Math.max(taken, ...b.lines.map((l) => m.width(l, `${L.weight} ${b.size}px ${L.family}`) + 28));
        put(b.lines, L.weight, b.size, 1.12, last - b.lines.length * Math.round(b.size * 1.12), right, { right: true, color: "accent", tight: true, brand: true, track: L.track / 2, family: L.family });
      }
      const d = detailsIn(width - taken, last - (y + 20));
      put(d.lines, 400, d.s, 1.45, last - d.h, x);
    }
    // Where the words on the color are, for art that keeps clear of them and photos that darken under them.
    const onCover = runs.filter((r) => r.on === "cover" && !(r.brand && logo));
    const margin = size.sub * (named === "invitation" ? 1.1 : 0.65);
    const avoid: Rect[] = onCover.map((r) => roomOf(r, margin, m));
    if (logo?.on === "cover") avoid.push({ x: (logo.center ? logo.x - logo.maxW / 2 : logo.x) - margin, y: (logo.bottom ? logo.y - logo.h : logo.y) - margin, w: logo.maxW + margin * 2, h: logo.h + margin * 2 });
    const wordsTop = Math.min(H, ...onCover.filter((r) => !r.brand || panel?.h === H).map((r) => r.y - r.lh / 2), ...(logo?.on === "cover" && logo.bottom ? [logo.y - logo.h] : []));
    const initial = ([...(title || brand)][0] ?? "").toUpperCase();
    const data: DesignData = { look, photo: layout === "clean" ? "" : photo, logo, avoid, wordsTop, initial, scale, w: W, h: H, size, layout, panel, runs, rules, tear, family: L.family,
      said: [intro, subtitle, brand, ...items.map((i) => i.heading ?? [i.name, i.price, i.note].filter(Boolean).join(", ")), ...details].filter(Boolean).join(". ") };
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
    const photo = d.photo ? ctx.image(d.photo) : null, shot = photo?.status === "ready" ? photo.image : undefined;
    const over: Theme = shot ? photoTheme(theme) : coverTheme(theme, d.look[1]);
    const full = coverSource(over);
    g.save();
    g.transform(s, 0, 0, s, box.x * (1 - s), box.y * (1 - s));
    const radius = theme.deck?.square ? 0 : d.size.radius, path = () => d.tear ? ticketPath(g, box.x, box.y, d.w, d.h, radius, d.tear) : ctx.roundRect(box.x, box.y, d.w, d.h, radius);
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
    const from = box.x + (d.panel && d.size.panelOn === "right" ? d.w - d.panel.w : 0), framed = !!d.panel && d.size.panelOn === "frame";
    if (colored) {
      g.save();
      path();
      g.clip();
      g.beginPath();
      g.rect(from, box.y, colored.w, colored.h);
      g.clip();
      // A narrow panel shows the right part of a wider cover, so its lines keep their sweep.
      const side = !!d.panel && d.size.panelOn === "left", kind = d.look[0];
      const wide = Math.max(colored.w, side && kind === "flow" ? d.h * 1.25 : 0);
      if (full && shot) {
        const named = !!d.logo || d.runs.some((r) => r.brand);
        paintPhoto(g, shot, { x: from, y: box.y, ...colored }, full.cover, full.art.main, !d.size.over && (d.panel && !side || (side && !named)) ? null : box.y + d.wordsTop, !d.logo && named && !side);
      } else if (full) {
        paintCover(g, from + colored.w - wide, box.y, wide, colored.h, full.cover, full.art, kind, {
          avoid: d.avoid.map((a) => ({ ...a, x: a.x + box.x, y: a.y + box.y })), initial: d.initial, family: d.family, panel: !!d.panel,
        });
      }
      g.restore();
    }
    // A certificate's words lie on a plain sheet inside the color, with a fine line around them.
    if (framed || (d.size.framed && d.layout === "clean")) {
      const inset = d.h * (d.size.panelOn === "frame" ? d.size.panel : 0.03), line = framed ? inset + 14 : inset;
      if (framed) { ctx.roundRect(box.x + inset, box.y + inset, d.w - inset * 2, d.h - inset * 2, radius * 0.5); g.fillStyle = c.raised; g.fill(); }
      ctx.roundRect(box.x + line, box.y + line, d.w - line * 2, d.h - line * 2, radius * 0.35);
      g.lineWidth = 2;
      g.strokeStyle = c.accent;
      g.stroke();
    }
    if (d.layout !== "cover" || !full) {
      path();
      g.lineWidth = 1 / s;
      g.strokeStyle = c.line;
      if (isDarkTheme(theme) || !colored || !full) g.stroke();
    }
    const mark = d.logo && theme.deck?.logo ? ctx.image(theme.deck.logo) : null;
    const marked = mark?.status === "ready" && !!mark.image;
    if (d.logo && marked) {
      const behind = d.logo.on === "card" ? c.raised : shot || !full ? null : d.logo.bottom ? full.cover.deep : full.cover.mid;
      paintLogo(ctx, mark!.image!, { ...d.logo, x: d.logo.x + box.x, y: d.logo.y + box.y }, behind);
    }
    for (const r of d.rules) paintRule(g, box.x + r.x, box.y + r.y, r, r.on === "cover" ? over : theme);
    if (d.tear) {
      const on = d.layout === "cover" ? over : theme;
      if (!d.panel) paintRule(g, box.x + d.tear, box.y + NOTCH + 12, { tall: d.h - (NOTCH + 12) * 2, dashed: true, color: "line", w: 0 }, on);
    }
    paintRuns(g, box.x, box.y, marked ? d.runs.filter((r) => !r.brand) : d.runs, theme, over);
    g.restore();
  },
};

/** How deep a ticket's notches are, at the ends of its tear. */
const NOTCH = 20;
function ticketPath(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, tear: number): void {
  g.beginPath();
  g.moveTo(x + r, y);
  g.lineTo(x + tear - NOTCH, y);
  g.arc(x + tear, y, NOTCH, Math.PI, 0, true);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.lineTo(x + tear + NOTCH, y + h);
  g.arc(x + tear, y + h, NOTCH, 0, Math.PI, true);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function paintRule(g: CanvasRenderingContext2D, x: number, y: number, r: Pick<Rule, "w" | "tall" | "dashed" | "color">, theme: Theme): void {
  g.save();
  g.strokeStyle = r.color === "accent" ? theme.colors.accent : theme.colors.muted;
  g.globalAlpha = r.color === "accent" ? 1 : 0.45;
  g.lineWidth = r.color === "accent" ? 3 : r.dashed ? 3 : 2;
  if (r.dashed) g.setLineDash([3, 11]);
  g.lineCap = "round";
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x + r.w, y + (r.tall ?? 0));
  g.stroke();
  g.restore();
}
