/**
 * The line at the top of the screen while rows are left out for a "what if"
 * (a chart block's Take out, Store.leaveOut): "Without Cabinets · Put back",
 * or "Without Cabinets and 2 more · Put all back". The engine puts it first on
 * the screen and registers it apart from the components (Registry.internal),
 * so no spec can write it and no guide lists it. A saved picture keeps the
 * words and drops the button; screen readers and copied text read it too.
 */
import type { ComponentDef } from "../component";
import type { LeftOut } from "../state";
import type { SayShapeNode } from "../types";
import { fitText, ICON_TAP } from "./input";
import { fillTint, partBox, themeFont } from "./util";

export const WHAT_IF = "#what-if";
/** The Put back button's part. */
export const PUT_BACK = "whatif:back";

interface Said { text: string; action: string }
const said = new WeakMap<SayShapeNode, Said>();

/** What the line says about the rows left out. */
export function whatIfText(out: readonly LeftOut[]): string {
  const more = out.length - 1;
  return `Without ${out[0]?.name ?? ""}${more > 0 ? ` and ${more} more` : ""}`;
}

/** The line's node, made by the engine (never parsed), first among the screen's children. */
export function whatIfNode(out: readonly LeftOut[]): SayShapeNode {
  const node: SayShapeNode = { id: WHAT_IF, type: WHAT_IF, props: {}, children: [], line: 0, indent: 0 };
  said.set(node, { text: whatIfText(out), action: out.length > 1 ? "Put all back" : "Put back" });
  return node;
}

type Laid = Said & { pad: number; actionW: number; picture: boolean };

export const whatIfLine: ComponentDef = {
  type: WHAT_IF,
  category: "feedback",
  description: "The engine's line saying which rows are left out of the screen, with Put back.",
  props: {},
  layout(box, ctx) {
    const t = ctx.theme;
    const s = said.get(box.node) ?? { text: "", action: "" };
    const actionW = ctx.picture ? 0 : Math.ceil(ctx.measure.width(s.action, themeFont(t, 600, t.text.caption))) + t.space.md * 2;
    box.data = { ...s, pad: t.space.md, actionW, picture: !!ctx.picture } satisfies Laid;
    box.h = Math.max(Math.round(t.text.body * 1.4) + t.space.sm * 2, t.control.height - 8);
  },
  paint(box, ctx) {
    const { g, theme } = ctx;
    const c = theme.colors;
    const d = box.data as unknown as Laid;
    ctx.roundRect(box.x, box.y, box.w, box.h, theme.radius.md);
    fillTint(g, c.ink, 0.06);
    const room = box.w - d.pad * 2 - (d.actionW ? d.actionW + theme.space.sm : 0);
    g.font = themeFont(theme, 500, theme.text.body);
    g.textAlign = "left";
    g.textBaseline = "middle";
    g.fillStyle = c.ink;
    g.fillText(fitText(g, d.text, Math.max(0, room)), box.x + d.pad, box.y + box.h / 2);
    if (!d.actionW) return;
    const inset = 4;
    const r = { x: box.x + box.w - d.actionW - inset, y: box.y + inset, w: d.actionW, h: box.h - inset * 2 };
    ctx.roundRect(r.x, r.y, r.w, r.h, Math.max(2, theme.radius.md - inset));
    g.fillStyle = c.raised;
    g.fill();
    if (ctx.isHovered(box.node, PUT_BACK)) fillTint(g, c.ink, 0.06);
    g.font = themeFont(theme, 600, theme.text.caption);
    g.textAlign = "center";
    g.fillStyle = c.ink;
    g.fillText(d.action, r.x + r.w / 2, r.y + r.h / 2 + 1);
    if (ctx.isFocused(box.node, PUT_BACK)) {
      ctx.roundRect(r.x - 2, r.y - 2, r.w + 4, r.h + 4, Math.max(2, theme.radius.md - inset) + 2);
      g.strokeStyle = c.focus;
      g.lineWidth = 2;
      g.stroke();
    }
    ctx.addHit(partBox(box, r.x, r.y, r.w, r.h), { detail: PUT_BACK, reach: ICON_TAP });
  },
  press(ctx) {
    if (ctx.target.detail === PUT_BACK) ctx.putBack?.();
  },
  semantics(box) {
    const d = box.data as unknown as Laid | undefined;
    if (!d) return null;
    return {
      role: "status",
      name: d.text,
      ...(d.actionW ? { parts: [{ detail: PUT_BACK, role: "button" as const, name: d.action }] } : {}),
    };
  },
};
