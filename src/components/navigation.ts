import { toNumber } from "../data";
import { liftUntil } from "../contrast";
import { isForcedColors, SCRIM_CONTRAST } from "../scrim";
import { mixColors, parseColor, type Theme } from "../theme";
import { MOTION } from "../design";
import type { ComponentDef, ElementView, LayoutContext, PropReader } from "../component";
import type { Box, SayShapeNode, Value } from "../types";
import { wrapText } from "../text";
import { fitText } from "./input";
import { capsuleRadius, GLASS_INSET, hasBackdrop, paintGlassBubble, paintGlassTrack, quietOnTrack, slideBubble } from "./glass-pill";
import { chevron, fillTint, gapProp, onProp, paintPill, partBox, pillWidth, runOn, stack, themeFont } from "./util";

// ---------------------------------------------------------------- tabs

/** The strip's height, the glass capsule drawn inside it, and the space around each label. */
const BAR_H = 42, CAPSULE_H = 40, TAB_PAD = 16;

/** The value a tab stands for: its value= prop, or its label. */
function tabValue(node: SayShapeNode, props: (n: SayShapeNode) => PropReader): Value {
  const p = props(node);
  return p.has("value") ? (p.value("value") ?? "") : p.text();
}

/** Which visible tab is selected: the one matching bind=, or the first. */
function selectedTab(tabs: SayShapeNode[], current: Value | undefined, props: (n: SayShapeNode) => PropReader): SayShapeNode | undefined {
  return tabs.find((t) => tabValue(t, props) === current) ?? tabs[0];
}

interface TabCell { node: SayShapeNode; label: string; value: Value; x: number; w: number; badge: string; pillW: number; /** Narrower than its label (one tab wider than the whole strip): only then is its label cut. */ squeezed: boolean }

/** What layout leaves for paint: the tabs at their own widths, and how far the strip scrolls when they don't fit. */
interface TabsData { cells: TabCell[]; font: string; selected?: string; scroll?: { max: number }; /** The capsule's width: around its tabs, up to the whole strip. */ width: number; /** A photo or gradient is behind it, to blur. */ blur: boolean; /** On its way from one tab's height to another's. */ gliding?: boolean }

/** How far the edge fade reaches over tabs scrolled out of sight. */
const TAB_FADE = 32;

/** The strip's offset, kept in range. */
function tabOffset(v: ElementView | undefined, d: TabsData): number {
  const max = d.scroll?.max ?? 0;
  const x = Math.max(0, Math.min(max, v?.x ?? 0));
  if (v) v.x = x;
  return x;
}

/** Scroll so a tab is wholly in sight (with room for the fade), moving as little as possible. */
function revealTab(v: ElementView, d: TabsData, cell: TabCell, left: number, width: number): void {
  const x = tabOffset(v, d), at = cell.x - left;
  const margin = Math.min(TAB_FADE, Math.max(0, (width - cell.w) / 2));
  if (at - margin < x) v.x = at - margin;
  else if (at + cell.w + margin > x + width) v.x = at + cell.w + margin - width;
  tabOffset(v, d);
}

/** A color at no opacity, for the end of a fade. */
function clear(color: string): string {
  const c = parseColor(color);
  return c ? `rgba(${c[0]}, ${c[1]}, ${c[2]}, 0)` : "rgba(0, 0, 0, 0)";
}

/** A tab's count pill: its height, and the space between it and the label. */
const TAB_PILL_H = 18, TAB_PILL_GAP = 6;

export const tabs: ComponentDef = {
  type: "tabs",
  category: "navigation",
  description: "A row of tabs that switches between sections. Only the selected tab's content is shown.",
  props: {
    bind: { type: "state", required: true, description: "The state name holding the selected tab's value." },
    on: onProp("after the user switches tabs"),
  },
  children: ["tab"],
  example: `state view=overview
tabs bind=view
  tab "Overview" value=overview
    text "Light, quick-drying trail runners."
  tab "Specs" value=specs
    text "280 g, 6 mm drop."`,
  showing(box) {
    const d = box.data as unknown as TabsData | undefined;
    const index = d?.cells.findIndex((c) => c.node.id === d.selected) ?? -1;
    return index < 0 ? null : { id: d!.selected!, index };
  },
  semantics(box) {
    const { cells, selected } = (box.data as { cells: TabCell[]; selected?: string } | undefined) ?? { cells: [] };
    // A tablist holds only its tabs; the selected tab's panel follows it.
    return {
      role: "tablist",
      contentAfter: true,
      parts: cells.map((cell) => ({ detail: cell.value, role: "tab" as const, name: cell.badge ? `${cell.label}, ${cell.badge}` : cell.label, selected: cell.node.id === selected })),
    };
  },
  layout(box, ctx) {
    const p = ctx.props(box.node);
    const kids = ctx.visibleChildren(box.node);
    const current = p.bound();
    const selected = selectedTab(kids, current, ctx.props);
    const font = themeFont(ctx.theme, 600, 14);
    const badges = kids.map((k) => ctx.props(k).str("badge"));
    const pills = badges.map((b) => (b ? pillWidth(ctx, b, null) : 0));
    const natural = kids.map((k, i) => ctx.measure.width(ctx.props(k).text(), font) + (pills[i] ? pills[i]! + TAB_PILL_GAP : 0) + TAB_PAD * 2);
    // Each tab at its own width: labels are never cut down to "Day …". Tabs that don't fit scroll
    // sideways (a swipe, the wheel sideways, the keyboard), the selected one brought into view.
    let x = box.x + GLASS_INSET;
    const inner = Math.max(0, box.w - GLASS_INSET * 2);
    const cells: TabCell[] = kids.map((k, i) => {
      const w = Math.min(natural[i]!, inner);
      const cell = { node: k, label: ctx.props(k).text(), value: tabValue(k, ctx.props), x, w, badge: badges[i]!, pillW: pills[i]!, squeezed: w < natural[i]! };
      x += w;
      return cell;
    });
    const total = x - box.x + GLASS_INSET;
    const data: TabsData = { cells, font, selected: selected?.id, width: Math.min(total, box.w), blur: hasBackdrop(box.node, ctx), ...(total > box.w + 0.5 ? { scroll: { max: total - box.w } } : {}) };
    box.data = data as unknown as Box["data"];
    const v = ctx.view?.(box.node);
    let changed = false;
    if (v) {
      const at = selected ? cells.findIndex((c) => c.node.id === selected.id) : -1;
      // A newly selected tab (pressed, or set from state) is scrolled into view; otherwise the strip stays where it was put.
      if (at >= 0 && v.sel !== at) { changed = v.sel !== undefined; v.sel = at; revealTab(v, data, cells[at]!, box.x, box.w); }
      tabOffset(v, data);
    }
    const top = box.y + BAR_H + 14;
    let h = BAR_H;
    for (const k of kids) {
      if (k === selected) {
        const kb = ctx.layout(k, box.x, top, box.w);
        box.children.push(kb);
        h = BAR_H + 14 + kb.h;
      } else {
        // Unselected tabs keep an empty box, so their content isn't laid out or painted.
        box.children.push({ node: k, x: box.x, y: box.y + BAR_H, w: box.w, h: 0, children: [] });
      }
    }
    box.h = h;
    if (v) {
      // From one tab to the next the height glides, so what's below does too. Any other change of height is at once.
      if (changed) { v.turn = (v.turn ?? 0) + 1; v.fromH = v.lastH ?? h; }
      const turn = v.turn ?? 0, moved = Math.max(0, Math.min(1, (ctx.tween?.(box.node, "tabs:turn", turn) ?? turn) - (turn - 1)));
      if (moved < 1) { box.h = v.fromH! + (h - v.fromH!) * moved; data.gliding = true; }
      v.lastH = box.h;
    }
  },
  // A taller tab on its way open shows as far as it has got, instead of over what's below.
  clipChildren: (box) => ((box.data as unknown as TabsData | undefined)?.gliding ? { x: box.x - 8, y: box.y, w: box.w + 16, h: box.h } : null),
  paint(box, ctx) {
    const { g, theme } = ctx;
    const c = theme.colors;
    const d = box.data as unknown as TabsData;
    const { cells, font, selected } = d;
    const v = ctx.view(box.node);
    // The keyboard landing on a tab out of sight brings it into view.
    for (const cell of cells) if (d.scroll && ctx.isFocused(box.node, cell.value)) revealTab(v, d, cell, box.x, box.w);
    const sx = tabOffset(v, d);
    const track = { x: box.x, y: box.y + (BAR_H - CAPSULE_H) / 2, w: d.width, h: CAPSULE_H };
    if (cells.length) paintGlassTrack(ctx, box, track, d.blur);
    g.save();
    if (d.scroll) { ctx.roundRect(track.x, track.y, track.w, track.h, capsuleRadius(theme, track.h)); g.clip(); }
    const bubbleY = track.y + GLASS_INSET, bubbleH = track.h - GLASS_INSET * 2;
    const chosen = cells.find((cell) => cell.node.id === selected);
    if (chosen) {
      const b = slideBubble(ctx, box.node, "tabs:bubble", chosen.x - box.x, chosen.w);
      paintGlassBubble(ctx, { x: box.x + b.x - sx, y: bubbleY, w: b.w, h: bubbleH }, d.blur);
    }
    const quiet = quietOnTrack(theme, d.blur);
    // Where more tabs are out of sight, labels fade out toward that edge.
    const fadeLeft = sx > 0.5, fadeRight = !!d.scroll && sx < d.scroll.max - 0.5;
    const ink = (color: string): string | CanvasGradient => {
      if (!fadeLeft && !fadeRight) return color;
      const grad = g.createLinearGradient(box.x, 0, box.x + box.w, 0);
      const f = Math.min(0.4, TAB_FADE / Math.max(1, box.w));
      grad.addColorStop(0, fadeLeft ? clear(color) : color);
      grad.addColorStop(f, color);
      grad.addColorStop(1 - f, color);
      grad.addColorStop(1, fadeRight ? clear(color) : color);
      return grad;
    };
    g.font = font;
    g.textAlign = "center";
    g.textBaseline = "middle";
    for (const cell of cells) {
      const cx = cell.x - sx;
      const l = Math.max(cx, box.x), r = Math.min(cx + cell.w, box.x + box.w);
      if (r - l < 1) continue;
      const on = cell.node.id === selected;
      const part = partBox(box, cx, box.y, cell.w, BAR_H);
      const hover = ctx.tween(box.node, "tab:hover:" + String(cell.value),
        !on && ctx.isHovered(box.node, cell.value) ? 1 : 0, MOTION.hover);
      if (hover > 0) {
        ctx.roundRect(part.x, bubbleY, part.w, bubbleH, capsuleRadius(theme, bubbleH));
        fillTint(g, c.ink, 0.05 * hover);
      }
      g.fillStyle = ink(on ? c.ink : quiet);
      if (cell.badge) {
        // The label and its count pill are centred together.
        const room = Math.max(0, cell.w - 8 - cell.pillW - TAB_PILL_GAP);
        const label = cell.squeezed ? fitText(g, cell.label, room) : cell.label;
        const textW = g.measureText(label).width;
        const left = cx + (cell.w - (textW + TAB_PILL_GAP + cell.pillW)) / 2;
        g.textAlign = "left";
        g.fillText(label, left, box.y + BAR_H / 2);
        paintPill(ctx, { x: left + textW + TAB_PILL_GAP, y: box.y + (BAR_H - TAB_PILL_H) / 2, w: cell.pillW, h: TAB_PILL_H }, cell.badge, on ? c.accent : quiet, "soft", null);
        g.font = font;
        g.textAlign = "center";
      } else g.fillText(cell.squeezed ? fitText(g, cell.label, Math.max(0, cell.w - 8)) : cell.label, cx + cell.w / 2, box.y + BAR_H / 2);
      // Pressable only where it's in sight.
      ctx.addHit({ ...partBox(box, l, box.y, r - l, BAR_H), data: d as unknown as Box["data"] }, { detail: cell.value, ringRadius: capsuleRadius(theme, BAR_H) });
    }
    g.restore();
  },
  wheel(ctx) {
    const d = ctx.target.box.data as unknown as TabsData | undefined;
    if (!d?.scroll) return false;
    // Only sideways movement scrolls the strip; up and down stay with the page.
    const dx = ctx.deltaX || (ctx.shiftKey ? ctx.deltaY : 0);
    if (!dx) return false;
    const v = ctx.view(ctx.target.node), before = tabOffset(v, d);
    v.x = before + dx;
    return Math.abs(tabOffset(v, d) - before) > 0.01;
  },
  press(ctx) {
    const key = ctx.props(ctx.target.node).raw("bind");
    if (!key || ctx.target.detail === undefined) return;
    ctx.set(key, ctx.target.detail as Value);
    runOn(ctx);
  },
};

export const tab: ComponentDef = {
  type: "tab",
  category: "navigation",
  description: "One tab inside tabs: its label, and the content shown while it is selected.",
  text: { description: "The tab's label.", required: true },
  props: {
    value: { type: "string", description: "What the tabs' bind= holds while this tab is selected (default: the label)." },
    badge: { type: "string", description: "A small count after the label." },
    gap: gapProp(12),
  },
  children: "any",
  parents: ["tabs"],
  example: `tab "Reviews" value=reviews
  text "4.8 out of 5 from 212 hikers."`,
  semantics(box, ctx) {
    // Only the selected tab is laid out with content; the others are empty boxes.
    return box.h > 0 ? { role: "tabpanel", name: ctx.props(box.node).text() } : false;
  },
  layout(box, ctx) {
    stack(box, ctx, 0, ctx.props(box.node).num("gap", 12));
  },
};

// ---------------------------------------------------------------- breadcrumb

const CRUMB_H = 22;
/** The space between two steps, with the chevron in its middle. */
const SEP_W = 20;

interface Crumb { text: string; x: number; y: number; w: number; last: boolean }

/** Lay crumbs out left to right, wrapping onto a new line when one doesn't fit. */
function flowCrumbs(box: Box, ctx: LayoutContext, items: string[], font: string, currentFont: string): { crumbs: Crumb[]; height: number } {
  const crumbs: Crumb[] = [];
  let x = box.x, y = box.y;
  items.forEach((text, i) => {
    const last = i === items.length - 1;
    // A step that isn't the last keeps room for its chevron.
    const w = Math.min(box.w - (last ? 0 : SEP_W), ctx.measure.width(text, last ? currentFont : font));
    if (x > box.x && x + w > box.x + box.w) { x = box.x; y += CRUMB_H; }
    crumbs.push({ text, x, y, w, last });
    x += w + SEP_W;
  });
  return { crumbs, height: crumbs.length ? y - box.y + CRUMB_H : CRUMB_H };
}

const quietCrumbs = new WeakMap<Theme, string>();

/** The muted color, moved toward ink until it reads on the page and on a card. */
export function quietCrumb(theme: Theme): string {
  let out = quietCrumbs.get(theme);
  if (out === undefined) {
    const c = theme.colors;
    out = liftUntil(c.muted, c.ink, [c.surface, c.raised], SCRIM_CONTRAST);
    quietCrumbs.set(theme, out);
  }
  return out;
}

export const breadcrumb: ComponentDef = {
  type: "breadcrumb",
  category: "navigation",
  description: "Where the user is, as a path like Shop / Shoes / Trail runners. Earlier steps can be pressed to go back.",
  text: { description: "The steps, separated by slashes. The last one is the current page.", required: true },
  props: {
    bind: { type: "state", description: "State that receives the pressed step's text." },
    on: onProp("after a step is pressed"),
  },
  example: `state at="Trail runners"
breadcrumb "Shop / Shoes / Trail runners" bind=at`,
  semantics(box, ctx) {
    const p = ctx.props(box.node);
    const { crumbs } = (box.data as { crumbs: Crumb[] } | undefined) ?? { crumbs: [] };
    const pressable = p.has("bind") || p.has("on");
    return {
      role: "navigation",
      name: "Breadcrumb",
      parts: crumbs.map((cr) => cr.last
        ? { detail: `current:${cr.text}`, role: "text" as const, name: cr.text, current: "page" as const }
        : { detail: cr.text, role: pressable ? "link" as const : "text" as const, name: cr.text }),
    };
  },
  layout(box, ctx) {
    const items = ctx.props(box.node).text().split("/").map((s) => s.trim()).filter(Boolean);
    const font = themeFont(ctx.theme, 400, 14);
    const { crumbs, height } = flowCrumbs(box, ctx, items, font, themeFont(ctx.theme, 600, 14));
    box.data = { crumbs, font };
    box.h = height;
  },
  paint(box, ctx) {
    const p = ctx.props(box.node);
    const { g, theme } = ctx;
    const c = theme.colors;
    const { crumbs, font } = box.data as { crumbs: Crumb[]; font: string };
    const pressable = p.has("bind") || p.has("on");
    const quiet = quietCrumb(theme);
    // Forced colors keep the person's link color: it is how they tell what can be pressed.
    const link = isForcedColors(theme) ? c.accent : quiet;
    g.textAlign = "left";
    g.textBaseline = "middle";
    for (const cr of crumbs) {
      const active = pressable && !cr.last;
      const hover = active ? ctx.tween(box.node, "crumb:hover:" + cr.text, ctx.isHovered(box.node, cr.text) ? 1 : 0, MOTION.hover) : 0;
      g.font = cr.last ? ctx.font(600, 14) : font;
      const rest = active ? link : quiet;
      g.fillStyle = cr.last ? c.ink : hover > 0 ? (mixColors(rest, c.ink, hover) ?? c.ink) : rest;
      g.fillText(fitText(g, cr.text, box.x + box.w - cr.x), cr.x, cr.y + CRUMB_H / 2);
      if (!cr.last) chevron(g, cr.x + cr.w + SEP_W / 2, cr.y + CRUMB_H / 2, 8, "right", quiet);
      if (active) ctx.addHit(partBox(box, cr.x, cr.y, cr.w, CRUMB_H), { detail: cr.text });
    }
  },
  press(ctx) {
    const key = ctx.props(ctx.target.node).raw("bind");
    if (key && typeof ctx.target.detail === "string") ctx.set(key, ctx.target.detail);
    runOn(ctx);
  },
};

// ---------------------------------------------------------------- pagination

const PAGE = 36, PAGE_GAP = 4;

/** The slots to show: page numbers and gaps ("…"), at most 7 between the arrows. */
export function pageSlots(current: number, pages: number): Array<number | "…"> {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  if (current <= 4) return [1, 2, 3, 4, 5, "…", pages];
  if (current >= pages - 3) return [1, "…", pages - 4, pages - 3, pages - 2, pages - 1, pages];
  return [1, "…", current - 1, current, current + 1, "…", pages];
}

function pageState(p: PropReader) {
  const pages = Math.max(1, Math.min(100000, Math.round(p.num("pages", 1))));
  const raw = Math.round(toNumber(p.bound()));
  const current = Number.isFinite(raw) ? Math.max(1, Math.min(pages, raw)) : 1;
  return { pages, current };
}

export const pagination: ComponentDef = {
  type: "pagination",
  category: "navigation",
  description: "Previous, next and page-number buttons for moving through pages of results. Show the current page's items with slice(rows, (page - 1) * 10, page * 10).",
  props: {
    bind: { type: "state", required: true, description: "The number state holding the current page, starting at 1." },
    pages: { type: "number", required: true, description: "How many pages there are, e.g. pages={ceil(len(rows) / 10)}." },
    on: onProp("after the page changes"),
  },
  example: `state page=3
pagination bind=page pages=12`,
  semantics(box, ctx) {
    const { pages, current } = pageState(ctx.props(box.node));
    const numbers = pageSlots(current, pages).filter((s): s is number => s !== "…");
    return {
      role: "navigation",
      name: ctx.textBefore() ?? "Pages",
      parts: [
        { detail: "prev", role: "button", name: "Previous page", disabled: current <= 1 || undefined },
        ...numbers.map((n) => ({ detail: n, role: "button" as const, name: `Page ${n}`, current: n === current ? "page" as const : undefined })),
        { detail: "next", role: "button", name: "Next page", disabled: current >= pages || undefined },
      ],
    };
  },
  layout(box, ctx) {
    box.data = { blur: hasBackdrop(box.node, ctx) };
    box.h = PAGE;
  },
  paint(box, ctx) {
    const p = ctx.props(box.node);
    const { g, theme } = ctx;
    const c = theme.colors;
    const { pages, current } = pageState(p);
    const slots: Array<{ kind: "prev" | "next" | "page" | "gap"; page?: number }> = [
      { kind: "prev" },
      ...pageSlots(current, pages).map((s) => (s === "…" ? { kind: "gap" as const } : { kind: "page" as const, page: s })),
      { kind: "next" },
    ];
    const size = Math.max(16, Math.min(PAGE, (box.w - PAGE_GAP * (slots.length - 1)) / slots.length));
    const y = box.y + (box.h - size) / 2;
    const { blur } = box.data as { blur: boolean };
    const round = capsuleRadius(theme, size);
    const at = slots.findIndex((slot) => slot.page === current);
    // One bubble that slides to the chosen page, drawn before the numbers.
    const b = slideBubble(ctx, box.node, "pagination:bubble", at * (size + PAGE_GAP), size);
    const bubble = { x: box.x + b.x, y, w: b.w, h: size };
    // With no track behind it, a soft ink capsule keeps the clear glass apart from a white card.
    // Not over a photo or gradient, where ink would take contrast from the number.
    if (!blur && !isForcedColors(theme)) {
      ctx.roundRect(bubble.x, bubble.y, bubble.w, bubble.h, round);
      fillTint(g, c.ink, 0.1);
    }
    paintGlassBubble(ctx, bubble, blur);
    g.textAlign = "center";
    g.textBaseline = "middle";
    slots.forEach((slot, i) => {
      const x = box.x + i * (size + PAGE_GAP);
      const part = partBox(box, x, y, size, size);
      const target = slot.kind === "prev" ? current - 1 : slot.kind === "next" ? current + 1 : slot.page;
      const enabled = target !== undefined && target >= 1 && target <= pages && target !== current;
      const detail = slot.kind === "page" ? slot.page : slot.kind;
      if (slot.page !== current) {
        const hover = ctx.tween(box.node, "pagination:hover:" + String(detail),
          enabled && ctx.isHovered(box.node, detail) ? 1 : 0, MOTION.hover);
        if (hover > 0) {
          ctx.roundRect(x, y, size, size, round);
          fillTint(g, c.ink, 0.055 * hover);
        }
      }
      if (slot.kind === "prev" || slot.kind === "next") {
        g.save();
        if (!enabled) g.globalAlpha *= 0.35;
        chevron(g, x + size / 2, y + size / 2, 10, slot.kind === "prev" ? "left" : "right", c.ink);
        g.restore();
      } else {
        g.font = ctx.font(slot.page === current ? 600 : 400, 14);
        g.fillStyle = slot.kind === "gap" ? c.muted : c.ink;
        g.fillText(slot.kind === "gap" ? "…" : String(slot.page), x + size / 2, y + size / 2 + 1, size - 4);
      }
      if (enabled) ctx.addHit(part, { detail, ringRadius: round });
    });
  },
  press(ctx) {
    const p = ctx.props(ctx.target.node);
    const key = p.raw("bind");
    if (!key) return;
    const { pages, current } = pageState(p);
    const d = ctx.target.detail;
    const next = d === "prev" ? current - 1 : d === "next" ? current + 1 : typeof d === "number" ? d : current;
    ctx.set(key, Math.max(1, Math.min(pages, next)));
    runOn(ctx);
  },
};

// ---------------------------------------------------------------- screen

/** The state name holding the visible screen (kept in sync by the engine). */
const SCREEN_STATE = "screen";

export const screen: ComponentDef = {
  type: "screen",
  category: "navigation",
  description: "One screen of a multi-screen interface. Only one screen shows at a time: the first, until a button runs go:name or back.",
  props: {
    name: { type: "name", required: true, description: "The screen's name, used by go:name. The visible screen's name is in {screen}." },
    title: { type: "string", description: "A heading shown at the top of the screen." },
    gap: gapProp(14),
  },
  children: "any",
  parents: ["root"],
  example: `screen name=cart title="Your cart"
  text "2 items"
  button "Checkout" on=go:checkout
screen name=checkout title="Checkout"
  text "Pay with card"
  button "Back to cart" variant=secondary on=back`,
  visible(node, scope) {
    // A screen without a name is called "" in the engine's list of screens, so a lone one
    // (screen title="Team hours") still shows instead of leaving the whole spec blank.
    return scope(SCREEN_STATE) === (node.props.name ?? "");
  },
  semantics(box, ctx) {
    const p = ctx.props(box.node);
    const title = p.str("title");
    // A region named by its title, which it draws as its heading.
    return {
      role: "region",
      name: title || p.str("name"),
      parts: title ? [{ detail: "title", role: "heading", level: 1, name: title }] : undefined,
    };
  },
  layout(box, ctx) {
    const p = ctx.props(box.node);
    const gap = Math.max(0, p.num("gap", 14));
    const t = ctx.theme;
    let y = box.y;
    if (p.has("title")) {
      const font = themeFont(t, 600, t.text.title);
      const lh = Math.round(t.text.title * 1.35);
      const lines = wrapText(p.str("title"), box.w, font, ctx.measure);
      box.data = { lines, font, lh };
      y += lines.length * lh + gap;
    }
    ctx.visibleChildren(box.node).forEach((k, i) => {
      if (i) y += gap;
      const kb = ctx.layout(k, box.x, y, box.w);
      box.children.push(kb);
      y += kb.h;
    });
    box.h = y - box.y;
  },
  paint(box, ctx) {
    const d = box.data as { lines: string[]; font: string; lh: number } | undefined;
    if (!d) return;
    const { g, theme } = ctx;
    g.font = d.font;
    g.fillStyle = theme.colors.ink;
    g.textAlign = "left";
    g.textBaseline = "middle";
    d.lines.forEach((l, i) => g.fillText(l, box.x, box.y + d.lh * i + d.lh / 2 + 1));
  },
};
