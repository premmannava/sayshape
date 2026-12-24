import type { ComponentDef } from "../component";
import { qrModules } from "../qr";
import { fitLines } from "../text";
import { fillTint, themeFont } from "./util";

const QR_SIZES = { sm: 92, md: 132, lg: 200 } as const;
const QR_SIZE_NAMES = ["sm", "md", "lg"] as const;
/** Light modules round the code, which scanners need. The standard's 4, less one where the tile's edge is clear too. */
const QUIET = 3;
/** The widest the words under a code get before they wrap. */
const MAX_WORDS = 220;
/** A code is dark on white in every theme: many scanners can't read one the other way round. */
const PAPER = "#FFFFFF", DARK = "#111111";

/** What a person sees an address as: no https:// and no closing slash. */
const shown = (value: string) => value.replace(/^https?:\/\//i, "").replace(/\/$/, "");

/** A QR code. Opt-in: the guide names it only with GuideOptions.design. */
export const qr: ComponentDef = {
  type: "qr",
  category: "content",
  optIn: true,
  description: "A QR code a phone's camera can read, for a menu, a business card, a poster or an invitation. What it holds is written under it.",
  text: { description: "What it holds: a web address, or up to 200 characters.", required: true },
  props: {
    label: { type: "string", description: "A short line under the code, like Scan for our menu." },
    size: { type: "enum", values: QR_SIZE_NAMES, default: "md", description: "sm, md or lg." },
  },
  example: `qr "https://example.com/menu" label="Scan for our menu"`,
  semantics(box, ctx) {
    const p = ctx.props(box.node);
    return { role: "img", name: `QR code: ${p.str("label") ? `${p.str("label")}, ` : ""}${p.text()}` };
  },
  layout(box, ctx) {
    const p = ctx.props(box.node), t = ctx.theme;
    const side = Math.min(box.w, QR_SIZES[p.oneOf("size", QR_SIZE_NAMES, "md")]);
    const modules = qrModules(p.text());
    if (!modules && p.text()) ctx.warn?.("A QR code holds about 200 characters, and this text is longer. Use a shorter address");
    // The address is always shown, so nobody has to scan a code to learn where it goes.
    // Its words may be wider than the code, up to a line's length, so a short address stays on one line.
    const bold = themeFont(t, 600, t.text.caption), plain = themeFont(t, 400, t.text.caption);
    const words = Math.max(ctx.measure.width(p.str("label"), bold), ctx.measure.width(shown(p.text()), plain));
    box.w = Math.min(box.w, Math.max(side, Math.min(Math.ceil(words) + 2, MAX_WORDS)));
    const label = p.str("label") ? fitLines(p.str("label"), box.w, bold, ctx.measure, 2) : [];
    const where = fitLines(shown(p.text()), box.w, plain, ctx.measure, 2);
    const lh = Math.round(t.text.caption * 1.35);
    box.data = { side, label, where, lh };
    box.h = side + t.space.sm + (label.length + where.length) * lh;
  },
  minWidth: () => QR_SIZES.sm,
  paint(box, ctx) {
    const { g, theme } = ctx;
    const d = box.data as { side: number; label: string[]; where: string[]; lh: number };
    const modules = qrModules(ctx.props(box.node).text());
    const left = box.x + (box.w - d.side) / 2;
    ctx.roundRect(left, box.y, d.side, d.side, Math.min(theme.radius.md, 12));
    if (modules) {
      g.fillStyle = PAPER;
      g.fill();
      // Whole pixels, so no hairlines show between modules.
      const cell = d.side / (modules.length + QUIET * 2);
      g.fillStyle = DARK;
      g.beginPath();
      modules.forEach((row, r) => {
        for (let c = 0; c < row.length;) {
          if (!row[c]) { c++; continue; }
          let to = c;
          while (to < row.length && row[to]) to++;
          g.rect(left + (c + QUIET) * cell, box.y + (r + QUIET) * cell, (to - c) * cell, cell + 0.3);
          c = to;
        }
      });
      g.fill();
    } else {
      fillTint(g, theme.colors.line, 0.6);
    }
    g.textAlign = "center";
    g.textBaseline = "middle";
    let y = box.y + d.side + theme.space.sm + d.lh / 2;
    for (const [lines, weight, color] of [[d.label, 600, theme.colors.ink], [d.where, 400, theme.colors.muted]] as const) {
      g.font = ctx.font(weight, theme.text.caption);
      g.fillStyle = color;
      for (const l of lines) { g.fillText(l, box.x + box.w / 2, y + 1); y += d.lh; }
    }
  },
};
