/**
 * segmented: a few options side by side in one track, one of them chosen.
 * The everyday way to switch a view (Chart | Table) or a period
 * (Week, Month, Year), lighter than tabs or a select.
 */
import { isDarkTheme, sizesOf } from "../theme";
import { MOTION } from "../design";
import type { ComponentDef, PressContext } from "../component";
import { fitText, ICON_TAP } from "./input";
import { fillTint, onProp, partBox, runOn, themeFont } from "./util";

/** The track's inset around the chosen tile. Its height and each option's padding are the theme's (sizesOf: segmented, segmentedPadX). */
const INSET = 3;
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
    label: { type: "string", description: "What the choice is about, read by screen readers, e.g. label=\"Period\". Default: the text just above it." },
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
    box.data = { cells, font, width };
    box.h = sizesOf(ctx.theme).segmented;
  },
  paint(box, ctx) {
    const { g, theme } = ctx;
    const c = theme.colors, H = sizesOf(theme).segmented;
    const p = ctx.props(box.node);
    const { cells, font, width } = box.data as { cells: Array<{ option: string; x: number; w: number }>; font: string; width: number };
    const current = chosenOf(cells.map((cell) => cell.option), p.bound());
    const native = theme.shapes?.controls === "native";
    const dark = isDarkTheme(theme);
    ctx.roundRect(box.x, box.y, width, H, theme.radius.md);
    // Native style: a grey track, a touch stronger on dark.
    if (native) fillTint(g, c.muted, dark ? 0.24 : 0.12);
    else fillTint(g, c.ink, 0.06);
    g.font = font;
    g.textAlign = "center";
    g.textBaseline = "middle";
    for (const cell of cells) {
      const on = cell.option === current;
      const part = partBox(box, box.x + cell.x, box.y + INSET, cell.w, H - INSET * 2);
      if (on && native) {
        // Native style: a raised thumb, white (on dark a grey lifted toward the ink) with a soft two-layer shadow.
        const tileX = ctx.tween(box.node, "segmented:x", part.x, MOTION.navigation);
        const tileW = ctx.tween(box.node, "segmented:w", part.w, MOTION.navigation);
        for (const [blur, offsetY] of [[8, 3], [1, 1]] as const) {
          ctx.roundRect(tileX, part.y, tileW, part.h, Math.max(2, theme.radius.md - INSET));
          g.save();
          g.shadowColor = c.shadow;
          g.shadowBlur = blur;
          g.shadowOffsetY = offsetY;
          g.fillStyle = c.raised;
          g.fill();
          g.restore();
        }
        if (dark) fillTint(g, c.ink, 0.3);
        else {
          // A hairline edge keeps the white thumb apart from a white card around the track.
          g.save();
          g.globalAlpha *= 0.8;
          g.lineWidth = 1;
          g.strokeStyle = c.line;
          g.stroke();
          g.restore();
        }
      } else if (on) {
        // The chosen option is a small raised tile: lighter than the track in both themes.
        const tileX = ctx.tween(box.node, "segmented:x", part.x, MOTION.navigation);
        const tileW = ctx.tween(box.node, "segmented:w", part.w, MOTION.navigation);
        ctx.roundRect(tileX, part.y, tileW, part.h, Math.max(2, theme.radius.md - INSET));
        g.save();
        g.shadowColor = c.shadow;
        g.shadowBlur = 2;
        g.shadowOffsetY = 1;
        g.fillStyle = c.raised;
        g.fill();
        g.restore();
        // Tiny upper highlight adds material definition to the moving tile.
        if (tileW > 22) {
          g.beginPath();
          g.moveTo(tileX + 10, part.y + 1.5);
          g.lineTo(tileX + tileW - 10, part.y + 1.5);
          g.save();
          g.strokeStyle = c.ink;
          g.lineWidth = 1;
          g.globalAlpha *= 0.075;
          g.stroke();
          g.restore();
        }
        if (isDarkTheme(theme)) fillTint(g, c.ink, 0.1);
        g.save();
        g.globalAlpha *= isDarkTheme(theme) ? 0.5 : 0.8;
        g.lineWidth = 1;
        g.strokeStyle = c.line;
        g.stroke();
        g.restore();
      } else {
        const hover = ctx.tween(box.node, "segmented:hover:" + cell.option,
          ctx.isHovered(box.node, cell.option) ? 1 : 0, MOTION.hover);
        if (hover > 0) {
          ctx.roundRect(part.x, part.y, part.w, part.h, Math.max(2, theme.radius.md - INSET));
          fillTint(g, c.ink, 0.05 * hover);
        }
      }
      // Native style: every label in ink, the chosen one heavier (each is measured at that weight).
      if (native) g.font = on ? font : themeFont(theme, 500, 13);
      g.fillStyle = on || native ? c.ink : c.muted;
      g.fillText(fitText(g, cell.option, Math.max(0, cell.w - 10)), part.x + part.w / 2, part.y + part.h / 2 + 1);
      ctx.addHit(part, { detail: cell.option, reach: ICON_TAP });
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
