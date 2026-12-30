/**
 * deck: slides shown one at a time. Nothing sits under the slide: a small
 * glass control with arrows and a dot per slide shows on it while a mouse is
 * over the deck, after a tap, or while the keyboard is on it. Which slide shows lives in state (bind=), the
 * way a carousel keeps its page; Left, Right, Home and End move between
 * slides while one of its controls has focus.
 *
 * Only the slide shown is laid out, so the others are neither drawn, pressed
 * nor read out.
 */
import type { ComponentDef, DragContext, PressContext } from "../../component";
import { toNumber } from "../../data";
import { drawIcon } from "../../icons";
import type { Box, SayShapeNode } from "../../types";
import { fillTint, onProp, partBox, runOn } from "../util";
import { lookFor, MOODS, type Look } from "../design/looks";
import { backOf, controlOf, fadeOf, placeOf, pushOf, TALL_BELOW } from "./slide";
import { GLASS_BLUR } from "../../glass";
import { colorAt } from "../../glass-panel";
import { isForcedColors } from "../../scrim";
import { isDarkTheme } from "../../theme";

interface DeckData {
  [key: string]: unknown;
  page: number;
  count: number;
  titles: string[];
}

/** Slides per deck, from its last layout, for the keys. */
const countOf = new WeakMap<SayShapeNode, number>();
/** The slide a deck last showed at rest, for its color. */
const lastOf = new WeakMap<SayShapeNode, { page: number; node: SayShapeNode }>();
/** Where a sideways swipe over a deck's slide started, while the finger or pointer is down. */
const swipeFrom = new WeakMap<SayShapeNode, number>();
/** How far sideways counts as a swipe to the next or previous slide, in pixels. */
export const SWIPE_DISTANCE = 48;
/** Less than this is a tap. */
const TAP_DISTANCE = 10;
const TRANSITIONS = ["push", "fade", "none"] as const;
const MOTIONS = ["auto", "none"] as const;
/** How long a slide takes to fade in, in milliseconds. */
const FADE_MS = 260;
/** The control on the slide: its height, its dots, and how long it takes to come and go. */
const DOT = 6, CONTROLS_MS = 160;

const dataOf = (b: Box): DeckData | undefined => b.data as DeckData | undefined;

function pageOf(raw: unknown, count: number): number {
  const n = Math.round(toNumber(raw as never));
  return Number.isFinite(n) ? Math.min(Math.max(0, n), Math.max(0, count - 1)) : 0;
}

function goTo(ctx: PressContext, page: number): void {
  const node = ctx.target.node;
  const p = ctx.props(node);
  const key = p.raw("bind");
  const count = countOf.get(node) ?? 1;
  const to = Math.min(Math.max(0, page), Math.max(0, count - 1));
  if (!key || to === pageOf(p.bound(), count)) return;
  ctx.set(key, to);
  runOn(ctx);
}

export const deck: ComponentDef = {
  type: "deck",
  category: "layout",
  description: "A slide deck: slides shown one at a time, with arrows and dots to move between them (and a sideways swipe on a touch screen), for presenting a story in a few steps, like a business review; put a slide per step inside it. State is shared by every slide, so one control, such as a segmented for the region, can change what all of them show, and a button with on=set:page:3 jumps to the fourth slide.",
  props: {
    bind: { type: "state", required: true, description: "The state name holding the slide shown, starting at 0." },
    numbers: { type: "boolean", default: true, description: "Show the slide's number, like 2 / 4, in its corner." },
    footer: { type: "string", description: "A short line in the bottom left of every slide, e.g. footer=\"Northwind · Confidential\"." },
    progress: { type: "boolean", default: false, description: "true draws a thin bar along the bottom of each slide showing how far through the deck it is." },
    transition: { type: "enum", values: TRANSITIONS, default: "push", description: "push (the next slide comes in from the side people are going to), fade or none." },
    motion: { type: "enum", values: MOTIONS, default: "auto", description: "auto (a slide's parts come in once, the first time it's seen: numbers count up, bars grow, points take turns) or none." },
    mood: { type: "enum", values: MOODS, description: "How the whole deck should feel: calm, bold, elegant or playful." },
    variant: { type: "number", default: 1, description: "Another look for the same deck: 1, 2, 3." },
    on: onProp("after the slide changes"),
  },
  children: ["slide"],
  picks: [
    { for: "a presentation or slide deck, one idea per slide", write: "deck bind=page" },
  ],
  example: `state page=0
deck bind=page
  slide "Q3 business review" layout=title
    text "Revenue is up 18% on last year" style=lead tone=muted
  slide "Three numbers that sum up the quarter"
    grid min=220
      stat label="Revenue" value="$4.82M" change="+18%"
      stat label="New customers" value="312" change="+9%"`,
  minWidth: () => 240,
  layout(box, ctx) {
    const p = ctx.props(box.node);
    const slides = ctx.visibleChildren(box.node);
    const count = slides.length;
    const page = pageOf(p.bound(), count);
    countOf.set(box.node, count);
    const numbers = p.bool("numbers", true);
    const titles = slides.map((s) => ctx.props(s).text());
    const shown = slides[page];
    let h = 0;
    if (shown) {
      // Backup slides (appendix=true) are numbered apart, so "3 / 5" counts the slides people are taken through.
      const backup = slides.map((s) => ctx.props(s).bool("appendix", false));
      const mainCount = backup.filter((b) => !b).length, backupCount = count - mainCount;
      const before = backup.slice(0, page + 1).filter((b) => b === backup[page]).length;
      const label = backup[page] ? `Appendix ${before} / ${backupCount}` : `${before} / ${mainCount}`;
      // An agenda lists the slides people are taken through: not the opening slide, itself or the backup ones.
      // A deck in parts lists its parts.
      const kinds = slides.map((s) => ctx.props(s).str("layout")), parted = kinds.filter((k) => k === "section").length > 1;
      const agenda = slides
        .filter((s, i) => !backup[i] && (parted ? kinds[i] === "section" : !["title", "agenda", "quote"].includes(kinds[i]!)) && ctx.props(s).text().trim())
        .map((s) => ctx.props(s).text().trim());
      const footer = p.has("footer") ? p.str("footer").trim() : "";
      // Section slides share the opening's art in another strength, so parts stand apart but belong together.
      const mood = p.has("mood") ? p.oneOf("mood", MOODS, "calm") : undefined;
      const [art, tone] = lookFor(mood, p.num("variant", 1), "flow");
      // In a dark app a pale opening would glare: it takes the accent at full strength.
      const look: Look = [art, tone === "pale" && isDarkTheme(ctx.theme) ? "full" : tone];
      const section: Look = [art, look[1] === "full" ? "deep" : "full"];
      placeOf.set(shown, {
        index: page, count, numbers, label, agenda, look, section, ...(mood ? { mood } : {}), still: p.oneOf("motion", MOTIONS, "auto") === "none", tall: box.w < TALL_BELOW && ctx.theme.deck?.square !== true,
        ...(footer ? { footer } : {}),
        ...(p.bool("progress", false) && mainCount > 1 && !backup[page] ? { progress: before / mainCount } : {}),
      });
      const sb = ctx.layout(shown, box.x, box.y, box.w);
      box.children.push(sb);
      h = sb.h;
    }
    const data: DeckData = { page, count, titles };
    box.data = data;
    box.h = h;
  },
  semantics(box) {
    const d = dataOf(box);
    if (!d || !d.count) return null;
    const title = d.titles[d.page] || `Slide ${d.page + 1}`;
    if (d.count <= 1) return { role: "region", roleDescription: "slide deck", name: title, description: `Slide 1 of 1` };
    return {
      role: "region",
      roleDescription: "slide deck",
      name: title,
      description: `Slide ${d.page + 1} of ${d.count}`,
      parts: [
        { detail: "prev", role: "button", name: "Previous slide", ...(d.page <= 0 ? { disabled: true } : {}) },
        ...d.titles.map((tt, i) => ({ detail: `slide:${i}`, role: "button" as const, name: `Slide ${i + 1}${tt ? `: ${tt}` : ""}`, ...(i === d.page ? { current: true } : {}) })),
        { detail: "next", role: "button", name: "Next slide", ...(d.page >= d.count - 1 ? { disabled: true } : {}) },
      ],
    };
  },
  paint(box, ctx) {
    const d = dataOf(box);
    if (!d) return;
    const shown = box.children[0];
    if (shown) {
      // The page as a number that takes a moment to arrive: while it's on its way, the new slide is still covered.
      const p = ctx.props(box.node), how = placeOf.get(shown.node)?.still ? "none" : p.oneOf("transition", TRANSITIONS, "push");
      const at = how === "none" ? d.page : ctx.tween(box.node, "page", d.page, FADE_MS);
      const far = Math.min(1, Math.abs(at - d.page));
      fadeOf.set(shown.node, how === "fade" ? far : 0);
      pushOf.set(shown.node, how === "push" ? far * Math.sign(d.page - at) : 0);
      // Under a slide still clearing: the last one's color, so moving on never flashes the page behind the deck.
      const was = lastOf.get(box.node), under = was && was.page !== d.page ? backOf.get(was.node) : undefined;
      if (far > 0 && under) {
        ctx.roundRect(shown.x, shown.y, shown.w, shown.h, ctx.theme.radius.lg);
        ctx.g.fillStyle = under;
        ctx.g.fill();
      } else lastOf.set(box.node, { page: d.page, node: shown.node });
      // Under everything on the slide: a sideways swipe or drag over it moves between slides.
      if (d.count > 1) ctx.addHit(partBox(box, shown.x, shown.y, shown.w, shown.h), { detail: "swipe", focusable: false, ground: true });
    }
  },
  // Over the slide: the control for moving between slides, seen only while someone is at the deck.
  paintOver(box, ctx) {
    const d = dataOf(box), shown = box.children[0];
    if (!d || !shown || d.count <= 1) return;
    const { g, theme } = ctx;
    const c = theme.colors;
    const at = ctx.pointer;
    const over = !!at && at.x >= shown.x && at.x <= shown.x + shown.w && at.y >= shown.y && at.y <= shown.y + shown.h;
    const keyed = ["prev", "next", ...d.titles.map((_, i) => `slide:${i}`)].some((part) => ctx.isFocused(box.node, part));
    const seen = ctx.tween(box.node, "controls", over || keyed || ctx.view(box.node).controls ? 1 : 0, CONTROLS_MS);
    const { size, bottom } = controlOf(shown.h), y = shown.y + shown.h - size - bottom;
    // Dark glass on a light slide and on a cover alike, so it reads on whatever it's over.
    const dark = isDarkTheme(theme), forced = isForcedColors(theme), solid = forced || !!ctx.reducedTransparency;
    const glass = dark ? c.surface : c.ink, mark = dark ? c.ink : c.raised;
    const dot = DOT, gap = DOT;
    const dots = (d.count - 1) * (dot + gap) + dot * 2.5;
    const withDots = dots + size * 2 <= shown.w * 0.6;
    const w = size * 2 + (withDots ? dots + gap : 0), left = shown.x + (shown.w - w) / 2;
    g.save();
    g.globalAlpha *= seen;
    if (seen > 0.01) {
      const path = () => ctx.roundRect(left, y, w, size, size / 2);
      if (!solid && seen > 0.99) ctx.backdrop?.({ ...box, x: left, y, w, h: size }, path, GLASS_BLUR);
      path();
      fillTint(g, glass, solid ? 1 : 0.68);
      ctx.roundRect(left + 0.5, y + 0.5, w - 1, size - 1, size / 2);
      g.lineWidth = 1;
      g.strokeStyle = forced ? c.line : colorAt(mark, 0.2);
      g.stroke();
    }
    const arrow = (x: number, dir: "left" | "right", enabled: boolean) => {
      const detail = dir === "left" ? "prev" : "next";
      if (seen > 0.01) {
        if (enabled && ctx.isHovered(box.node, detail)) {
          g.beginPath();
          g.arc(x + size / 2, y + size / 2, size / 2 - 3, 0, Math.PI * 2);
          fillTint(g, mark, 0.18);
        }
        const icon = size * 0.46;
        drawIcon(g, dir === "left" ? "chevron-left" : "chevron-right", x + (size - icon) / 2, y + (size - icon) / 2, icon, colorAt(mark, enabled ? 1 : 0.35));
      }
      // Kept as a Tab stop at the ends too, so focus stays put; pressing it there does nothing.
      ctx.addHit(partBox(box, x, y, size, size), { detail, drags: false });
    };
    arrow(left, "left", d.page > 0);
    arrow(left + w - size, "right", d.page < d.count - 1);
    // Too many slides to fit: the dots aren't drawn, the arrows and keys still work.
    if (withDots) {
      let x = left + size + gap / 2;
      for (let i = 0; i < d.count; i++) {
        const dw = i === d.page ? dot * 2.5 : dot;
        if (seen > 0.01) {
          ctx.roundRect(x, y + (size - dot) / 2, dw, dot, dot / 2);
          fillTint(g, mark, i === d.page ? 1 : ctx.isHovered(box.node, `slide:${i}`) ? 0.8 : 0.45);
        }
        ctx.addHit(partBox(box, x - gap / 2, y, dw + gap, size), { detail: `slide:${i}`, drags: false });
        x += dw + gap;
      }
    }
    g.restore();
  },
  press(ctx) {
    const d = ctx.target.detail;
    const node = ctx.target.node;
    const page = pageOf(ctx.props(node).bound(), countOf.get(node) ?? 1);
    if (d === "prev") goTo(ctx, page - 1);
    else if (d === "next") goTo(ctx, page + 1);
    else if (typeof d === "string" && d.startsWith("slide:")) goTo(ctx, Number(d.slice(6)));
  },
  // Only the slide's own area is dragged (the arrows and dots are pressed): a swipe far enough sideways moves a slide.
  drag(ctx: DragContext) {
    const node = ctx.target.node;
    if (ctx.phase === "start") { swipeFrom.set(node, ctx.x); return; }
    if (ctx.phase !== "end") return;
    const from = swipeFrom.get(node);
    swipeFrom.delete(node);
    if (from === undefined || ctx.cancelled) return;
    const moved = ctx.x - from;
    // A finger can't hover: its tap shows the control for moving between slides, and another puts it away.
    if (ctx.touch && Math.abs(moved) < TAP_DISTANCE) { const v = ctx.view(node); v.controls = v.controls ? 0 : 1; return; }
    if (Math.abs(moved) < SWIPE_DISTANCE) return;
    const page = pageOf(ctx.props(node).bound(), countOf.get(node) ?? 1);
    goTo(ctx, moved < 0 ? page + 1 : page - 1);
  },
  key(ctx, k) {
    const node = ctx.target.node;
    const count = countOf.get(node) ?? 1;
    const page = pageOf(ctx.props(node).bound(), count);
    const to = k === "ArrowLeft" ? page - 1 : k === "ArrowRight" ? page + 1 : k === "Home" ? 0 : k === "End" ? count - 1 : null;
    if (to === null) return false;
    goTo(ctx, to);
    return true;
  },
};
