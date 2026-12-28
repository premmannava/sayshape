import type { ComponentDef } from "../component";
import { wrapText } from "../text";
import { drawIcon, isIconName } from "../icons";
import { fillTint, iconBefore, iconProblems, onProp, partBox, themeFont } from "./util";
import { fitText, ICON_TAP } from "./input";
import { paintGhost } from "../ghost";
import { sizesOf, type Theme } from "../theme";
import { glow, isSoft, QUIET_FILL } from "./soft";

const SHAPES = ["text", "block", "circle"] as const;
const LINE_H = 12, LINE_GAP = 10;

export const skeleton: ComponentDef = {
  type: "skeleton",
  category: "feedback",
  description: "A grey placeholder shown while content loads: lines of text, a block or a circle.",
  props: {
    shape: { type: "enum", values: SHAPES, default: "text", description: "text (lines), block or circle." },
    lines: { type: "number", default: 3, description: "How many lines, for shape=text (default 3)." },
    height: { type: "number", default: 120, description: "Height of a block, or diameter of a circle (default 120 and 48)." },
  },
  example: `skeleton lines=2
skeleton shape=block height=80`,
  // A placeholder: the interface is busy until the real thing arrives.
  semantics: () => false,
  layout(box, ctx) {
    const p = ctx.props(box.node);
    const shape = p.oneOf("shape", SHAPES, "text");
    if (shape === "text") {
      const n = Math.max(1, Math.min(20, Math.round(p.num("lines", 3))));
      box.h = n * LINE_H + (n - 1) * LINE_GAP;
    } else {
      box.h = Math.max(0, Math.min(shape === "circle" ? box.w : Infinity, p.num("height", shape === "circle" ? 48 : 120)));
    }
  },
  paint(box, ctx) {
    const p = ctx.props(box.node);
    const { theme } = ctx;
    const shape = p.oneOf("shape", SHAPES, "text");
    // A highlight sweeps across while animation is on; a still tint otherwise.
    paintGhost(ctx, box, (s) => {
      if (shape === "circle") s.circle(box.x + box.h / 2, box.y + box.h / 2, box.h / 2);
      else if (shape === "block") s.rect(box.x, box.y, box.w, box.h, theme.radius.md);
      else {
        const n = Math.round((box.h + LINE_GAP) / (LINE_H + LINE_GAP));
        for (let i = 0; i < n; i++) s.pill(box.x, box.y + i * (LINE_H + LINE_GAP), i === n - 1 && n > 1 ? box.w * 0.6 : box.w, LINE_H);
      }
    });
  },
};

/** The tray's size at the default emptyIcon, which its lines are drawn for. */
const TRAY_DRAWN = 40;
/** The soft look's icon is larger, on a circle with a glow round it. */
const emptyIconOf = (theme: Theme): number => Math.round(sizesOf(theme).emptyIcon * (isSoft(theme) ? 1.5 : 1));

export const empty: ComponentDef = {
  type: "empty",
  category: "feedback",
  description: "A friendly message for when there is nothing to show, with an optional button to move on.",
  text: { description: "The message, e.g. No orders yet.", required: true },
  props: {
    detail: { type: "string", description: "A line explaining what to do next." },
    action: { type: "string", description: "Label for a button under the message." },
    on: onProp("when the button is pressed"),
    icon: { ...iconBefore("message"), description: "Icon name instead of the tray." },
  },
  check: (props) => iconProblems(props.icon, "icon"),
  picks: [
    { for: "nothing to show yet, or no results", write: "empty \"No results\"" },
  ],
  example: `empty "No results" detail="Try a wider price range." action="Clear filters" on=emit:clear_filters`,
  semantics(box, ctx) {
    const p = ctx.props(box.node);
    const action = p.str("action");
    return {
      role: "group",
      name: p.text(),
      description: p.str("detail") || undefined,
      parts: action && p.has("on") ? [{ detail: "action", role: "button", name: action }] : undefined,
    };
  },
  layout(box, ctx) {
    const p = ctx.props(box.node);
    const t = ctx.theme;
    const titleFont = themeFont(t, 600, t.text.lead), detailFont = themeFont(t, 400, t.text.body);
    const w = Math.max(40, box.w - 32);
    const title = wrapText(p.text(), w, titleFont, ctx.measure);
    const detail = p.has("detail") ? wrapText(p.str("detail"), w, detailFont, ctx.measure) : [];
    const titleLH = Math.round(t.text.lead * 1.35), detailLH = Math.round(t.text.body * 1.4);
    const hasAction = p.has("action");
    const { emptyButton: BUTTON_H, emptyPad: PAD } = sizesOf(t), ICON = emptyIconOf(t);
    box.data = { title, detail, titleFont, detailFont, titleLH, detailLH };
    box.h = PAD + ICON + 14 + title.length * titleLH + (detail.length ? 4 + detail.length * detailLH : 0) + (hasAction ? 18 + BUTTON_H : 0) + PAD;
  },
  paint(box, ctx) {
    const p = ctx.props(box.node);
    const { g, theme } = ctx;
    const c = theme.colors;
    const d = box.data as { title: string[]; detail: string[]; titleFont: string; detailFont: string; titleLH: number; detailLH: number };
    const cx = box.x + box.w / 2;
    const { emptyButton: BUTTON_H, emptyPad: PAD } = sizesOf(theme), ICON = emptyIconOf(theme);
    const soft = isSoft(theme), mark = soft ? c.accent : c.muted;
    let y = box.y + PAD;
    // An empty tray on a quiet tile: a box with an open top edge, in the muted color.
    if (soft) {
      glow(g, c.accent, cx, y + ICON / 2, ICON / 2 + PAD, 0.22);
      g.beginPath();
      g.arc(cx, y + ICON / 2, ICON / 2, 0, Math.PI * 2);
      fillTint(g, c.accent, 0.13);
    } else {
      ctx.roundRect(cx - ICON / 2 + 0.5, y + 0.5, ICON - 1, ICON - 1, theme.radius.md);
      fillTint(g, c.ink, 0.04);
      g.save();
      g.globalAlpha *= 0.8;
      g.strokeStyle = c.line;
      g.lineWidth = 1;
      g.stroke();
      g.restore();
    }
    const named = p.str("icon");
    if (isIconName(named)) {
      // The spec's own symbol in place of the tray.
      const s = Math.round(ICON * (soft ? 0.46 : 0.55));
      drawIcon(g, named, cx - s / 2, y + (ICON - s) / 2, s, mark);
    } else {
      // The tray's lines are drawn for TRAY_DRAWN; about the tile's middle, so a smaller tile scales them down.
      const k = (soft ? 0.9 : 1) * ICON / TRAY_DRAWN;
      g.save();
      g.translate(cx, y + ICON / 2);
      g.scale(k, k);
      g.translate(-cx, -(y + TRAY_DRAWN / 2));
      g.beginPath();
      g.moveTo(cx - 9, y + 15);
      g.lineTo(cx - 9, y + 25);
      g.lineTo(cx + 9, y + 25);
      g.lineTo(cx + 9, y + 15);
      g.moveTo(cx - 9, y + 20);
      g.lineTo(cx - 4, y + 20);
      g.lineTo(cx - 2, y + 22);
      g.lineTo(cx + 2, y + 22);
      g.lineTo(cx + 4, y + 20);
      g.lineTo(cx + 9, y + 20);
      g.strokeStyle = mark;
      g.lineWidth = 1.6;
      g.lineJoin = "round";
      g.lineCap = "round";
      g.stroke();
      g.restore();
    }
    y += ICON + 14;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = d.titleFont;
    g.fillStyle = c.ink;
    for (const l of d.title) { g.fillText(l, cx, y + d.titleLH / 2); y += d.titleLH; }
    if (d.detail.length) {
      y += 4;
      g.font = d.detailFont;
      g.fillStyle = c.muted;
      for (const l of d.detail) { g.fillText(l, cx, y + d.detailLH / 2); y += d.detailLH; }
    }
    if (!p.has("action")) return;
    y += 18;
    const label = p.str("action");
    g.font = ctx.font(600, 14);
    const w = Math.min(box.w, g.measureText(label).width + 40);
    const btn = partBox(box, cx - w / 2, y, w, BUTTON_H);
    // Drawn like a secondary button, so it's clearly pressable without competing with the message.
    ctx.roundRect(btn.x + 0.5, btn.y + 0.5, btn.w - 1, btn.h - 1, soft ? BUTTON_H / 2 : theme.radius.md);
    if (soft) fillTint(g, c.ink, QUIET_FILL);
    else {
      g.save();
      g.shadowColor = c.shadow;
      g.shadowBlur = 2;
      g.shadowOffsetY = 1;
      g.fillStyle = c.raised;
      g.fill();
      g.restore();
    }
    const hot = ctx.isHovered(box.node, "action");
    if (hot) fillTint(g, c.ink, 0.04);
    if (!soft) {
      g.strokeStyle = c.line;
      g.lineWidth = 1;
      g.stroke();
    }
    if (hot && !soft) { g.save(); g.globalAlpha *= 0.22; g.strokeStyle = c.ink; g.stroke(); g.restore(); }
    g.fillStyle = c.ink;
    g.fillText(fitText(g, label, w - 16), cx, btn.y + BUTTON_H / 2 + 1);
    if (p.has("on")) ctx.addHit(btn, { detail: "action", reach: ICON_TAP });
  },
};
