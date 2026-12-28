import { toNumber } from "../data";
import type { ComponentDef, LayoutContext, PaintContext, PropReader } from "../component";
import type { Box, Rect, SayShapeNode } from "../types";
import { colorAt } from "../glass-panel";
import { isForcedColors } from "../scrim";
import { paintGlassBubble } from "./glass-pill";
import { INPUT_KINDS, valueStamp } from "../editor";
import { accentFillOf, isDark, isDarkTheme, mixColors, sizesOf, smallControlOf, type Theme } from "../theme";
import { MOTION } from "../design";
import { detailProp, fillTint, iconBefore, iconProblems, labelLines, onProp, partBox, readsName, runOn, siblingsOf, textWidth, themeFont } from "./util";
import { drawIcon, isIconName, type IconName } from "../icons";
import { buttonTop, isSoft, QUIET_FILL } from "./soft";
import { isOpenableUrl } from "../actions";
import { fitLines, wrapText } from "../text";
import { EMAIL } from "../text-checks";

const VARIANTS = ["primary", "secondary", "danger"] as const;

/** Wider than this, a button takes its label's width instead of all the space it's given. */
/** Screens this wide or narrower are phones, where a button takes the full width of its space. */
export const BUTTON_FULL_UNDER = 480;

const BUTTON_SIZES = ["md", "sm"] as const;
/**
 * A small button's least width and label size, as shares of a regular one's. Its height is
 * the theme's (smallControlOf: control.small, or 0.8 of a control).
 */
const SMALL_HEIGHT = 0.8, SMALL_TEXT = 13 / 14;
const BUTTON_ICON_GAP = 6;

/** A button's height and label size, regular or small. */
function buttonSize(p: PropReader, theme: Theme): { h: number; text: number; icon: number } {
  const small = p.oneOf("size", BUTTON_SIZES, "md") === "sm";
  return { h: small ? smallControlOf(theme) : theme.control.height, text: small ? Math.round(14 * SMALL_TEXT) : 14, icon: small ? 14 : 16 };
}

/** Room an icon takes before a button's label, if it has a real one. */
function buttonIconW(p: PropReader, theme: Theme): number {
  return isIconName(p.str("icon")) ? buttonSize(p, theme).icon + BUTTON_ICON_GAP : 0;
}

/** The least side of an icon-only button on a phone: a comfortable tap target (WCAG 2.5.5, and Apple's and Google's guidance). */
export const ICON_TAP = 44;

/**
 * The corner radius of a button-shaped control h tall: the theme's md, or half
 * its height (a capsule; a circle when square) where the theme's buttons are pills.
 */
export function buttonRadius(theme: Theme, h: number): number {
  return theme.shapes?.buttons === "pill" ? h / 2 : theme.radius.md;
}

/** Room left and right of a button's label: more in a capsule, whose ends curve in. */
const labelPad = (theme: Theme) => (theme.shapes?.buttons === "pill" ? 24 : 16);

/** A button with an icon and no text: a square, named by label=. */
const iconOnly = (p: PropReader) => !p.text() && isIconName(p.str("icon"));

/** An icon-only button's side: its height, and on a phone never less than ICON_TAP. */
function iconSide(p: PropReader, ctx: LayoutContext): number {
  const h = buttonSize(p, ctx.theme).h;
  return ctx.screenWidth() <= BUTTON_FULL_UNDER ? Math.max(h, ICON_TAP) : h;
}

/** A button's own width: its label with room either side. */
function buttonWidth(node: SayShapeNode, ctx: LayoutContext): number {
  const p = ctx.props(node), s = buttonSize(p, ctx.theme);
  const small = p.oneOf("size", BUTTON_SIZES, "md") === "sm";
  return Math.max(small ? Math.round(96 * SMALL_HEIGHT) : 96, Math.ceil(textWidth(ctx, p.text(), 600, s.text) + buttonIconW(p, ctx.theme) + 44));
}

export const button: ComponentDef = {
  type: "button",
  category: "input",
  description: "A pressable button that runs actions. Use emit: to tell the app what the user chose.",
  text: { description: "The button label. Leave it out for an icon-only button, with icon= and label=." },
  props: {
    on: { type: "action", description: "What happens when pressed, e.g. inc:count, set:done:true, emit:book. Separate several with ;" },
    variant: { type: "enum", values: VARIANTS, default: "primary", description: "primary (filled), secondary (quiet) or danger." },
    disabled: { type: "condition", description: "Expression; when true the button is greyed out and can't be pressed." },
    icon: iconBefore("label"),
    size: { type: "enum", values: BUTTON_SIZES, default: "md", description: "md or sm (smaller)." },
    fit: { type: "boolean", default: false, description: "Natural width, even on a phone." },
    validate: { type: "boolean", default: false, description: "First show what's wrong with every field in its card (required=, error=, kind=); on= runs only when nothing is." },
    label: { type: "string", description: "What screen readers say, and an icon-only button's tip, e.g. label=\"Remove {e.name}\"." },
  },
  // A button with nothing to say would be a nameless control to a screen reader: skipped, not drawn.
  unusable(props, text) {
    if (text !== undefined || props.label?.trim()) return undefined;
    return props.icon === undefined
      ? `"button" needs quoted text, like button "Save", or icon= and label= for an icon-only button`
      : `An icon-only button needs label=, which screen readers say and its tip shows, like button icon=${props.icon} label="Remove"`;
  },
  check(props, text) {
    const out = iconProblems(props.icon, "icon");
    // Speech users press a button by saying what it shows (WCAG 2.5.3), so a label= beside text includes the text.
    if (text !== undefined && props.label !== undefined && !/[{]/.test(text + props.label) && !props.label.toLowerCase().includes(text.trim().toLowerCase())) {
      out.push(`label="${props.label}" doesn't include the button's text "${text}", so people who say what they see can't press it. Start it with the text, like label="${text} …"`);
    }
    return out;
  },
  example: `button "Book now" validate=true on=emit:book
button "Back" variant=secondary on=dec:step
button icon=trash label="Remove" variant=secondary on=emit:remove`,
  semantics(box, ctx) {
    const p = ctx.props(box.node);
    return { role: "button", name: p.str("label").trim() || p.text(), disabled: p.cond("disabled") || undefined };
  },
  ownTip: (p) => (iconOnly(p) && !p.cond("disabled") ? p.str("label").trim() : ""),
  layout(box, ctx) {
    const p = ctx.props(box.node);
    if (iconOnly(p)) {
      // Square, at its own size even on a phone (a full-width slab with one icon reads as a bar).
      const side = iconSide(p, ctx);
      box.w = Math.min(box.w, side);
      box.h = side;
      return;
    }
    box.h = buttonSize(p, ctx.theme).h;
    // On a phone a button takes the full width, which is easy to tap. Anywhere wider it takes the
    // width of its label, like buttons in apps and on the web, instead of a long slab. It's the
    // screen that decides, not the button's slot: two buttons in a row inside a card on a laptop
    // each get a narrow slot, and stretching them across it made them look like slabs.
    if (p.bool("fit") || ctx.screenWidth() > BUTTON_FULL_UNDER) box.w = Math.min(box.w, buttonWidth(box.node, ctx));
  },
  minWidth(node, ctx) {
    const p = ctx.props(node);
    if (iconOnly(p)) return iconSide(p, ctx);
    // The label's room in paint, and a little to spare.
    const w = textWidth(ctx, p.text(), 600, buttonSize(p, ctx.theme).text) + buttonIconW(p, ctx.theme) + labelPad(ctx.theme) + 8;
    return Math.max(64, Math.min(160, w));
  },
  paint(box, ctx) {
    const p = ctx.props(box.node);
    const { g, theme } = ctx;
    const c = theme.colors;
    const variant = p.oneOf("variant", VARIANTS, "primary");
    const disabled = p.cond("disabled");
    const hot = !disabled && ctx.isHovered(box.node);
    const down = !disabled && ctx.isPressed(box.node);
    const hoverProgress = ctx.tween(box.node, "button:hover", hot ? 1 : 0, MOTION.hover);
    const pressProgress = ctx.tween(box.node, "button:press", down ? 1 : 0, MOTION.press);
    const color = variant === "danger" ? c.bad : c.accent;
    // A disabled button is drawn flat and neutral, with its label in muted ink: still readable,
    // clearly not ready. (Fading the filled button left a pale label on a pale fill.)
    const secondary = variant === "secondary" || disabled;
    const pill = theme.shapes?.buttons === "pill";
    const soft = isSoft(theme);
    // Micro-scale the painted button only, never its layout or hit region.
    g.save();
    const scale = 1 - pressProgress * 0.018;
    g.translate(box.x + box.w / 2, box.y + box.h / 2);
    g.scale(scale, scale);
    g.translate(-box.x - box.w / 2, -box.y - box.h / 2);
    ctx.roundRect(box.x + 0.5, box.y + 0.5, box.w - 1, box.h - 1, buttonRadius(theme, box.h - 1));
    // A close, crisp shadow lifts the button a hair off the surface; it goes while held down.
    g.save();
    // (Not under a see-through fill, where it would show.)
    if (!disabled && !(soft && secondary)) {
      g.shadowColor = c.shadow;
      g.shadowBlur = (2 + 4 * hoverProgress) * (1 - pressProgress);
      g.shadowOffsetY = (1 + hoverProgress) * (1 - pressProgress);
    }
    if (soft && secondary) {
      // Quiet: a tint of the ink on whatever it sits on, with no outline.
      g.fillStyle = c.ink;
      g.globalAlpha *= disabled ? QUIET_FILL * 0.7 : QUIET_FILL;
    } else if (disabled) {
      g.fillStyle = c.raised;
      g.fill();
      g.fillStyle = c.ink;
      g.globalAlpha *= 0.06;
    } else if (secondary) {
      g.fillStyle = c.raised;
    } else if (variant === "primary" && c.accent2 !== c.accent) {
      // A theme with an accent gradient runs it across its primary buttons.
      const finish = g.createLinearGradient(box.x, 0, box.x + box.w, 0);
      finish.addColorStop(0, c.accent);
      finish.addColorStop(1, c.accent2);
      g.fillStyle = finish;
    } else if (soft) {
      // Lit from above, only as far as the label still reads on.
      const finish = g.createLinearGradient(0, box.y, 0, box.y + box.h);
      finish.addColorStop(0, buttonTop(theme, color, c.onAccent));
      finish.addColorStop(1, color);
      g.fillStyle = finish;
    } else if (pill) {
      // A capsule is flat, so its label keeps all of the color's own contrast.
      g.fillStyle = color;
    } else {
      const finish = g.createLinearGradient(0, box.y, 0, box.y + box.h);
      finish.addColorStop(0, color);
      finish.addColorStop(1, mixColors(color, c.raised, 0.19) ?? color);
      g.fillStyle = finish;
    }
    g.fill();
    g.restore();
    // Only a light label color can be a reflection: on a dark theme's light accent the label is
    // dark, and a dark line across the top read as a seam, not a shine.
    if (!secondary && !pill && box.w > 30 && !isDark(c.onAccent)) {
      // A restrained top-edge reflection, independent from content and hit geometry.
      g.save();
      g.beginPath();
      g.moveTo(box.x + 14, box.y + 2);
      g.lineTo(box.x + box.w - 14, box.y + 2);
      g.strokeStyle = c.onAccent;
      g.lineWidth = 1;
      g.globalAlpha *= 0.17 * (1 - pressProgress);
      g.stroke();
      g.restore();
    }
    // Hover and press move toward the ink: a filled button deepens on a light theme and
    // brightens on a dark one, so it always gains contrast instead of washing out.
    if (secondary) {
      if (hoverProgress || pressProgress) fillTint(g, c.ink, 0.04 * hoverProgress + 0.04 * pressProgress);
      if (!soft) {
        g.strokeStyle = c.line;
        g.lineWidth = 1;
        g.stroke();
      }
      if (hoverProgress && !soft) { g.save(); g.globalAlpha *= 0.22 * hoverProgress; g.strokeStyle = c.ink; g.stroke(); g.restore(); }
    } else if (hoverProgress || pressProgress) fillTint(g, c.ink, 0.12 * hoverProgress + 0.08 * pressProgress);
    const size = buttonSize(p, theme);
    g.font = ctx.font(600, size.text);
    g.textBaseline = "middle";
    g.fillStyle = disabled ? c.muted : secondary ? c.ink : c.onAccent;
    const iconW = buttonIconW(p, theme);
    if (iconOnly(p)) {
      drawIcon(g, p.str("icon") as IconName, box.x + (box.w - size.icon) / 2, box.y + (box.h - size.icon) / 2, size.icon, g.fillStyle as string);
    } else if (iconW) {
      // The icon and the label are centred together.
      const label = fitText(g, p.text(), box.w - labelPad(theme) - iconW);
      const left = box.x + (box.w - (iconW + g.measureText(label).width)) / 2;
      drawIcon(g, p.str("icon") as IconName, left, box.y + (box.h - size.icon) / 2, size.icon, g.fillStyle as string);
      g.textAlign = "left";
      g.fillText(label, left + iconW, box.y + box.h / 2 + 1);
    } else {
      g.textAlign = "center";
      g.fillText(fitText(g, p.text(), box.w - labelPad(theme)), box.x + box.w / 2, box.y + box.h / 2 + 1);
    }
    g.restore();
    // A capsule's focus ring follows the capsule; other buttons keep the engine's usual ring.
    if (!disabled) ctx.addHit(box, { reach: ICON_TAP, ...(theme.shapes?.buttons === "pill" ? { ringRadius: buttonRadius(theme, box.h) } : {}) });
  },
  press(ctx) {
    const node = ctx.target.node;
    if (ctx.props(node).bool("validate") && ctx.validate && !ctx.validate()) return;
    if (node.props.on) ctx.run(node.props.on);
  },
};

const DETAIL_SIZE = 13, DETAIL_LH = 18;

/** A muted line (at most two) under a label: its wrapped lines and the height it adds. */
function detailLines(ctx: LayoutContext, text: string, width: number): { detail: string[]; detailH: number } {
  if (!text) return { detail: [], detailH: 0 };
  const detail = fitLines(text, Math.max(20, width), themeFont(ctx.theme, 400, DETAIL_SIZE), ctx.measure, 2);
  return { detail, detailH: 2 + detail.length * DETAIL_LH };
}

/** Draw a label's detail lines from y (the bottom of the label's last line). */
function paintDetail(ctx: PaintContext, d: { detail: string[] }, x: number, y: number): void {
  if (!d.detail.length) return;
  const g = ctx.g;
  g.font = ctx.font(400, DETAIL_SIZE);
  g.fillStyle = ctx.theme.colors.muted;
  g.textAlign = "left";
  g.textBaseline = "middle";
  d.detail.forEach((line, i) => g.fillText(line, x, y + 2 + DETAIL_LH * i + DETAIL_LH / 2));
}

/** What's wrong with a checkbox: unticked while required=, or its own error=. */
function checkProblem(p: PropReader): string {
  const error = p.str("error", "").trim();
  if (p.has("required") && p.cond("required")) return p.bound() ? "" : error || "Required";
  return error;
}

/** A checkbox's value, as its message stamp reads it: a write from elsewhere hides the message, as in input. */
const checkStamp = (p: PropReader) => valueStamp(p.bound() ? "true" : "false");

/** A checkbox's label, detail and message lines, and the y (from its top) where the message starts. */
interface CheckData { lines: string[]; lh: number; detail: string[]; problem: string; problemLines: string[]; problemY: number }

export const check: ComponentDef = {
  type: "check",
  category: "input",
  description: "A checkbox that toggles a true/false state value.",
  text: { description: "The label next to the box.", required: true },
  props: {
    bind: { type: "state", required: true, description: "The state name this checkbox reads and writes." },
    detail: detailProp("label"),
    required: { type: "condition", description: "When true it must be ticked, or it says error= (default Required) once toggled." },
    error: { type: "string", description: "Its message: for a required box left unticked, else shown while not empty." },
  },
  example: `state agreed=false
check "I agree to the terms" bind=agreed required=true error="Accept the terms to continue"`,
  semantics(box, ctx) {
    const p = ctx.props(box.node);
    const problem = (box.data as unknown as CheckData | undefined)?.problem;
    const detail = p.str("detail") || undefined;
    return {
      role: "checkbox",
      name: p.text(),
      checked: !!p.bound(),
      required: (p.has("required") && p.cond("required")) || undefined,
      description: problem ? (detail ? `${problem}. ${detail}` : problem) : detail,
      ...(problem ? { invalid: true } : {}),
    };
  },
  layout(box, ctx) {
    const p = ctx.props(box.node);
    const l = { ...labelLines(ctx, p.text(), box.w - 30, 3), ...detailLines(ctx, p.str("detail"), box.w - 30) };
    const problemY = Math.max(26, l.lines.length * l.lh + 6 + l.detailH);
    // Its message shows once it's been toggled (or a validate=true button checked it), while its value is still the one it was left with.
    const v = ctx.view?.(box.node);
    const problem = v?.touched && v.stamp === checkStamp(p) ? checkProblem(p) : "";
    const problemLines = problem ? wrapText(problem, Math.max(0, box.w - 30), themeFont(ctx.theme, 500, ctx.theme.text.caption), ctx.measure) : [];
    const data: CheckData = { ...l, problem, problemLines, problemY };
    box.data = data as unknown as Box["data"];
    box.h = problemY + problemLines.length * errorLineHeight(ctx.theme);
    if (problemLines.length) box.band = problemY;
  },
  minWidth: (node, ctx) => 30 + Math.min(100, textWidth(ctx, ctx.props(node).text(), 400, ctx.theme.text.body)),
  paint(box, ctx) {
    const p = ctx.props(box.node);
    const { g, theme } = ctx;
    const c = theme.colors;
    const on = !!p.bound();
    const hot = ctx.isHovered(box.node);
    const l = box.data as unknown as CheckData;
    const selected = ctx.tween(box.node, "check:marked", on ? 1 : 0, MOTION.selection);
    ctx.roundRect(box.x + 0.5, box.y + 4.5, 18, 18, Math.min(5, theme.radius.sm));
    g.fillStyle = c.surface;
    g.fill();
    if (selected > 0) {
      g.save();
      g.globalAlpha *= selected;
      // A fill with no text on it: the theme's brighter fill accent (the tick needs only 3:1 on it).
      g.fillStyle = accentFillOf(theme);
      g.fill();
      g.strokeStyle = c.onAccent;
      g.lineWidth = 2.2;
      g.lineCap = "round";
      g.lineJoin = "round";
      g.beginPath();
      g.moveTo(box.x + 5, box.y + 13.5);
      g.lineTo(box.x + 8.5, box.y + 17);
      g.lineTo(box.x + 14.5, box.y + 10);
      g.stroke();
      g.restore();
    }
    ctx.roundRect(box.x + 0.5, box.y + 4.5, 18, 18, Math.min(5, theme.radius.sm));
    g.save();
    g.globalAlpha *= 1 - selected;
    // A box with a problem is outlined in the bad color, like a field.
    g.strokeStyle = l.problem ? c.bad : hot ? c.accent : c.control;
    g.lineWidth = l.problem ? 1.5 : 1.25;
    g.stroke();
    g.restore();
    g.font = ctx.font(400, theme.text.body);
    g.textAlign = "left";
    g.textBaseline = "middle";
    g.fillStyle = c.ink;
    l.lines.forEach((line, i) => g.fillText(line, box.x + 30, box.y + 14 + i * l.lh));
    paintDetail(ctx, l, box.x + 30, box.y + 14 + (l.lines.length - 1) * l.lh + l.lh / 2);
    if (l.problemLines.length) {
      g.font = ctx.font(500, theme.text.caption);
      g.fillStyle = c.bad;
      g.textBaseline = "top";
      const lh = errorLineHeight(theme);
      l.problemLines.forEach((line, i) => g.fillText(line, box.x + 30, box.y + l.problemY - 2 + i * lh));
    }
    ctx.addHit(box);
  },
  press(ctx) {
    const node = ctx.target.node;
    const p = ctx.props(node);
    const key = p.raw("bind");
    if (!key) return;
    const next = !p.bound();
    ctx.set(key, next);
    // Toggled once, it says what's wrong (a required box left unticked) while that's still its value.
    const v = ctx.view(node);
    v.touched = 1;
    v.stamp = valueStamp(next ? "true" : "false");
  },
  validate(p, v) {
    v.touched = 1;
    v.stamp = checkStamp(p);
    return checkProblem(p);
  },
};

/**
 * A switch's track (tw × th), the room it keeps beside the label, and the height of the
 * line it sits on. Native-style controls: 51 × 31 proportions at the theme's control
 * height (31 in a 44 px control), never under the default's 20 tall.
 */
function switchSize(theme: Theme): { tw: number; th: number; room: number; row: number } {
  if (theme.shapes?.controls !== "native") return { tw: 36, th: 20, room: 52, row: 28 };
  const th = Math.max(20, Math.min(31, Math.round((theme.control.height * 31) / 44)));
  const tw = Math.round((th * 51) / 31);
  // An even row, so the label's lines under it stay on whole pixels.
  return { tw, th, room: tw + 14, row: Math.max(28, 2 * Math.ceil((th + 4) / 2)) };
}

export const switchToggle: ComponentDef = {
  type: "switch",
  category: "input",
  description: "An on/off switch with a label, for settings that take effect right away.",
  text: { description: "The label for the setting.", required: true },
  props: {
    bind: { type: "state", required: true, description: "The true/false state name this switch reads and writes." },
    on: onProp("after it is switched"),
    detail: detailProp("label"),
  },
  example: `state updates=true
switch "Email me order updates" bind=updates`,
  semantics(box, ctx) {
    const p = ctx.props(box.node);
    return { role: "switch", name: p.text(), checked: !!p.bound(), description: p.str("detail") || undefined };
  },
  layout(box, ctx) {
    const p = ctx.props(box.node);
    const { room, row } = switchSize(ctx.theme);
    const l = { ...labelLines(ctx, p.text(), box.w - room, 3), ...detailLines(ctx, p.str("detail"), box.w - room) };
    box.data = l;
    // The first line is centred on the track, so later lines and the detail add from there.
    box.h = Math.max(row, row / 2 - 14 + l.lines.length * l.lh + 8 + l.detailH);
  },
  minWidth: (node, ctx) => switchSize(ctx.theme).room + Math.min(100, textWidth(ctx, ctx.props(node).text(), 400, ctx.theme.text.body)),
  paint(box, ctx) {
    const p = ctx.props(box.node);
    const { g, theme } = ctx;
    const c = theme.colors;
    const on = !!p.bound();
    const position = ctx.tween(box.node, "switch:position", on ? 1 : 0, MOTION.selection);
    // The toggle sits beside the first line of the label, however many lines it wraps to.
    const { tw, th, row } = switchSize(theme);
    const tx = box.x + box.w - tw, ty = box.y + (row - th) / 2, first = box.y + row / 2 + 1;
    g.font = ctx.font(400, theme.text.body);
    g.fillStyle = c.ink;
    g.textAlign = "left";
    g.textBaseline = "middle";
    const l = box.data as { lines: string[]; lh: number; detail: string[] };
    l.lines.forEach((line, i) => g.fillText(line, box.x, first + i * l.lh));
    paintDetail(ctx, l, box.x, first + (l.lines.length - 1) * l.lh + l.lh / 2);
    if (theme.shapes?.controls === "native") {
      paintIosSwitch(ctx, box, { tx, ty, tw, th }, position);
      ctx.addHit(box);
      return;
    }
    ctx.roundRect(tx, ty, tw, th, th / 2);
    // The track transitions with the knob instead of flipping abruptly.
    fillTint(g, c.ink, 0.16);
    if (position < 1) {
      // Off, its outline shows where it is (the tint alone is too faint to see).
      g.save();
      g.globalAlpha *= 1 - position;
      g.strokeStyle = c.control;
      g.lineWidth = 1;
      g.stroke();
      g.restore();
    }
    if (position > 0) {
      g.save();
      g.globalAlpha *= position;
      g.fillStyle = c.accent;
      g.fill();
      g.restore();
    }
    if (ctx.isHovered(box.node)) fillTint(g, c.ink, 0.06);
    // The knob is the lightest color in the theme, with a hairline shadow.
    g.beginPath();
    g.arc(tx + th / 2 + (tw - th) * position, ty + th / 2, th / 2 - 2.5, 0, Math.PI * 2);
    g.save();
    g.shadowColor = c.shadow;
    g.shadowBlur = 2;
    g.shadowOffsetY = 1;
    g.fillStyle = isDarkTheme(theme) ? c.ink : c.surface;
    g.fill();
    g.restore();
    ctx.addHit(box);
  },
  press(ctx) {
    const key = ctx.props(ctx.target.node).raw("bind");
    if (!key) return;
    ctx.set(key, !ctx.props(ctx.target.node).bound());
    runOn(ctx);
  },
};

/** A capsule's path from two half circles: always round, whatever the theme's corners. */
function capsule(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  const r = h / 2;
  g.beginPath();
  g.arc(x + r, y + r, r, Math.PI / 2, (Math.PI * 3) / 2);
  g.arc(x + Math.max(r, w - r), y + r, r, -Math.PI / 2, Math.PI / 2);
  g.closePath();
}

/**
 * The native-style switch: a neutral track that fills with the fill accent as it turns on, and
 * a round knob in the lightest color with a soft two-layer shadow, which stretches
 * while pressed. Off, a control outline keeps the track's edge at 3:1 (WCAG 1.4.11).
 */
function paintIosSwitch(ctx: PaintContext, box: Box, t: { tx: number; ty: number; tw: number; th: number }, position: number): void {
  const { g, theme } = ctx;
  const c = theme.colors;
  const dark = isDarkTheme(theme);
  const { tx, ty, tw, th } = t;
  ctx.roundRect(tx, ty, tw, th, th / 2);
  fillTint(g, c.muted, dark ? 0.32 : 0.16);
  if (position < 1) {
    g.save();
    g.globalAlpha *= 1 - position;
    g.strokeStyle = c.control;
    g.lineWidth = 1;
    g.stroke();
    g.restore();
  }
  if (position > 0) {
    g.save();
    g.globalAlpha *= position;
    g.fillStyle = accentFillOf(theme);
    g.fill();
    g.restore();
  }
  if (ctx.isHovered(box.node)) fillTint(g, c.ink, 0.06);
  const inset = 2;
  const d = th - inset * 2;
  // Held down, the knob widens toward the side it's going to.
  const stretch = ctx.tween(box.node, "switch:press", ctx.isPressed(box.node) ? 1 : 0, MOTION.press) * d * 0.25;
  const kw = d + stretch;
  const kx = tx + inset + (tw - inset * 2 - kw) * position;
  for (const [blur, offsetY] of [[8, 3], [1, 1]] as const) {
    capsule(g, kx, ty + inset, kw, d);
    g.save();
    g.shadowColor = c.shadow;
    g.shadowBlur = blur;
    g.shadowOffsetY = offsetY;
    g.fillStyle = dark ? c.ink : c.raised;
    g.fill();
    g.restore();
  }
}

/** A radio's card: the room at its sides, the mark's radius, and where its label starts. */
const RADIO_PAD = 14, RADIO_R = 10, RADIO_TEXT_X = RADIO_PAD + RADIO_R * 2 + 10;

export const radio: ComponentDef = {
  type: "radio",
  category: "input",
  description: "One choice among several. Give each radio in a group the same bind= and its own value=.",
  text: { description: "The label for this choice.", required: true },
  props: {
    bind: { type: "state", required: true, description: "The state name the group shares; it holds the chosen value." },
    value: { type: "string", required: true, description: "What bind= is set to when this radio is chosen." },
    on: onProp("after it is chosen"),
  },
  example: `state size=m
radio "Small" bind=size value=s
radio "Medium" bind=size value=m
radio "Large" bind=size value=l`,
  semantics(box, ctx) {
    const p = ctx.props(box.node);
    // Radios sharing a bind= are one group, named by the text just above the first.
    return { role: "radio", name: p.text(), checked: p.bound() === (p.value("value") ?? ""), group: { key: `radio:${p.raw("bind") ?? ""}`, role: "radiogroup" } };
  },
  layout(box, ctx) {
    const l = labelLines(ctx, ctx.props(box.node).text(), box.w - RADIO_TEXT_X - RADIO_PAD, 3);
    box.data = l;
    box.h = Math.max(ctx.theme.control.height + 4, l.lines.length * l.lh + 20);
  },
  minWidth: (node, ctx) => RADIO_TEXT_X + RADIO_PAD + Math.min(100, textWidth(ctx, ctx.props(node).text(), 400, ctx.theme.text.body)),
  paint(box, ctx) {
    const p = ctx.props(box.node);
    const { g, theme } = ctx;
    const c = theme.colors;
    const chosen = p.bound() === (p.value("value") ?? "");
    const progress = ctx.tween(box.node, "radio:selected", chosen ? 1 : 0, MOTION.selection);
    const fill = accentFillOf(theme);
    // A card the whole width can press: outlined in the accent, with a tick, when it's chosen.
    const edge = (inset: number) => ctx.roundRect(box.x + inset, box.y + inset, box.w - inset * 2, box.h - inset * 2, Math.max(0, theme.radius.md - inset));
    edge(0.5);
    if (theme.surfaces !== "lines") { g.fillStyle = c.raised; g.fill(); }
    if (progress > 0) fillTint(g, fill, 0.07 * progress);
    if (!chosen && ctx.isHovered(box.node)) fillTint(g, c.ink, 0.035);
    g.strokeStyle = c.line;
    g.lineWidth = 1;
    g.stroke();
    if (progress > 0) {
      g.save();
      g.globalAlpha *= progress;
      edge(1);
      g.strokeStyle = fill;
      g.lineWidth = 2;
      g.stroke();
      g.restore();
    }
    const cx = box.x + RADIO_PAD + RADIO_R, cy = box.y + box.h / 2;
    // Not chosen, its circle is in the control color: that holds 3:1, which the card's hairline doesn't.
    g.beginPath();
    g.arc(cx, cy, RADIO_R - 0.75, 0, Math.PI * 2);
    g.strokeStyle = chosen ? fill : c.control;
    g.lineWidth = 1.5;
    g.stroke();
    if (progress > 0.02) {
      g.beginPath();
      g.arc(cx, cy, RADIO_R * progress, 0, Math.PI * 2);
      g.fillStyle = fill;
      g.fill();
      g.save();
      g.globalAlpha *= progress;
      g.beginPath();
      g.moveTo(cx - 4.2, cy + 0.3);
      g.lineTo(cx - 1.2, cy + 3.3);
      g.lineTo(cx + 4.4, cy - 3.2);
      g.strokeStyle = c.onAccent;
      g.lineWidth = 2;
      g.lineCap = "round";
      g.lineJoin = "round";
      g.stroke();
      g.restore();
    }
    g.font = ctx.font(chosen ? 600 : 400, theme.text.body);
    g.fillStyle = c.ink;
    g.textAlign = "left";
    g.textBaseline = "middle";
    const l = box.data as { lines: string[]; lh: number };
    // Measured at the regular weight, so the chosen one's heavier words are cut to the room rather than run past it.
    const room = box.w - RADIO_TEXT_X - RADIO_PAD;
    l.lines.forEach((line, i) => g.fillText(fitText(g, line, room), box.x + RADIO_TEXT_X, cy + 1 + (i - (l.lines.length - 1) / 2) * l.lh));
    ctx.addHit(box);
  },
  press(ctx) {
    const p = ctx.props(ctx.target.node);
    const key = p.raw("bind");
    if (!key) return;
    ctx.set(key, p.value("value") ?? "");
    runOn(ctx);
  },
};

/** The number between a stepper's buttons: a new one rolls in from below as it goes up, from above as it goes down. */
function paintRolling(box: Box, ctx: PaintContext, value: number, x: number, top: number, h: number): void {
  const { g } = ctx;
  const words = (n: number) => fitText(g, String(Math.round(n * 1000) / 1000), VALUE_W - 6);
  const v = ctx.view(box.node), cx = x + VALUE_W / 2, cy = top + h / 2 + 1;
  if (v.shown === undefined) v.shown = value;
  if (v.shown !== value) { v.was = v.shown; v.shown = value; v.rolls = (v.rolls ?? 0) + 1; }
  const rolls = v.rolls ?? 0;
  const left = rolls - ctx.tween(box.node, "stepper:roll", rolls, MOTION.navigation);
  if (left <= 0.001 || v.was === undefined) { g.fillText(words(value), cx, cy); return; }
  const p = Math.min(1, left), dir = value > v.was ? 1 : -1, dy = h * 0.6;
  g.save();
  g.beginPath();
  g.rect(x, top, VALUE_W, h);
  g.clip();
  const alpha = g.globalAlpha;
  g.globalAlpha = alpha * p;
  g.fillText(words(v.was), cx, cy - dir * dy * (1 - p));
  g.globalAlpha = alpha * (1 - p);
  g.fillText(words(value), cx, cy + dir * dy * p);
  g.restore();
}

const STEP_W = 42, VALUE_W = 52, STEPPER_W = STEP_W * 2 + VALUE_W;

/** A stepper's limits and current value, read the same way when painting and pressing. */
function stepperState(p: PropReader) {
  const min = p.num("min", 0);
  const max = p.has("max") ? p.num("max", Infinity) : Infinity;
  const step = Math.abs(p.num("step", 1)) || 1;
  const raw = toNumber(p.bound());
  const value = Number.isFinite(raw) ? raw : min;
  return { min, max, step, value };
}

/** Whether label text reads the state a control is bound to, as {name} or inside an expression. */
export function labelShows(template: string, bound: string): boolean {
  return [...template.matchAll(/\{([^}]*)\}/g)].some((m) => readsName(m[1]!, bound));
}

/** Fields that draw their label above them (fieldBox). */
const LABELLED_ABOVE: ReadonlySet<string> = new Set(["date-picker", "select", "input"]);

/** Whether a stepper sits in a row beside a field with its label above it, like a date picker, and should line up with it. */
function besideLabelledField(node: SayShapeNode, ctx: LayoutContext): boolean {
  if (ctx.ancestors?.(node)[0]?.type !== "row") return false;
  return siblingsOf(node, ctx).some((s) => s !== node && LABELLED_ABOVE.has(s.type) && !!ctx.props(s).text());
}

export const stepper: ComponentDef = {
  type: "stepper",
  category: "input",
  description: "A number with minus and plus buttons, for small counts like a quantity.",
  text: { description: "An optional label on the left." },
  props: {
    bind: { type: "state", required: true, description: "The number state this stepper reads and writes." },
    min: { type: "number", default: 0, description: "Smallest value (default 0)." },
    max: { type: "number", description: "Largest value (no limit if left out)." },
    step: { type: "number", default: 1, description: "How much each press changes the value (default 1)." },
    on: onProp("after the value changes"),
  },
  example: `state qty=2
stepper "Quantity" bind=qty min=1 max=10`,
  semantics(box, ctx) {
    const p = ctx.props(box.node);
    const { min, max, value } = stepperState(p);
    const label = p.text() || ctx.textBefore() || "Amount";
    return {
      role: "group",
      name: label,
      parts: [
        { detail: "dec", role: "button", name: `Decrease ${label}`, disabled: !(value - 1e-9 > min) || undefined },
        // A status, so the new value is read after each press.
        { detail: "value", role: "status", name: String(Math.round(value * 1000) / 1000) },
        { detail: "inc", role: "button", name: `Increase ${label}`, disabled: !(value + 1e-9 < max) || undefined },
      ],
    };
  },
  layout(box, ctx) {
    const control = ctx.theme.control.height;
    const label = ctx.props(box.node).text();
    // "{guests} guests" beside a stepper bound to guests reads "2 guests [− 2 +]": the number twice.
    const bound = ctx.props(box.node).raw("bind");
    if (bound && labelShows(ctx.props(box.node).template(), bound)) {
      ctx.warn?.(`stepper on line ${box.node.line}: its label shows {${bound}}, which the stepper already shows between its buttons, so the number reads twice. Name what it counts instead, like stepper "Guests" bind=${bound}`);
    }
    if (besideLabelledField(box.node, ctx)) {
      // Beside a date picker in a row: the label above, set like the picker's, and the buttons
      // where its field starts, so both labels and both controls share a line.
      const s = sizesOf(ctx.theme);
      const controlY = s.label + 4 + s.labelGap;
      box.data = { lines: label ? [label] : [], lh: s.label + 4, stacked: true, controlY, field: true };
      box.h = controlY + control;
      return;
    }
    const beside = box.w - STEPPER_W - 12;
    // Too narrow for the label beside the buttons: put it above them instead of squeezing it.
    // A short label that fits on one line beside them (Qty) stays there; half a pixel spare, so
    // one measured a hair over the room a row gave it isn't moved up or cut short.
    const labelW = textWidth(ctx, label, 400, ctx.theme.text.body);
    const fits = labelW <= beside + 0.5;
    const stacked = !!label && beside < 56 && !fits;
    const l = labelLines(ctx, label, stacked ? box.w : fits ? Math.max(beside, labelW) : beside, 2);
    const labelH = l.lines.length * l.lh;
    const controlY = stacked ? labelH + 6 : Math.max(0, (labelH - control) / 2);
    box.data = { ...l, stacked, controlY };
    box.h = stacked ? controlY + control : Math.max(control, labelH);
  },
  minWidth(node, ctx) {
    const label = ctx.props(node).text();
    return STEPPER_W + (label ? 12 + Math.min(90, textWidth(ctx, label, 400, ctx.theme.text.body)) : 0);
  },
  // Its label beside it on one line, with no room to spare between them.
  naturalWidth(node, ctx) {
    const label = ctx.props(node).text();
    return STEPPER_W + (label ? 12 + Math.ceil(textWidth(ctx, label, 400, ctx.theme.text.body)) + 1 : 0);
  },
  paint(box, ctx) {
    const p = ctx.props(box.node);
    const { g, theme } = ctx;
    const c = theme.colors;
    const { min, max, value } = stepperState(p);
    const total = STEPPER_W;
    const d = box.data as { lines: string[]; lh: number; stacked: boolean; controlY: number; field?: boolean };
    const h = theme.control.height;
    const top = box.y + d.controlY;
    const x0 = d.lines.length && !d.stacked ? box.x + Math.max(0, box.w - total) : box.x;
    if (d.field) {
      g.font = ctx.font(600, sizesOf(theme).label);
      g.fillStyle = c.ink;
      g.textAlign = "left";
      g.textBaseline = "top";
      for (const line of d.lines) g.fillText(fitText(g, line, box.w), box.x, box.y);
    } else if (d.lines.length) {
      g.font = ctx.font(400, theme.text.body);
      g.fillStyle = c.ink;
      g.textAlign = "left";
      g.textBaseline = "middle";
      // Beside the buttons the label is centred on them; above them it starts at the top.
      const first = d.stacked ? box.y + d.lh / 2 + 1 : box.y + Math.max(d.lines.length * d.lh, h) / 2 - ((d.lines.length - 1) * d.lh) / 2 + 1;
      d.lines.forEach((line, i) => g.fillText(line, box.x, first + i * d.lh));
    }
    const parts = [
      { name: "dec", x: x0, enabled: value - 1e-9 > min, sign: "−" },
      { name: "inc", x: x0 + STEP_W + VALUE_W, enabled: value + 1e-9 < max, sign: "+" },
    ];
    g.textAlign = "center";
    g.textBaseline = "middle";
    for (const part of parts) {
      const pb = partBox(box, part.x, top, STEP_W, h);
      // A round button, a little smaller while it's held.
      const held = ctx.tween(box.node, `stepper:press:${part.name}`, part.enabled && ctx.isPressed(box.node, part.name) ? 1 : 0, MOTION.press);
      const over = part.enabled && ctx.isHovered(box.node, part.name);
      g.beginPath();
      g.arc(pb.x + STEP_W / 2, top + h / 2, Math.min(h, STEP_W) / 2 - 2 - 1.5 * held, 0, Math.PI * 2);
      fillTint(g, c.ink, part.enabled ? 0.08 + (over ? 0.04 : 0) + 0.05 * held : 0.04);
      g.save();
      if (!part.enabled) g.globalAlpha *= 0.35;
      g.font = ctx.font(400, 18);
      g.fillStyle = c.ink;
      g.fillText(part.sign, pb.x + STEP_W / 2, top + h / 2 + 1);
      g.restore();
      if (part.enabled) ctx.addHit(pb, { detail: part.name, reach: ICON_TAP });
    }
    g.font = ctx.font(600, theme.text.body);
    g.fillStyle = c.ink;
    paintRolling(box, ctx, value, x0 + STEP_W, top, h);
  },
  press(ctx) {
    const p = ctx.props(ctx.target.node);
    const key = p.raw("bind");
    if (!key) return;
    const { min, max, step, value } = stepperState(p);
    const next = ctx.target.detail === "inc" ? value + step : value - step;
    ctx.set(key, Math.round(Math.min(max, Math.max(min, next)) * 1e6) / 1e6);
    runOn(ctx);
  },
};

const STAR = 20, STAR_GAP = 4;

function starPath(g: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
    if (i) g.lineTo(x, y); else g.moveTo(x, y);
  }
  g.closePath();
}

export const rating: ComponentDef = {
  type: "rating",
  category: "data",
  description: "A star rating. Shows value= as stars, or with bind= lets the user pick a rating.",
  props: {
    value: { type: "number", description: "The rating to show, e.g. 4.5. Ignored when bind= is set." },
    max: { type: "number", default: 5, description: "How many stars (default 5)." },
    bind: { type: "state", description: "A number state the user sets by pressing a star." },
    label: { type: "string", description: "What's being rated, read by screen readers, e.g. label=\"Your rating\". Default: the text just above it." },
    on: onProp("after the user picks a rating"),
  },
  example: `state stars=4
rating value=4.5
rating bind=stars`,
  semantics(box, ctx) {
    const p = ctx.props(box.node);
    const max = Math.max(1, Math.min(10, Math.round(p.num("max", 5))));
    const bind = p.raw("bind");
    const value = bind ? toNumber(p.bound()) || 0 : p.num("value", 0);
    const stars = (n: number) => `${n} ${n === 1 ? "star" : "stars"}`;
    const label = p.str("label");
    if (!bind) return { role: "img", name: `${label ? `${label}: ` : ""}${Math.round(value * 10) / 10} out of ${stars(max)}` };
    return {
      role: "radiogroup",
      name: label || ctx.textBefore() || "Rating",
      parts: Array.from({ length: max }, (_, i) => ({ detail: i + 1, role: "radio" as const, name: stars(i + 1), checked: value === i + 1 })),
    };
  },
  layout(box) {
    box.h = STAR + 4;
  },
  naturalWidth(node, ctx) {
    const max = Math.max(1, Math.min(10, Math.round(ctx.props(node).num("max", 5))));
    return max * STAR + (max - 1) * STAR_GAP;
  },
  paint(box, ctx) {
    const p = ctx.props(box.node);
    const { g, theme } = ctx;
    const c = theme.colors;
    const max = Math.max(1, Math.min(10, Math.round(p.num("max", 5))));
    const bind = p.raw("bind");
    let value = bind ? toNumber(p.bound()) || 0 : p.num("value", 0);
    if (bind && ctx.hover && ctx.hover.node.id === box.node.id && typeof ctx.hover.detail === "number") value = ctx.hover.detail;
    for (let i = 0; i < max; i++) {
      const x = box.x + i * (STAR + STAR_GAP);
      const cy = box.y + box.h / 2;
      starPath(g, x + STAR / 2, cy, STAR / 2);
      // Muted rather than the line color, which almost vanishes on dark surfaces.
      fillTint(g, c.muted, 0.35);
      const fill = Math.max(0, Math.min(1, value - i));
      if (fill > 0) {
        g.save();
        g.beginPath();
        g.rect(x, box.y, STAR * fill, box.h);
        g.clip();
        starPath(g, x + STAR / 2, cy, STAR / 2);
        g.fillStyle = c.warnFill;
        g.fill();
        g.restore();
      }
      if (bind) ctx.addHit(partBox(box, x - STAR_GAP / 2, box.y, STAR + STAR_GAP, box.h), { detail: i + 1 });
    }
  },
  press(ctx) {
    const key = ctx.props(ctx.target.node).raw("bind");
    if (!key || typeof ctx.target.detail !== "number") return;
    ctx.set(key, ctx.target.detail);
    runOn(ctx);
  },
};

/** A link's icon is a little larger than its text, and takes room before it. */
const linkIconSize = (theme: Theme) => Math.round(theme.text.body * 1.15);
const linkIconW = (p: PropReader, theme: Theme) => (isIconName(p.str("icon")) ? linkIconSize(theme) + 6 : 0);

export const link: ComponentDef = {
  type: "link",
  category: "input",
  description: "Pressable text for a secondary action, lighter than a button.",
  text: { description: "The link text.", required: true },
  props: {
    on: { type: "action", description: "What happens when pressed, e.g. emit:size_guide. Leave out when the link only opens a page." },
    href: { type: "string", description: "A web address (https) the link opens in a new tab, such as a map or a website. It leaves the chat, so use it for places people go." },
    icon: iconBefore("text"),
  },
  example: `link "Size guide" on=emit:size_guide`,
  check: (props) => [
    ...iconProblems(props.icon, "icon"),
    ...(props.href !== undefined && !props.href.includes("{") && !isOpenableUrl(props.href)
      ? [`The href "${props.href}" isn't an https address. Write the whole address, starting with https:// and a site name`]
      : []),
    ...(props.on === undefined && props.href === undefined ? [`A link needs on= or href=. An href is a whole address starting with https://`] : []),
  ],
  semantics(box, ctx) {
    return { role: "link", name: ctx.props(box.node).text() };
  },
  press(ctx) {
    // href opens the address through the host (open:), then any on= actions run.
    const href = ctx.props(ctx.target.node).raw("href");
    if (href) ctx.run(`open:${href}`);
    runOn(ctx);
  },
  layout(box, ctx) {
    box.h = Math.round(ctx.theme.text.body * 1.35);
  },
  minWidth: (node, ctx) => Math.min(120, textWidth(ctx, ctx.props(node).text(), 600, ctx.theme.text.body) + linkIconW(ctx.props(node), ctx.theme)),
  naturalWidth: (node, ctx) => Math.ceil(textWidth(ctx, ctx.props(node).text(), 600, ctx.theme.text.body) + linkIconW(ctx.props(node), ctx.theme)) + 1,
  paint(box, ctx) {
    const p = ctx.props(box.node);
    const { g, theme } = ctx;
    g.font = ctx.font(600, theme.text.body);
    const lead = linkIconW(p, theme);
    const label = fitText(g, p.text(), Math.max(0, box.w - lead));
    const w = Math.min(box.w, lead + g.measureText(label).width);
    g.fillStyle = theme.colors.accent;
    g.textAlign = "left";
    g.textBaseline = "middle";
    if (lead) {
      const size = linkIconSize(theme);
      drawIcon(g, p.str("icon") as IconName, box.x, box.y + (box.h - size) / 2, size, theme.colors.accent);
    }
    g.fillText(label, box.x + lead, box.y + box.h / 2 + 1);
    if (ctx.isHovered(box.node)) g.fillRect(box.x, box.y + box.h - 3, w, 1.5);
    ctx.addHit(partBox(box, box.x, box.y, w, box.h));
  },
};

/** The handle is a capsule KNOB_W wide; THUMB_R, half of it, keeps it inside the track's ends. */
const KNOB_W = 30, KNOB_H = 22, THUMB_R = KNOB_W / 2, TRACK_H = 8, SLIDER_AREA = 32;

/** A slider's range and current value, read the same way when painting, dragging and on keys. */
function sliderState(p: PropReader) {
  const min = p.num("min", 0);
  const max = Math.max(min, p.num("max", 100));
  const step = Math.abs(p.num("step", 1)) || 1;
  const raw = toNumber(p.bound());
  const value = Number.isFinite(raw) ? Math.min(max, Math.max(min, raw)) : min;
  return { min, max, step, value };
}

/** Snap to the nearest step from min, keep within range, and drop float noise. */
function snap(v: number, min: number, max: number, step: number): number {
  const stepped = min + Math.round((v - min) / step) * step;
  return Math.round(Math.min(max, Math.max(min, stepped)) * 1e6) / 1e6;
}

/** Where the thumb's centre may travel: inset by its radius so it never pokes out. */
function travel(box: Box) {
  return { left: box.x + THUMB_R, width: Math.max(1, box.w - THUMB_R * 2) };
}

export const slider: ComponentDef = {
  type: "slider",
  category: "input",
  description: "Picks a number in a range by dragging a handle, or with the arrow keys. Good for prices, distances and amounts.",
  text: { description: "An optional label above the slider. Show the value with an {expression}." },
  props: {
    bind: { type: "state", required: true, description: "The number state this slider reads and writes." },
    min: { type: "number", default: 0, description: "Smallest value (default 0)." },
    max: { type: "number", default: 100, description: "Largest value (default 100)." },
    step: { type: "number", default: 1, description: "The value moves in steps of this size (default 1)." },
    on: onProp("after the user lets go, or after each arrow key"),
  },
  example: `state maxPrice=120
slider "Up to \${maxPrice}" bind=maxPrice min=20 max=300 step=10`,
  semantics(box, ctx) {
    const p = ctx.props(box.node);
    const { min, max, value } = sliderState(p);
    return { role: "slider", name: p.text() || ctx.textBefore(), value: { now: value, min, max }, detail: "track" };
  },
  layout(box, ctx) {
    const l = labelLines(ctx, ctx.props(box.node).text(), box.w, 2);
    box.data = l;
    box.h = (l.lines.length ? l.lines.length * l.lh + 4 : 0) + SLIDER_AREA;
  },
  minWidth: () => 120,
  paint(box, ctx) {
    const p = ctx.props(box.node);
    const { g, theme } = ctx;
    const c = theme.colors;
    const { min, max, value } = sliderState(p);
    const l = box.data as { lines: string[]; lh: number };
    let y = box.y;
    if (l.lines.length) {
      g.font = ctx.font(400, theme.text.body);
      g.fillStyle = c.ink;
      g.textAlign = "left";
      g.textBaseline = "middle";
      for (const line of l.lines) { g.fillText(line, box.x, y + l.lh / 2 + 1); y += l.lh; }
      y += 4;
    }
    const area = partBox(box, box.x, y, box.w, SLIDER_AREA);
    const { left, width } = travel(area);
    const frac = max > min ? (value - min) / (max - min) : 0;
    const cx = left + frac * width, cy = y + SLIDER_AREA / 2;
    ctx.roundRect(box.x, cy - TRACK_H / 2, box.w, TRACK_H, TRACK_H / 2);
    fillTint(g, c.ink, 0.12);
    ctx.roundRect(box.x, cy - TRACK_H / 2, Math.max(TRACK_H, cx - box.x), TRACK_H, TRACK_H / 2);
    // The track, its halo and the thumb's rim carry no text: the theme's fill accent.
    const fill = accentFillOf(theme);
    g.fillStyle = fill;
    g.fill();
    // The handle is solid at rest. Held, it swells and turns to clear glass, so the track shows through it.
    const held = ctx.tween(box.node, "slider:active", ctx.isPressed(box.node) ? 1 : 0, MOTION.hover);
    const kw = KNOB_W + 6 * held, kh = KNOB_H + 5 * held;
    const knob = { x: Math.min(box.x + box.w - kw + 2, Math.max(box.x - 2, cx - kw / 2)), y: cy - kh / 2, w: kw, h: kh };
    if (held > 0) paintGlassBubble(ctx, knob, false);
    if (held < 1) {
      g.save();
      g.globalAlpha *= 1 - held;
      for (const [blur, offsetY] of [[8, 2], [1, 0.5]] as const) {
        ctx.roundRect(knob.x, knob.y, kw, kh, kh / 2);
        g.save();
        g.shadowColor = c.shadow;
        g.shadowBlur = blur;
        g.shadowOffsetY = offsetY;
        g.fillStyle = isDarkTheme(theme) ? c.ink : c.raised;
        g.fill();
        g.restore();
      }
      // A thin edge in the control color holds 3:1 where the handle sits on a page as light as it is.
      ctx.roundRect(knob.x + 0.5, knob.y + 0.5, kw - 1, kh - 1, kh / 2);
      g.strokeStyle = c.control;
      g.lineWidth = 0.75;
      g.stroke();
      g.restore();
    }
    ctx.addHit(area, { detail: "track" });
  },
  // While it's held, the value shows above the finger, unless the label already says it.
  paintOver(box, ctx) {
    const p = ctx.props(box.node), key = p.raw("bind");
    if (!ctx.isPressed(box.node) || !key || labelShows(p.template(), key)) return;
    const { g, theme } = ctx, c = theme.colors;
    const { min, max, value } = sliderState(p);
    const l = box.data as { lines: string[]; lh: number };
    const y = box.y + (l.lines.length ? l.lines.length * l.lh + 4 : 0);
    const { left, width } = travel(box);
    const cx = left + (max > min ? (value - min) / (max - min) : 0) * width;
    const text = String(Math.round(value * 1000) / 1000);
    g.font = ctx.font(600, 13);
    const w = Math.max(32, g.measureText(text).width + 18), h = 24;
    const x = Math.min(box.x + box.w - w, Math.max(box.x, cx - w / 2)), top = Math.max(0, y - h + 1);
    ctx.roundRect(x, top, w, h, h / 2);
    g.fillStyle = c.ink;
    g.fill();
    g.fillStyle = c.surface;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(text, x + w / 2, top + h / 2 + 1);
  },
  cursor: () => "grab",
  drag(ctx) {
    const p = ctx.props(ctx.target.node);
    const key = p.raw("bind");
    if (!key) return;
    const { min, max, step, value } = sliderState(p);
    const { left, width } = travel(ctx.target.box);
    const frac = Math.min(1, Math.max(0, (ctx.x - left) / width));
    const next = snap(min + frac * (max - min), min, max, step);
    if (next !== value) ctx.set(key, next);
    if (ctx.phase === "end") runOn(ctx);
  },
  key(ctx, k) {
    const p = ctx.props(ctx.target.node);
    const key = p.raw("bind");
    if (!key) return false;
    const { min, max, step, value } = sliderState(p);
    const big = Math.max(step, snap((max - min) / 10, 0, Infinity, step));
    const moves: Record<string, number> = {
      ArrowRight: value + step, ArrowUp: value + step, ArrowLeft: value - step, ArrowDown: value - step,
      PageUp: value + big, PageDown: value - big, Home: min, End: max,
    };
    if (!(k in moves)) return false;
    ctx.set(key, snap(moves[k]!, min, max, step));
    runOn(ctx);
    return true;
  },
};

/**
 * Fill and outline a field whose path is current, so input, select and date-picker look the same.
 * The accent marks where the keyboard is (Tab), never a press: a field pressed to type in or open only
 * firms up, as it does under the pointer (callers pass that as `hot`).
 * A soft fill in place of a box: the outline is faint at the top and sides, and full strength along the
 * bottom edge, which is what holds 3:1 against the page (WCAG 1.4.11). It firms toward ink under the
 * pointer. In keyboard focus it's an accent outline: 2 px on hairline surfaces (lines), elsewhere a
 * thinner one with a soft halo. `r` is the field, for where its bottom edge is.
 */
export function paintField(g: CanvasRenderingContext2D, theme: Theme, r: Rect, active: boolean | number, hot: boolean | number): void {
  const c = theme.colors;
  // Numeric progress lets input, select and date-picker share one soft focus
  // transition, while callers without animation keep boolean compatibility.
  const focus = Math.min(1, Math.max(0, Number(active)));
  const hover = Math.min(1, Math.max(0, Number(hot)));
  const line = hover > 0 ? mixColors(c.control, c.ink, 0.3 * hover) ?? c.control : c.control;
  fillTint(g, c.ink, (isDarkTheme(theme) ? 0.1 : 0.045) + 0.02 * hover);
  g.save();
  g.lineWidth = 1;
  g.strokeStyle = line;
  if (!isForcedColors(theme)) {
    const edge = g.createLinearGradient(r.x, r.y + r.h, r.x, r.y);
    edge.addColorStop(0, line);
    edge.addColorStop(Math.min(1, 1.5 / Math.max(1.5, r.h)), line);
    edge.addColorStop(Math.min(1, 9 / Math.max(9, r.h)), colorAt(line, 0.3 + 0.3 * hover));
    edge.addColorStop(1, colorAt(line, 0.22 + 0.3 * hover));
    g.strokeStyle = edge;
  }
  g.stroke();
  g.restore();
  if (theme.surfaces === "lines") {
    if (focus > 0) {
      g.save();
      g.globalAlpha *= focus;
      g.strokeStyle = c.accent;
      g.lineWidth = 2;
      g.stroke();
      g.restore();
    }
    return;
  }
  if (focus > 0) {
    g.save();
    g.globalAlpha *= 0.18 * focus;
    g.strokeStyle = c.accent;
    g.lineWidth = 6;
    g.stroke();
    g.restore();
    g.save();
    g.globalAlpha *= focus;
    g.strokeStyle = c.accent;
    g.lineWidth = 1.35;
    g.stroke();
    g.restore();
  }
  g.restore();
}

/** The most rows a field of several lines shows. */
export const MAX_INPUT_LINES = 12;
/** Padding above and below the text in a field of several lines, and the gap above an error message. */
const MULTI_PAD = 10;
const ERROR_GAP = 6;
/** A row of a field of several lines: the field text size with room between. */
const multiLineHeight = (t: Theme) => Math.round(sizesOf(t).fieldText * 1.4);
const errorLineHeight = (t: Theme) => Math.round(t.text.caption * 1.4);
/** What a field shows under it once it's been left: its problem (if any), wrapped. */
interface FieldData {
  problem: string;
  lines: string[];
}

/** Rows shown: lines= for a text field; email, number, password and search are always one line (a password must stay hidden). */
function linesOf(p: PropReader): number {
  if (p.oneOf("kind", INPUT_KINDS, "text") !== "text") return 1;
  return Math.max(1, Math.min(MAX_INPUT_LINES, Math.round(p.num("lines", 1)) || 1));
}

/** One line high for a field of one line; several lines and their padding otherwise. */
function fieldHeight(p: PropReader, theme: Theme): number {
  const rows = linesOf(p), controlHeight = theme.control.height;
  return rows > 1 ? Math.max(controlHeight, rows * multiLineHeight(theme) + 2 * MULTI_PAD) : controlHeight;
}

/** What's wrong with a field's value, in plain words, or "": required, an email's or a number's form, then its own error=. */
export function fieldProblem(p: PropReader, unparsed: boolean): string {
  const value = fieldValue(p).trim();
  const kind = p.oneOf("kind", INPUT_KINDS, "text");
  // Text that wasn't a number is never written; say so only while nothing else is shown in its place.
  if (kind === "number" && unparsed && !value) return "Enter a number, like 12, 3.5 or 1,250";
  if (!value) return p.cond("required") ? "Required" : "";
  if (kind === "email" && !EMAIL.test(value)) return "Enter an email like name@example.com";
  return p.str("error", "").trim();
}

/** The narrowest a kind=number field gets in a row: room for about six digits. */
const NUMBER_MIN = 80;
/** An icon at the start of a field: its size, and the room it takes before the text. */
const FIELD_ICON = 18, FIELD_ICON_ROOM = FIELD_ICON + 8;
const fieldLead = (p: PropReader) => (isIconName(p.str("icon")) ? FIELD_ICON_ROOM : 0);

/** The field's box, under its label (the theme's label size, then labelGap) if it has one. */
export function fieldBox(box: Box, p: PropReader, controlHeight: number, theme: Theme): Box {
  const s = sizesOf(theme);
  const top = p.text() ? s.label + 4 + s.labelGap : 0;
  return partBox(box, box.x, box.y + top, box.w, controlHeight);
}

/** The bound value as text for editing: numbers plainly, nothing for null. */
function fieldValue(p: PropReader): string {
  const v = p.bound();
  return v === undefined || v === null ? "" : typeof v === "object" ? "" : String(v);
}

/** Cut text to fit a width, ending with an ellipsis. */
export function fitText(g: CanvasRenderingContext2D, text: string, width: number): string {
  if (g.measureText(text).width <= width) return text;
  let lo = 0, hi = text.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (g.measureText(text.slice(0, mid) + "…").width <= width) lo = mid;
    else hi = mid - 1;
  }
  return text.slice(0, lo) + "…";
}

/**
 * Where a one-line field's text sits, set so the native <input> that opens over it (dom-editor.ts) draws its text
 * on the same baseline: the input centres the font's ascent and descent in the field, whatever the font.
 * Without those metrics (an old browser, a test canvas) the text is centred on its em box, as before.
 */
function fieldBaseline(g: CanvasRenderingContext2D, field: { y: number; h: number }): number {
  // The metrics are measured from the baseline set now, so set it first.
  g.textBaseline = "alphabetic";
  const m = g.measureText("Hg");
  const middle = field.y + field.h / 2;
  if (typeof m.fontBoundingBoxAscent === "number" && typeof m.fontBoundingBoxDescent === "number") {
    return middle + (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2;
  }
  g.textBaseline = "middle";
  return middle + 1;
}

export const input: ComponentDef = {
  type: "input",
  category: "input",
  description: "A text field people type into, such as a name, an email, a search, a new item, or with lines= a note or a message. Each keystroke writes its bind= state, and required= and kind=email or number say what's wrong once it's been left.",
  text: { description: "The label above the field. Leave it out only when the screen makes the purpose obvious, or in a row of fields with placeholder=, its name then." },
  props: {
    bind: { type: "state", required: true, description: "The state name or path it reads and writes, like task or t.title." },
    placeholder: { type: "string", description: "A hint shown while the field is empty, e.g. Sunscreen." },
    kind: { type: "enum", values: INPUT_KINDS, default: "text", description: "text, email, number, password or search. Picks the phone keyboard and autofill; number writes a number, or null while empty. email and number also say when what's typed isn't one." },
    lines: { type: "number", default: 1, description: `Rows of text, 1 to ${MAX_INPUT_LINES}: more than 1 is a box for a note or a message, where Enter starts a new line (on= then runs only from a button).` },
    required: { type: "condition", description: "When true, an empty field says Required once it's been left." },
    error: { type: "string", description: "Your own message, shown under the field once it's been left, while it isn't empty, e.g. error=\"{len(pw) < 8 ? 'At least 8 characters' : ''}\"." },
    on: onProp("when Enter is pressed, after the value is written"),
    disabled: { type: "condition", description: "Expression; when true the field is greyed out and can't be typed in." },
    max: { type: "number", default: 500, description: "Longest value in characters (at most 10000; 2000 when lines= is more than 1)." },
    icon: iconBefore("text, inside the field"),
  },
  picks: [{ for: "a form that says what's missing or wrong", write: "input required=true kind=email" }],
  example: `state task="" todos=[]
input "New item" bind=task placeholder="e.g. Sunscreen" on="add:todos:{task};set:task:''"
text "{plural(len(todos), 'item')}" tone=muted`,
  check(props) {
    const out: string[] = [];
    const many = props.lines !== undefined && Number(props.lines) > 1;
    if (many && props.kind && props.kind !== "text") out.push(`lines= works only on a text field, so this ${props.kind} field stays one line. Remove lines=, or use kind=text`);
    if (many && props.on) out.push(`on= doesn't run from a field of several lines, since Enter starts a new line there. Run it from a button instead`);
    out.push(...iconProblems(props.icon, "icon"));
    return out;
  },
  // A number is short (an amount, a quantity), so a number field gives up room first in a row of fields.
  minWidth: (node, ctx) => (ctx.props(node).oneOf("kind", INPUT_KINDS, "text") === "number" ? NUMBER_MIN : 120),
  semantics(box, ctx) {
    const p = ctx.props(box.node);
    const kind = p.str("kind", "text");
    const placeholder = p.str("placeholder") || undefined;
    const typed = fieldValue(p);
    const problem = (box.data as unknown as FieldData | undefined)?.problem;
    return {
      role: kind === "search" ? "searchbox" : "textbox",
      name: p.text() || ctx.textBefore() || placeholder,
      placeholder,
      // A password's characters are never read out.
      value: kind === "password" || !typed ? undefined : { text: typed },
      disabled: p.cond("disabled") || undefined,
      required: p.cond("required") || undefined,
      ...(problem ? { invalid: true, description: problem } : {}),
    };
  },
  layout(box, ctx) {
    const p = ctx.props(box.node);
    const field = fieldBox(box, p, fieldHeight(p, ctx.theme), ctx.theme);
    // What's wrong shows only once the field has been typed in and left.
    const v = ctx.view?.(box.node);
    const problem = v?.touched && v.stamp === valueStamp(fieldValue(p)) ? fieldProblem(p, !!v.unparsed) : "";
    const lines = problem ? wrapText(problem, Math.max(0, box.w), themeFont(ctx.theme, 500, ctx.theme.text.caption), ctx.measure) : [];
    const data: FieldData = { problem, lines };
    box.data = data as unknown as Box["data"];
    box.h = field.y - box.y + field.h + (lines.length ? ERROR_GAP + lines.length * errorLineHeight(ctx.theme) : 0);
    // In a row, a button beside it stays level with the field when the message shows.
    if (lines.length) box.band = field.y - box.y + field.h;
  },
  paint(box, ctx) {
    const p = ctx.props(box.node);
    const { g, theme } = ctx;
    const c = theme.colors;
    const sizes = sizesOf(theme), pad = sizes.fieldPadX;
    const disabled = p.cond("disabled");
    const field = fieldBox(box, p, fieldHeight(p, theme), theme);
    const editing = ctx.isEditing(box.node);
    const hot = !disabled && ctx.isHovered(box.node);
    const d = box.data as unknown as FieldData | undefined;
    g.save();
    if (disabled) g.globalAlpha *= 0.45;
    const label = p.text();
    if (label) {
      g.font = ctx.font(600, sizes.label);
      g.textAlign = "left";
      g.textBaseline = "top";
      g.fillStyle = c.ink;
      g.fillText(fitText(g, label, box.w), box.x, box.y);
    }
    ctx.roundRect(field.x + 0.5, field.y + 0.5, field.w - 1, field.h - 1, theme.radius.md);
    const focus = ctx.tween(box.node, "field:focus", !disabled && ctx.isFocused(box.node) ? 1 : 0, MOTION.selection);
    const hover = ctx.tween(box.node, "field:hover", hot || editing ? 1 : 0, MOTION.hover);
    paintField(g, theme, field, focus, hover);
    if (d?.problem) {
      // A field with a problem is outlined in the bad color, with the message under it.
      ctx.roundRect(field.x + 0.5, field.y + 0.5, field.w - 1, field.h - 1, theme.radius.md);
      g.strokeStyle = c.bad;
      g.lineWidth = 1.5;
      g.stroke();
      g.font = ctx.font(500, theme.text.caption);
      g.fillStyle = c.bad;
      g.textAlign = "left";
      g.textBaseline = "top";
      const lh = errorLineHeight(theme);
      d.lines.forEach((l, i) => g.fillText(l, box.x, field.y + field.h + ERROR_GAP + i * lh));
    }
    // An icon at the start of the field, level with the first line of text.
    const lead = fieldLead(p);
    if (lead) {
      const cy = linesOf(p) > 1 ? field.y + MULTI_PAD + multiLineHeight(theme) / 2 : field.y + field.h / 2;
      drawIcon(g, p.str("icon") as IconName, field.x + pad, cy - FIELD_ICON / 2, FIELD_ICON, c.muted);
    }
    if (!editing) {
      const value = fieldValue(p);
      const kind = p.oneOf("kind", INPUT_KINDS, "text");
      const shown = value ? (kind === "password" ? "•".repeat(value.length) : value) : p.str("placeholder");
      g.font = ctx.font(400, sizes.fieldText);
      g.fillStyle = value ? c.ink : c.muted;
      const rows = linesOf(p);
      if (rows > 1) {
        // Several lines: the text wrapped from the top, as many rows as fit, the last cut with an ellipsis.
        g.textBaseline = "middle";
        const lh = multiLineHeight(theme);
        const measure = { width: (t: string) => g.measureText(t).width };
        const wrapped = shown.split("\n").flatMap((para) => (para ? wrapText(para, field.w - pad * 2 - lead, g.font, measure) : [""]));
        const shownRows = wrapped.slice(0, rows);
        if (wrapped.length > rows) shownRows[rows - 1] = fitText(g, shownRows[rows - 1]! + " …", field.w - pad * 2 - lead);
        shownRows.forEach((l, i) => g.fillText(l, field.x + pad + lead, field.y + MULTI_PAD + i * lh + lh / 2));
      } else {
        g.fillText(fitText(g, shown, field.w - pad * 2 - lead), field.x + pad + lead, fieldBaseline(g, field));
      }
    }
    g.restore();
    if (!disabled) ctx.addHit(field, { reach: ICON_TAP });
  },
  editor(box, p, theme) {
    const rows = linesOf(p);
    const lead = fieldLead(p), pad = sizesOf(theme).fieldPadX;
    const field = fieldBox(box, p, fieldHeight(p, theme), theme);
    const max = Math.min(10_000, Math.max(1, Math.round(p.num("max", rows > 1 ? 2000 : 500))));
    const rect = rows > 1
      ? { x: field.x + pad + lead, y: field.y + MULTI_PAD, w: Math.max(0, field.w - pad * 2 - lead), h: field.h - 2 * MULTI_PAD }
      : { x: field.x + pad + lead, y: field.y + 1, w: Math.max(0, field.w - pad * 2 - lead), h: field.h - 2 };
    return {
      rect,
      font: themeFont(theme, 400, sizesOf(theme).fieldText),
      color: theme.colors.ink,
      accent: theme.colors.accent,
      muted: theme.colors.muted,
      kind: p.oneOf("kind", INPUT_KINDS, "text"),
      value: fieldValue(p).slice(0, max),
      placeholder: p.str("placeholder"),
      label: p.text() || p.str("placeholder"),
      max,
      ...(rows > 1 ? { lines: rows, lineHeight: multiLineHeight(theme) } : {}),
      ...(p.cond("required") ? { required: true } : {}),
      ...((box.data as unknown as FieldData | undefined)?.problem ? { problem: (box.data as unknown as FieldData).problem } : {}),
    };
  },
  cursor: () => "text",
  validate(p, v) {
    if (p.cond("disabled")) return "";
    v.touched = 1;
    v.stamp = valueStamp(fieldValue(p));
    return fieldProblem(p, !!v.unparsed);
  },
};
