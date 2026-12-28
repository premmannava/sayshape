/**
 * segmented: a few options side by side in one track, one of them chosen.
 * The everyday way to switch a view (Chart | Table) or a period
 * (Week, Month, Year), lighter than tabs or a select.
 */
import { sizesOf } from "../theme";
import { MOTION } from "../design";
import type { ComponentDef, LayoutContext, PressContext } from "../component";
import type { SayShapeNode } from "../types";
import { fitText, ICON_TAP } from "./input";
import { capsuleRadius, GLASS_INSET as INSET, hasBackdrop, paintGlassBubble, paintGlassTrack, quietOnTrack, slideBubble } from "./glass-pill";
import { FORM_FIELDS, fillTint, onProp, partBox, readsName, runOn, siblingsOf, themeFont } from "./util";

const MAX_OPTIONS = 6;

/**
 * The options as written: comma-separated, trimmed, at most MAX_OPTIONS. Bars
 * are read as commas too, since models often write options="Week | Month".
 */
function optionsOf(raw: string): string[] {
  return allOptions(raw).slice(0, MAX_OPTIONS);
}

function allOptions(raw: string): string[] {
  return raw.split(/[,|]/).map((s) => s.trim()).filter(Boolean);
}

/** Whether an option is the bound value: options are text, so 30 is "30" (options="15,20,30" over years=30). */
function isOption(option: string, bound: unknown): boolean {
  return (typeof bound === "string" || typeof bound === "number") && String(bound) === option;
}

/** The option the bound value is, or none: a value that matches no option (a typo, a missing state) chooses nothing. */
function chosenOf(options: readonly string[], bound: unknown): string | undefined {
  return options.find((o) => isOption(o, bound));
}

/** A label's words, for comparing it with the text above. */
function wordsOf(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}

/** Whether text already names the choice: every word of the label is in it ("Delivery" under "Choose a delivery speed"). */
function saysLabel(text: string, label: string): boolean {
  const have = new Set(wordsOf(text));
  const want = wordsOf(label);
  return want.length > 0 && want.every((w) => have.has(w));
}

/**
 * Whether the chosen option switches what the screen shows (Chart | Table): an
 * if= somewhere reads the bound state on something other than form fields and
 * their notes. A choice that only brings in another field stays a form choice.
 */
function switchesView(root: SayShapeNode | undefined, bind: string): boolean {
  if (!root || !bind) return false;
  const gated: SayShapeNode[] = [];
  const walk = (n: SayShapeNode) => {
    for (const c of n.children) {
      const cond = c.props.if;
      if (cond !== undefined && readsName(cond, bind)) gated.push(...(c.type === "if" ? c.children : [c]));
      walk(c);
    }
  };
  walk(root);
  return gated.some((n) => !FORM_FIELDS.has(n.type) && n.type !== "text");
}

/** Containers whose form fields count as the control's neighbours: a card's fields set out in a row are still its fields. */
const GROUPS: ReadonlySet<string> = new Set(["row", "column", "grid"]);

/** Whether a sibling is a form field, or a row, column or grid holding one. */
function holdsField(n: SayShapeNode, ctx: LayoutContext): boolean {
  if (FORM_FIELDS.has(n.type)) return true;
  return GROUPS.has(n.type) && ctx.visibleChildren(n).some((c) => holdsField(c, ctx));
}

/**
 * The label to show above the track, or "" to leave it to screen readers. It
 * shows when the control sits among other form fields (beside it, or set out
 * in rows, columns and grids beside it), so it reads like their labels: not for
 * a view switcher, nor when the text just above says it already.
 */
function shownLabel(node: SayShapeNode, ctx: LayoutContext): string {
  const p = ctx.props(node);
  const label = p.str("label").trim();
  if (!label) return "";
  const siblings = siblingsOf(node, ctx);
  if (!siblings.some((s) => s !== node && holdsField(s, ctx))) return "";
  const before = siblings[siblings.indexOf(node) - 1];
  if (before?.type === "text" && saysLabel(ctx.props(before).text(), label)) return "";
  const lineage = ctx.ancestors?.(node) ?? [];
  if (switchesView(lineage[lineage.length - 1], p.raw("bind") ?? "")) return "";
  return label;
}

function choose(ctx: PressContext, value: string): void {
  const key = ctx.props(ctx.target.node).raw("bind");
  if (!key) return;
  // A number stays a number: options="15,20,30" over years=30 writes 15, not "15".
  const now = ctx.props(ctx.target.node).bound();
  const asNumber = typeof now === "number" && value.trim() !== "" && Number.isFinite(Number(value));
  ctx.set(key, asNumber ? Number(value) : value);
  runOn(ctx);
}

export const segmented: ComponentDef = {
  type: "segmented",
  category: "input",
  description: "Two to six short options in one track, one chosen, like Week, Month and Year, or Chart and Table. Show different content for each with if=.",
  props: {
    bind: { type: "state", required: true, description: "The state name holding the chosen option's text, or its number when it holds a number (years=30 with options=\"15,20,30\")." },
    label: { type: "string", description: "What the choice is about, e.g. label=\"Period\". Shown above it among other form fields, like their labels; otherwise read by screen readers. Default: the text just above it." },
    options: { type: "string", required: true, description: "The options, comma-separated, e.g. options=\"Week,Month,Year\". At most 6, one or two words each." },
    on: onProp("after the choice changes"),
  },
  picks: [
    { for: "switching a view between 2 to 6 options", write: "segmented bind=view options=\"Week,Month,Year\"" },
  ],
  example: `state view="Chart"
segmented bind=view options="Chart,Table"
text "Showing the {lower(view)}" tone=muted`,
  check(props) {
    const n = optionsOf(props.options ?? "").length;
    const all = allOptions(props.options ?? "").length;
    if (props.options !== undefined && n < 2) return ["segmented needs at least two options, like options=\"Week,Month\""];
    if (all > MAX_OPTIONS) return [`segmented shows at most ${MAX_OPTIONS} options; use a select for more`];
    return [];
  },
  minWidth(node, ctx) {
    const n = Math.max(1, optionsOf(ctx.props(node).str("options")).length);
    return n * 56 + INSET * 2;
  },
  // Its track, or its label above when that's wider.
  naturalWidth(node, ctx) {
    const font = themeFont(ctx.theme, 600, 13), label = shownLabel(node, ctx);
    const track = optionsOf(ctx.props(node).str("options")).reduce((t, o) => t + ctx.measure.width(o, font) + sizesOf(ctx.theme).segmentedPadX * 2, INSET * 2);
    return Math.ceil(Math.max(track, label ? ctx.measure.width(label, themeFont(ctx.theme, 600, sizesOf(ctx.theme).label)) : 0)) + 1;
  },
  semantics(box, ctx) {
    const p = ctx.props(box.node);
    const options = optionsOf(p.str("options"));
    const bound = p.bound();
    const chosen = chosenOf(options, bound);
    return { role: "radiogroup", name: p.str("label") || ctx.textBefore(), parts: options.map((o) => ({ detail: o, role: "radio" as const, name: o, checked: o === chosen })) };
  },
  layout(box, ctx) {
    const p = ctx.props(box.node);
    const options = optionsOf(p.str("options"));
    const font = themeFont(ctx.theme, 600, 13);
    const natural = options.map((o) => ctx.measure.width(o, font) + sizesOf(ctx.theme).segmentedPadX * 2);
    const total = natural.reduce((a, b) => a + b, 0) + INSET * 2;
    // As wide as its labels need, up to the whole width; squeezed evenly when there's less room.
    const width = Math.min(box.w, Math.max(total, 0));
    const scale = total > box.w ? (box.w - INSET * 2) / (total - INSET * 2) : 1;
    let x = INSET;
    const cells = options.map((o, i) => {
      const w = natural[i]! * scale;
      const cell = { option: o, x, w };
      x += w;
      return cell;
    });
    // Among form fields its label sits above it, set like theirs (fieldBox), and the track is centred in a
    // field's height under it: a row centres its items, so with the same height the labels share a line.
    const label = shownLabel(box.node, ctx);
    const s = sizesOf(ctx.theme);
    const field = label ? Math.max(ctx.theme.control.height, s.segmented) : s.segmented;
    const top = label ? s.label + 4 + s.labelGap + (field - s.segmented) / 2 : 0;
    box.data = { cells, font, width, label, top, blur: hasBackdrop(box.node, ctx) };
    box.h = top + s.segmented + (label ? (field - s.segmented) / 2 : 0);
  },
  paint(box, ctx) {
    const { g, theme } = ctx;
    const c = theme.colors, H = sizesOf(theme).segmented;
    const p = ctx.props(box.node);
    const { cells, font, width, label, top, blur } = box.data as { cells: Array<{ option: string; x: number; w: number }>; font: string; width: number; label: string; top: number; blur: boolean };
    if (label) {
      g.font = ctx.font(600, sizesOf(theme).label);
      g.textAlign = "left";
      g.textBaseline = "top";
      g.fillStyle = c.ink;
      g.fillText(fitText(g, label, box.w), box.x, box.y);
    }
    const y = box.y + top;
    const current = chosenOf(cells.map((cell) => cell.option), p.bound());
    const native = theme.shapes?.controls === "native";
    const tileH = H - INSET * 2, radius = capsuleRadius(theme, tileH);
    paintGlassTrack(ctx, box, { x: box.x, y, w: width, h: H }, blur);
    const chosen = cells.find((cell) => cell.option === current);
    if (chosen) {
      const b = slideBubble(ctx, box.node, "segmented:bubble", chosen.x, chosen.w);
      paintGlassBubble(ctx, { x: box.x + b.x, y: y + INSET, w: b.w, h: tileH }, blur);
    }
    g.font = font;
    g.textAlign = "center";
    g.textBaseline = "middle";
    for (const cell of cells) {
      const on = cell.option === current;
      const part = partBox(box, box.x + cell.x, y + INSET, cell.w, H - INSET * 2);
      if (!on) {
        const hover = ctx.tween(box.node, "segmented:hover:" + cell.option,
          ctx.isHovered(box.node, cell.option) ? 1 : 0, MOTION.hover);
        if (hover > 0) {
          ctx.roundRect(part.x, part.y, part.w, part.h, radius);
          fillTint(g, c.ink, 0.05 * hover);
        }
      }
      // Native style: every label in ink, the chosen one heavier (each is measured at that weight).
      if (native) g.font = on ? font : themeFont(theme, 500, 13);
      g.fillStyle = on || native ? c.ink : quietOnTrack(theme, blur);
      g.fillText(fitText(g, cell.option, Math.max(0, cell.w - 10)), part.x + part.w / 2, part.y + part.h / 2 + 1);
      ctx.addHit(part, { detail: cell.option, reach: ICON_TAP, ringRadius: radius });
    }
  },
  press(ctx) {
    if (typeof ctx.target.detail === "string") choose(ctx, ctx.target.detail);
  },
  key(ctx, k) {
    if (k !== "ArrowLeft" && k !== "ArrowRight") return false;
    const p = ctx.props(ctx.target.node);
    const options = optionsOf(p.str("options"));
    const chosen = chosenOf(options, p.bound());
    // With nothing chosen, either arrow starts from the first option.
    const at = chosen === undefined ? -1 : options.indexOf(chosen);
    const next = at < 0 ? options[0] : options[Math.min(options.length - 1, Math.max(0, at + (k === "ArrowRight" ? 1 : -1)))];
    if (next !== undefined) choose(ctx, next);
    return true;
  },
};
