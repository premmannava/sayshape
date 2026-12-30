/**
 * infographic: one tall picture that explains a topic. The spec gives a title,
 * a picture's name and a few parts (steps, shares, a comparison...); the engine
 * chooses the places, type sizes and colors, as it does for a design. It's laid
 * out at a fixed design width, drawn scaled to its space, and grows as tall as
 * its words. The kinds of part are in parts.ts, the pictures in pictures.ts.
 */
import type { ComponentDef } from "../../component";
import { isDarkTheme, type Theme } from "../../theme";
import { fitTitle } from "../design/fit";
import { MOODS } from "../design/looks";
import { lettersFor } from "../design/letters";
import { paintRuns, type Run } from "../design/runs";
import { FORMAT_NAMES } from "../formats";
import { rowsFrom } from "./data";
import { blockTone, KINDS, layoutPart, listOf, pageOf, popOf, shade, startPage, tintOf, type Paint, type PartWords, wordTone } from "./parts";
import { drawPicture, PICTURE_NAMES, pictureFor } from "./pictures";

/** Below this width it's laid out for a phone: one column, larger words. */
const PHONE = 440;
interface Data { [key: string]: unknown; scale: number; w: number; h: number; marks: ((p: Paint) => void)[]; runs: Run[]; inks: Map<Run, (p: Paint) => string>; said: string }

/** Whole money without its cents, as posters write it: money() gives $3,675.00. */
const whole = (text: string): string => text.replace(/(\d)\.00(?![\d%])/g, "$1");

export const part: ComponentDef = {
  type: "part", category: "layout", optIn: true,
  description: "One part of an infographic: its kind says how its items are drawn.",
  text: { description: "Its heading. For kind=number, what the number counts.", required: true },
  props: {
    kind: { type: "enum", values: KINDS, default: "steps", description: "steps, list (no order), timeline, fill (a picture cut into shares), split (a bar cut into shares), count (3 of 10, or 5 to 1), bars, levels, compare, cycle, figures, map (countries), terms (words and meanings), quiz (questions and answers) or number." },
    items: { type: "string", description: "The part's items, separated by semicolons, each one's fields by |." },
    rows: { type: "expression", description: "In place of items=: a list of records, so figures come from the data, e.g. rows=byMonth." },
    fields: { type: "string", description: "With rows=: its fields in the order the kind takes them, separated by |, e.g. month | amount." },
    format: { type: "enum", values: FORMAT_NAMES, currency: true, default: "text", description: "With rows=: how its numbers read, e.g. money ($1,200) or a currency's code (EUR: €1,200)." },
    value: { type: "string", description: "kind=number: the figure, e.g. 7–9. kind=count: 3 of 10, or 5 to 1." },
    picture: { type: "string", description: "kind=fill, count and cycle: the picture's name; for a count like 5 to 1, two names separated by a semicolon." },
    levels: { type: "string", description: "kind=levels: the levels, top first, separated by semicolons." },
    axis: { type: "string", description: "kind=levels: labels along the bottom, evenly spaced, separated by semicolons." },
    note: { type: "string", description: "A line under the heading." },
  },
  example: `part "Where the money goes" kind=fill picture=house items="Interest | 56% | Paid to the bank; Loan | 44% | What you borrowed"`,
  layout(box) { box.h = 0; },
  // The infographic says its parts' words itself.
  semantics: () => null,
};

export const infographic: ComponentDef = {
  type: "infographic", category: "layout", optIn: true, children: ["part"],
  description: "One tall picture that explains a topic: a title, a picture and two to four parts, each drawn as steps, shares, a comparison, bars or a big number.",
  text: { description: "The title, short.", required: true },
  props: {
    subtitle: { type: "string", description: "One line under the title." },
    picture: { type: "string", description: `The picture beside the title: ${PICTURE_NAMES.join(", ")}, or an icon's name.` },
    mood: { type: "enum", values: MOODS, description: "The lettering: calm (plain), bold (tall and loud), elegant (serif) or playful (rounded)." },
  },
  example: `infographic "From cherry to cup" picture=cup subtitle="Five steps behind your coffee"\n  part "How it's made" kind=steps items="Grow | Trees fruit after 3 to 4 years | plant; Pick | Cherries turn red | basket"`,
  minWidth: () => 260,
  layout(box, ctx) {
    const p = ctx.props(box.node), family = ctx.theme.font.family;
    // In the middle of a wider space.
    const space = box.w;
    box.w = Math.min(space, 640);
    box.x += (space - box.w) / 2;
    const phone = box.w < PHONE, W = phone ? 540 : 900, pad = phone ? 36 : 64;
    const letters = lettersFor(undefined, p.has("mood") ? p.oneOf("mood", MOODS, "calm") : undefined, "modern", family);
    const s = startPage(W, pad, phone, family, letters, ctx.measure);
    const title = whole(p.text().trim()), subtitle = whole(p.str("subtitle").trim()), asked = p.str("picture").trim(), named = pictureFor(asked);
    // A picture the first part fills with shares isn't drawn twice in a row.
    const next = box.node.children[0] && ctx.props(box.node.children[0]), hero = next && typeof named === "string" && next.oneOf("kind", KINDS, "steps") === "fill" && pictureFor(next.str("picture")) === named ? null : named;
    if (asked && !named) ctx.warn?.(`infographic "${title}" on line ${box.node.line} has picture=${asked}, which isn't a picture or an icon, so none is drawn`);

    // The opening: the title large, and the picture beside it (over it on a phone).
    const size = phone ? 150 : 270, beside = hero && !phone ? size + 40 : 0, room = s.wide - beside;
    const t = fitTitle(title, room, s.grown(phone ? [80, 72, 64, 56, 48, 42] : [128, 116, 104, 94, 84, 74, 64, 56]), phone ? 72 : 104, letters.family, ctx.measure, 3, letters.weight);
    const sub = s.words(subtitle, room, phone ? 26 : 32, 3, 500), lead = 1.02 + letters.lead;
    const tall = t.lines.length * Math.round(t.size * lead) + (sub.length ? 16 + sub.length * Math.round((phone ? 26 : 32) * 1.35) : 0);
    s.y = pad;
    if (hero && phone) {
      s.marks.push((q) => drawPicture(q.g, hero, pad, pad, size, q));
      s.y += size + 26;
    } else if (hero) {
      const high = Math.max(tall, size), top = pad + (high - size) / 2;
      s.marks.push((q) => drawPicture(q.g, hero, W - pad - size, top, size, q));
      s.y += (high - tall) / 2;
    }
    const top = s.y;
    s.y += s.put(t.lines, letters.weight, t.size, lead, s.y, pad, { tight: true, track: letters.track, family: letters.family });
    if (sub.length) s.y += 16 + s.put(sub, 500, phone ? 26 : 32, 1.35, s.y + 16, pad, { color: "muted" });
    s.y = Math.max(s.y, hero && !phone ? top - Math.max(0, (size - tall) / 2) + size : 0) + pad * 0.9;

    const said = [subtitle];
    box.node.children.forEach((child, index) => {
      const q = ctx.props(child);
      const kind = q.oneOf("kind", KINDS, "steps"), warn = (why: string) => ctx.warn?.(`part "${q.text().trim()}" on line ${child.line} ${why}`);
      const words: PartWords = {
        kind, heading: whole(q.text().trim()), note: whole(q.str("note").trim()), value: whole(q.str("value").trim()), picture: q.str("picture").trim(),
        levels: listOf(q.str("levels")), axis: listOf(q.str("axis")), rows: rowsFrom(q, kind, warn) ?? listOf(q.str("items")).map((v) => v.split("|").map((c) => c.trim())),
      };
      said.push(...layoutPart(s, words, index === box.node.children.length - 1, warn));
    });
    const H = s.y + (s.open ? pad * 0.35 : 0);
    box.h = H * (box.w / W);
    box.data = { scale: box.w / W, w: W, h: H, marks: s.marks, runs: s.runs, inks: s.inks, said: said.filter(Boolean).join(". ") } satisfies Data;
  },
  semantics(box, ctx) {
    return { role: "group", roleDescription: "infographic", name: ctx.text(box.node), description: (box.data as Data | undefined)?.said ?? "" };
  },
  paint(box, ctx) {
    const d = box.data as Data | undefined;
    if (!d) return;
    const { g } = ctx, theme = pageOf(ctx.theme), c = theme.colors;
    const paint: Paint = { g, tone: (v) => shade(theme, v), word: (v) => wordTone(theme, v), pop: popOf(theme), tint: tintOf(theme), page: c.raised, line: c.line, ink: c.ink, muted: c.muted, dark: isDarkTheme(theme), block: blockTone(theme), round: ctx.roundRect };
    g.save();
    g.translate(box.x, box.y);
    g.scale(d.scale, d.scale);
    // A picture for a file has square corners, as a slide does.
    if (theme.deck?.square) { g.beginPath(); g.rect(0, 0, d.w, d.h); } else ctx.roundRect(0, 0, d.w, d.h, 18);
    g.fillStyle = c.raised;
    g.fill();
    g.clip();
    for (const mark of d.marks) { g.save(); mark(paint); g.restore(); }
    paintRuns(g, 0, 0, d.runs.filter((r) => !d.inks.has(r)), theme, theme);
    for (const [run, ink] of d.inks) {
      const color = ink(paint), own: Theme = { ...theme, colors: { ...c, ink: color } };
      paintRuns(g, 0, 0, [{ ...run, color: "ink" }], own, own);
    }
    g.restore();
  },
};
