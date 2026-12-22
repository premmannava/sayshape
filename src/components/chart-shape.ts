/**
 * Changing a chart's shape by touching it (the engine's changeChartShape
 * option, off by default): a small button at the chart's top right opens a
 * short list of the shapes that suit its data (shapeChoices in chart.ts), the
 * one drawn now marked. Choosing one redraws the same data in that shape,
 * at once, in the engine: no model call and no new spec.
 *
 * The choice is view state (ctx.view(node).shape, an index into KINDS), never
 * app state, and the spec is never edited. chartShape() is the one way the
 * chart reads its shape, in layout, paint, hover and its semantics. The list
 * is the engine's popup layer (ComponentDef.popup), as a menu's is.
 */
import type { ElementView, PaintContext, PopupContext, PopupDef, PressContext, PropReader } from "../component";
import type { PartSemantics, SemanticsContext } from "../a11y/semantics";
import type { PopupState } from "../popup";
import type { Box, SayShapeNode } from "../types";
import { MOTION } from "../design";
import { drawIcon, type IconName } from "../icons";
import { KINDS, type ChartGeometry, type Kind } from "./chart-kit";
import { BLOCKS, blocksChosen, setBlocks } from "./chart-blocks";
import { fitText, ICON_TAP } from "./input";
import { MENU_ROWS } from "./menu";
import { fillTint, partBox, textWidth } from "./util";

/** The kinds a chart can be switched between, in the order the list shows them. */
export const SHAPES = ["bar", "hbar", "line", "area", "stacked", "pie", "donut"] as const satisfies readonly Kind[];
export type Shape = (typeof SHAPES)[number];
export const isShape = (k: Kind | typeof BLOCKS): k is Shape => (SHAPES as readonly string[]).includes(k);

/** What the shape list offers: the shapes, and Blocks (chart-blocks.ts) for bars that total rows. */
export type ShapeChoice = Kind | typeof BLOCKS;

/** A choice's name in the list. */
export const choiceName = (k: ShapeChoice): string => (k === BLOCKS ? "Blocks" : isShape(k) ? SHAPE_NAMES[k] : k);

/** The button's hit region's detail, and its accessible name. */
export const SHAPE_DETAIL = "shape";
export const SHAPE_BUTTON_NAME = "Change chart shape";
const OPTION = "shape:";
const LIST = "shapes";

export const SHAPE_NAMES: Record<Shape, string> = {
  bar: "Bars", hbar: "Bars across", line: "Line", area: "Area", stacked: "Stacked bars", pie: "Pie", donut: "Donut",
};
const SHAPE_ICONS: Record<Shape, IconName> = {
  bar: "bar-chart", hbar: "bar-chart", line: "trend-up", area: "activity", stacked: "bar-chart", pie: "pie-chart", donut: "pie-chart",
};

/**
 * A number standing for the chart's line as written. The engine keeps an
 * element's view state when its own line is edited in place, but a choice
 * holds only for the line it was made on: once the line changes, the new
 * spec wins.
 */
export function lineKey(node: SayShapeNode): number {
  const text = JSON.stringify([node.text ?? null, Object.entries(node.props).sort(([a], [b]) => (a < b ? -1 : 1))]);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/**
 * The shape a chart is drawn in: the one a person chose (its view state), or
 * else its kind= as written. Every place the chart reads its kind uses this.
 */
export function chartShape(node: SayShapeNode, p: PropReader, view: Readonly<ElementView> | undefined): Kind {
  const chosen = view?.shape;
  const k = chosen === undefined || view?.shapeFor !== lineKey(node) ? undefined : KINDS[chosen];
  return k ?? p.oneOf("kind", KINDS, "bar");
}

/** What the list marks as drawn now: Blocks when a person chose them, otherwise the shape. */
export function currentChoice(node: SayShapeNode, p: PropReader, view: Readonly<ElementView> | undefined): ShapeChoice {
  return blocksChosen(view, lineKey(node)) ? BLOCKS : chartShape(node, p, view);
}

/** Forget a chosen shape: the chart goes back to the kind its spec wrote. */
export function clearShape(view: ElementView | undefined): void {
  if (!view) return;
  delete view.shape;
  delete view.shapeFor;
}

/** The button's side: a title line and the gap under it, so beside a title it adds no height. */
export function shapeButtonSize(t: { text: { body: number }; space: { sm: number } }): number {
  return Math.round(t.text.body * 1.4) + t.space.sm;
}

/** The icon for a shape, drawn turned a quarter for bars across (kind=bar too, where it draws across). */
function shapeIcon(ctx: PaintContext, k: ShapeChoice, x: number, y: number, size: number, color: string, barAcross: boolean): void {
  if (k === BLOCKS) { drawIcon(ctx.g, "layout-grid", x, y, size, color); return; }
  const name = isShape(k) ? SHAPE_ICONS[k] : "bar-chart";
  if (k !== "hbar" && !(k === "bar" && barAcross)) { drawIcon(ctx.g, name, x, y, size, color); return; }
  const g = ctx.g;
  g.save();
  g.translate(x + size / 2, y + size / 2);
  g.rotate(Math.PI / 2);
  drawIcon(g, name, -size / 2, -size / 2, size, color);
  g.restore();
}

/** Draw the button, quiet until hovered, focused or open, and register it as its own Tab stop. */
export function paintShapeButton(box: Box, ctx: PaintContext, d: ChartGeometry): void {
  const s = d.shapes;
  if (!s) return;
  const { g, theme } = ctx;
  const c = theme.colors;
  // Carrying the chart's geometry, so pressing it can read the shapes on offer.
  const b: Box = { ...partBox(box, box.x + s.button.x, box.y + s.button.y, s.button.w, s.button.h), data: box.data };
  const open = ctx.isPopupOpen(box.node);
  const hover = ctx.tween(box.node, "shape:hover", open || ctx.isHovered(box.node, SHAPE_DETAIL) ? 1 : 0, MOTION.hover);
  if (hover > 0) {
    ctx.roundRect(b.x, b.y, b.w, b.h, theme.radius.sm);
    fillTint(g, c.ink, 0.07 * hover);
  }
  const icon = Math.round(b.w * 0.6);
  const now = currentChoice(box.node, ctx.props(box.node), ctx.view(box.node));
  const focused = ctx.isFocused(box.node, SHAPE_DETAIL);
  // Full ink while it's in use (hovered, open or focused), quiet otherwise.
  shapeIcon(ctx, now, b.x + (b.w - icon) / 2, b.y + (b.h - icon) / 2, icon, hover > 0.5 || focused ? c.ink : c.muted, s.barAcross);
  if (focused) {
    ctx.roundRect(b.x - 2, b.y - 2, b.w + 4, b.h + 4, theme.radius.sm + 2);
    g.strokeStyle = c.focus;
    g.lineWidth = 2;
    g.stroke();
  }
  // Drawn small, pressed big: on a phone the engine grows the region to a finger's size.
  ctx.addHit(b, { detail: SHAPE_DETAIL, reach: ICON_TAP });
}

const choicesOf = (owner: Box): ShapeChoice[] => (owner.data as ChartGeometry | undefined)?.shapes?.choices ?? [];
const kindOf = (detail: unknown): ShapeChoice | null => {
  if (typeof detail !== "string" || !detail.startsWith(OPTION)) return null;
  const k = detail.slice(OPTION.length);
  return k === BLOCKS || (KINDS as readonly string[]).includes(k) ? (k as ShapeChoice) : null;
};
const highlighted = (choices: ShapeChoice[], state: Readonly<PopupState> | null): number => {
  const k = state?.highlight;
  return typeof k === "string" ? choices.indexOf(k as ShapeChoice) : -1;
};

/** Open the list from the button. From the keyboard the shape drawn now is highlighted (ArrowUp: the last). */
export function openShapes(ctx: PressContext, key?: string): boolean {
  const choices = choicesOf(ctx.target.box);
  if (choices.length < 2 || ctx.popupOpen) return false;
  const now = currentChoice(ctx.target.node, ctx.props(ctx.target.node), ctx.view(ctx.target.node));
  ctx.openPopup({ highlight: key === undefined ? null : key === "ArrowUp" ? choices[choices.length - 1]! : now });
  return true;
}

/** Draw the chosen shape: written down as view state, a fresh draw-in, the screen laid out again. */
function choose(ctx: PopupContext, k: ShapeChoice): void {
  const node = ctx.target.node;
  const view = ctx.view(node);
  const p = ctx.props(node);
  ctx.close(true);
  if (currentChoice(node, p, view) === k) return;
  // Blocks draw the chart's own bars split up; any other choice is a plain chart again.
  setBlocks(view, k === BLOCKS, lineKey(node));
  if (k === BLOCKS) clearShape(view);
  else if (k === p.oneOf("kind", KINDS, "bar")) clearShape(view);
  else {
    view.shape = KINDS.indexOf(k);
    view.shapeFor = lineKey(node);
  }
  view.shapeTurn = (view.shapeTurn ?? 0) + 1;
  ctx.relayout?.();
}

export const shapePopup: PopupDef = {
  measure(owner, ctx) {
    const s = (owner.data as ChartGeometry | undefined)?.shapes;
    if (!s || s.choices.length < 2) return null;
    const { h: rowH, pad, rowPad, icon } = MENU_ROWS;
    const widest = Math.max(...s.choices.map((k) => textWidth(ctx, choiceName(k), 500, 14)));
    const w = Math.min(280, Math.max(180, Math.ceil(widest) + icon * 2 + 20 + 2 * rowPad + 2 * pad));
    const h = s.choices.length * rowH + 2 * pad;
    // Under the button, its right edge lined up with the button's.
    return { w, h, minH: h, ownWidth: true, alignEnd: true, anchor: { x: owner.x + s.button.x, y: owner.y + s.button.y, w: s.button.w, h: s.button.h } };
  },
  paint(owner, area, ctx, state) {
    const choices = choicesOf(owner);
    const { g, theme } = ctx;
    const c = theme.colors;
    const { h: rowH, pad, rowPad, icon } = MENU_ROWS;
    const now = currentChoice(owner.node, ctx.props(owner.node), ctx.view(owner.node));
    const hi = highlighted(choices, state);
    g.textAlign = "left";
    g.textBaseline = "middle";
    choices.forEach((k, i) => {
      const y = area.y + pad + i * rowH;
      if (y + rowH > area.y + area.h) return;
      const row: Box = { ...partBox(owner, area.x + pad, y, area.w - 2 * pad, rowH), data: owner.data };
      const detail = OPTION + k;
      ctx.addHit(row, { detail, focusable: false });
      if (i === hi || ctx.isHovered(owner.node, detail)) {
        ctx.roundRect(row.x, row.y + 1, row.w, row.h - 2, theme.radius.sm);
        fillTint(g, i === hi ? c.accent : c.ink, i === hi ? 0.12 : 0.05);
      }
      let x = row.x + rowPad;
      shapeIcon(ctx, k, x, y + (rowH - icon) / 2, icon, c.muted, (owner.data as ChartGeometry).shapes?.barAcross ?? false);
      x += icon + 10;
      const end = row.x + row.w - rowPad;
      // The shape drawn now carries a check at the end of its row.
      if (k === now) drawIcon(g, "check", end - icon, y + (rowH - icon) / 2, icon, c.accent);
      g.font = ctx.font(k === now ? 600 : 500, 14);
      g.fillStyle = c.ink;
      g.fillText(fitText(g, choiceName(k), end - icon - 8 - x), x, y + rowH / 2 + 1);
    });
  },
  point(ctx, detail) {
    const k = kindOf(detail);
    if (k && choicesOf(ctx.target.box).includes(k)) ctx.popup.highlight = k;
  },
  press(ctx) {
    const k = kindOf(ctx.target.detail);
    if (k && choicesOf(ctx.target.box).includes(k)) choose(ctx, k);
  },
  key(ctx, key) {
    const choices = choicesOf(ctx.target.box);
    const n = choices.length;
    if (!n) return false;
    const hi = highlighted(choices, ctx.popup);
    const go = (i: number) => { ctx.popup.highlight = choices[((i % n) + n) % n]!; return true; };
    switch (key) {
      case "ArrowDown": return go(hi + 1);
      case "ArrowUp": return go(hi < 0 ? n - 1 : hi - 1);
      case "Home": return go(0);
      case "End": return go(n - 1);
      case "Enter":
      case " ":
        if (hi >= 0) choose(ctx, choices[hi]!);
        return true;
      default: return false;
    }
  },
};

/** The button to a screen reader, and while it's open, the list it controls with the shape drawn now checked. */
export function shapeParts(box: Box, ctx: SemanticsContext, now: ShapeChoice): PartSemantics[] {
  const choices = (box.data as ChartGeometry | undefined)?.shapes?.choices;
  if (!choices || choices.length < 2) return [];
  const open = ctx.popupOpen;
  const hi = open ? ctx.popup?.highlight : null;
  const button: PartSemantics = {
    detail: SHAPE_DETAIL, role: "button", name: SHAPE_BUTTON_NAME, description: `Now: ${choiceName(now)}`,
    expanded: open, hasPopup: "menu",
    ...(open ? { controls: LIST, ...(typeof hi === "string" ? { active: OPTION + hi } : {}) } : {}),
  };
  if (!open) return [button];
  return [
    button,
    { detail: LIST, role: "menu", name: "Chart shapes" },
    ...choices.map((k): PartSemantics => ({ detail: OPTION + k, within: LIST, role: "menuitemradio", name: choiceName(k), checked: k === now })),
  ];
}
