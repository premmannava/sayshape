/**
 * select: one choice from a list, shown as a field that opens a list of
 * options in a popup (src/popup.ts).
 *
 *   state departments=[{id: "eng", name: "Engineering"}, {id: "sales", name: "Sales"}] department=""
 *   select "Department" items=departments value=id label=name bind=department placeholder="Choose a department"
 *
 * Options come from items=, a list of records (value= and label= name their
 * fields) or of plain text and numbers (each is its own value and label).
 *
 * Rules (also in the docs, docs/components.md):
 * - A value is text or a finite number, 0 included. Items without one, or
 *   repeating an earlier option's value, aren't offered (with a warning).
 * - unavailable= names a field that, when true, shows an option greyed out;
 *   it can't be chosen by pointer or keyboard.
 * - bind= holds the chosen value. A value no option has shows the
 *   placeholder (with a warning, unless it's "" or null); state is left as is.
 * - At most MAX_SELECT_OPTIONS options; more, none, or items that aren't a
 *   list show a message in the field, which then doesn't open.
 * - Which option is highlighted and how far the list is scrolled are the
 *   popup's own, kept by the engine, never in state. Choosing writes bind=,
 *   closes the list (focus back on the field), then runs on=.
 * - multiple=true picks several: bind= holds a list of the chosen values, in
 *   the options' order. Choosing one adds or removes it and runs on=; the
 *   list stays open until Escape, Tab or a press outside. The field shows
 *   the chosen labels, or the first and how many more when they don't fit.
 *   filter(rows, 'field', chosen) keeps the items whose field is any of them.
 * - A list of SEARCH_FROM options or more has a search line at its top:
 *   typing narrows it to the options whose label holds what's typed (any
 *   case), highlighting the first; Backspace takes a letter off. The query
 *   is the popup's own (PopupState.query), gone when the list closes.
 * - required= and error= say what's wrong under the field once the list
 *   has been opened and closed, or a validate=true button checked it, as
 *   input and check do (the same view state: touched, stamp).
 */
import { MOTION } from "../design";
import type { ComponentDef, LayoutContext, PaintContext, PopupContext, PressContext, PropReader } from "../component";
import { fieldOf, isList, isRecord, makeList } from "../data";
import type { PopupState } from "../popup";
import type { PartSemantics } from "../a11y/semantics";
import type { Box, Rect, Value } from "../types";
import { fieldBox, fitText, ICON_TAP, paintField, paintProblem, problemHeight, problemLines } from "./input";
import { valueStamp } from "../editor";
import { drawIcon } from "../icons";
import { sizesOf } from "../theme";
import { chevron, fillTint, onProp, partBox, runOn } from "./util";

/** The most options one select offers. Narrow longer lists with filter() or search(). */
export const MAX_SELECT_OPTIONS = 200;
/** Option rows shown at once before the list scrolls. */
export const VISIBLE_OPTIONS = 8;
const ROW_H = 40;
const PANEL_PAD = 4;
/** The strips at the top and bottom of a long list that scroll it. */
const MORE_H = 24;
/** Lists this long or longer can be searched by typing, with a line at the top showing what's typed. */
export const SEARCH_FROM = 8;
const QUERY_H = 36;
const MAX_QUERY = 60;
const LOCALE = "en-US";

export interface SelectOption {
  value: string | number;
  label: string;
  available: boolean;
  /** The value as a hit-region detail key: "n:0" or "s:eng". */
  key: string;
}

export interface SelectOptions {
  options: SelectOption[];
  /** Why there's nothing to choose from, when that's so. */
  problem?: "not-list" | "empty" | "too-many";
  /** Items left out: no usable value, or a value an earlier option has. */
  missing: number;
  duplicates: number;
}

export const optionKey = (v: string | number) => `${typeof v === "number" ? "n" : "s"}:${v}`;
const asText = (v: Value | undefined): string | null =>
  typeof v === "string" ? v : typeof v === "number" && isFinite(v) ? new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 2 }).format(v) : null;

/** The options a select offers, from its props, in list order. Never changes the data. */
export function selectOptions(items: Value | undefined, valueField: string, labelField: string, unavailableField: string): SelectOptions {
  if (!isList(items)) return { options: [], problem: "not-list", missing: 0, duplicates: 0 };
  if (!items.length) return { options: [], problem: "empty", missing: 0, duplicates: 0 };
  if (items.length > MAX_SELECT_OPTIONS) return { options: [], problem: "too-many", missing: 0, duplicates: 0 };
  const seen = new Set<string>();
  const options: SelectOption[] = [];
  let missing = 0, duplicates = 0;
  for (const item of items) {
    const record = isRecord(item);
    const raw = record ? (valueField ? fieldOf(item, valueField) : undefined) : item;
    const value = typeof raw === "string" || (typeof raw === "number" && isFinite(raw)) ? raw : null;
    if (value === null) { missing++; continue; }
    const key = optionKey(value);
    if (seen.has(key)) { duplicates++; continue; }
    seen.add(key);
    const label = (record && labelField ? asText(fieldOf(item, labelField)) : null) ?? asText(value) ?? String(value);
    const available = !(record && unavailableField && fieldOf(item, unavailableField) === true);
    options.push({ value, label, available, key });
  }
  return { options, missing, duplicates, problem: options.length ? undefined : "empty" };
}

function readOptions(p: PropReader): SelectOptions {
  return selectOptions(p.expr("items"), p.str("value"), p.str("label"), p.str("unavailable"));
}

/** The chosen values: bind='s one value, or with multiple=true the values in its list. */
export function chosenValues(p: PropReader): Value[] {
  const bound = p.bound();
  if (!p.bool("multiple")) return bound === undefined ? [] : [bound];
  return isList(bound) ? [...bound] : [];
}

const isChosen = (chosen: readonly Value[], option: SelectOption) => chosen.some((v) => v === option.value);

/** What the field shows: the chosen options' labels, the placeholder, or why it can't open. */
function fieldText(p: PropReader, o: SelectOptions): { text: string; labels: string[]; muted: boolean; openable: boolean } {
  if (o.problem === "too-many") return { text: "Too many options", labels: [], muted: true, openable: false };
  if (o.problem) return { text: "No options", labels: [], muted: true, openable: false };
  const chosen = chosenValues(p);
  const labels = o.options.filter((x) => isChosen(chosen, x)).map((x) => x.label);
  if (labels.length) return { text: labels.join(", "), labels, muted: false, openable: true };
  return { text: p.str("placeholder", "Choose…"), labels, muted: true, openable: true };
}

/** Several chosen labels in a width: all of them, or the first and how many more ("West +2"). */
export function chosenText(labels: readonly string[], fits: (text: string) => boolean): string {
  const all = labels.join(", ");
  if (labels.length < 2 || fits(all)) return all;
  for (let k = labels.length - 1; k >= 1; k--) {
    const text = `${labels.slice(0, k).join(", ")} +${labels.length - k}`;
    if (fits(text)) return text;
  }
  return `${labels[0]} +${labels.length - 1}`;
}

/** What's wrong with the choice, as check says it: nothing chosen while required= (error=, or Required), else its own error=. */
function selectProblem(p: PropReader): string {
  const error = p.str("error", "").trim();
  if (p.has("required") && p.cond("required")) return chosenValues(p).some((v) => v !== "" && v !== null) ? "" : error || "Required";
  return error;
}

/** The choice as its message stamp reads it: a write from elsewhere hides the message, as in input. */
const selectStamp = (p: PropReader) => valueStamp(JSON.stringify(chosenValues(p)));

interface SelectData { problem: string; lines: string[] }

// ---------------------------------------------------------------- the list

const queryOf = (state: PopupState | null) => (state && typeof state.query === "string" ? state.query : "");

/** The options whose label holds the query, in any case; all of them for an empty one. */
export function matchingOptions(o: SelectOptions, query: string): SelectOptions {
  const q = query.trim().toLowerCase();
  return q ? { ...o, options: o.options.filter((x) => x.label.toLowerCase().includes(q)) } : o;
}

/** The options the open list shows (narrowed by what's typed), and whether it has a search line. */
function listOf(p: PropReader, state: PopupState | null): { o: SelectOptions; search: boolean } {
  const all = readOptions(p);
  const search = all.options.length >= SEARCH_FROM;
  return { o: search ? matchingOptions(all, queryOf(state)) : all, search };
}

/** Where the option rows go: below the search line, when there is one. */
const rowsArea = (area: Rect, search: boolean): Rect => (search ? { ...area, y: area.y + QUERY_H, h: Math.max(0, area.h - QUERY_H) } : area);

/** How an option list fits a popup area: rows shown at once, and room for the scroll strips. */
export function listLayout(area: Rect, count: number): { visible: number; moreH: number; top: number } {
  const inner = area.h - 2 * PANEL_PAD;
  const fitsAll = count * ROW_H <= inner + 0.5;
  const moreH = fitsAll ? 0 : MORE_H;
  const visible = fitsAll ? count : Math.max(1, Math.floor((inner - 2 * moreH) / ROW_H));
  return { visible, moreH, top: area.y + PANEL_PAD + moreH };
}

const indexOf = (o: SelectOptions, key: Value | undefined) => o.options.findIndex((x) => x.key === key);

/** The first row shown: as scrolled, or (before any scrolling) with the highlight in view. Never past the ends. */
export function scrollOf(state: PopupState, o: SelectOptions, visible: number): number {
  const max = Math.max(0, o.options.length - visible);
  const hi = indexOf(o, state.highlight);
  const s = typeof state.scroll === "number" ? state.scroll : hi < 0 ? 0 : hi - Math.floor((visible - 1) / 2);
  return Math.max(0, Math.min(max, s));
}

/** The highlighted option's index: as kept, or the first available one when that's gone. */
function highlightOf(state: PopupState, o: SelectOptions): number {
  const i = indexOf(o, state.highlight);
  return i >= 0 && o.options[i]!.available ? i : o.options.findIndex((x) => x.available);
}

/** The next available option from i in a direction, or i when there's none. */
function step(o: SelectOptions, i: number, dir: 1 | -1, by = 1): number {
  let found = i, moved = 0;
  for (let j = i + dir; j >= 0 && j < o.options.length; j += dir) {
    if (!o.options[j]!.available) continue;
    found = j;
    if (++moved >= by) break;
  }
  return found;
}

/** Highlight an option and scroll just enough to show it. */
function highlight(state: PopupState, o: SelectOptions, i: number, visible: number): void {
  if (i < 0) return;
  const s = scrollOf(state, o, visible);
  state.highlight = o.options[i]!.key;
  state.scroll = i < s ? i : i >= s + visible ? i - visible + 1 : s;
}

function choose(ctx: PopupContext, option: SelectOption): void {
  const p = ctx.props(ctx.target.node);
  const bind = p.raw("bind");
  if (!bind || !option.available) return;
  if (p.bool("multiple")) {
    // Add or remove this one, keeping the options' order; the list stays open for more.
    const o = readOptions(p);
    const chosen = chosenValues(p);
    const now = !isChosen(chosen, option);
    ctx.set(bind, makeList(o.options.filter((x) => (x.key === option.key ? now : isChosen(chosen, x))).map((x) => x.value)));
    ctx.popup.highlight = option.key;
    runOn(ctx);
    return;
  }
  ctx.set(bind, option.value);
  ctx.close(true);
  runOn(ctx);
}

/** Open the list with the chosen option (or the first available one) highlighted. */
function open(ctx: PressContext): void {
  const p = ctx.props(ctx.target.node);
  if (p.cond("disabled")) return;
  const o = readOptions(p);
  if (!fieldText(p, o).openable) return;
  const values = chosenValues(p);
  const chosen = o.options.find((x) => isChosen(values, x) && x.available);
  ctx.openPopup({ highlight: (chosen ?? o.options.find((x) => x.available))?.key ?? null, scroll: null });
}

function paintList(owner: Box, full: Rect, ctx: PaintContext, state: PopupState): void {
  const p = ctx.props(owner.node);
  const { o, search } = listOf(p, state);
  const { g, theme } = ctx;
  const c = theme.colors;
  const sizes = sizesOf(theme), pad = sizes.fieldPadX;
  const area = rowsArea(full, search);
  if (search) {
    // What's typed so far, or a hint that typing narrows the list, over a hairline.
    const query = queryOf(state);
    const y = full.y + PANEL_PAD + (QUERY_H - PANEL_PAD) / 2;
    drawIcon(g, "search", full.x + PANEL_PAD + pad, y - 8, 16, c.muted);
    g.font = ctx.font(400, sizes.fieldText);
    g.textBaseline = "middle";
    g.textAlign = "left";
    g.fillStyle = query ? c.ink : c.muted;
    const textX = full.x + PANEL_PAD + pad + 24;
    const shown = fitText(g, query || "Type to search", full.w - 2 * (PANEL_PAD + pad) - 24);
    g.fillText(shown, textX, y + 1);
    // A steady caret where the next letter goes (after the query, before the hint), in the
    // accent like a real text box's; steady, so an open list doesn't repaint to blink it.
    const caretH = Math.round(sizes.fieldText * 1.25);
    g.fillStyle = c.accent;
    g.fillRect(Math.round(textX + (query ? g.measureText(shown).width : 0)) + 1, Math.round(y + 1 - caretH / 2), 1.5, caretH);
    g.fillStyle = c.line;
    g.fillRect(full.x + PANEL_PAD, full.y + QUERY_H - 1, full.w - 2 * PANEL_PAD, 1);
    if (!o.options.length) {
      g.fillStyle = c.muted;
      g.fillText("No matches", full.x + PANEL_PAD + pad, area.y + PANEL_PAD + ROW_H / 2 + 1);
      return;
    }
  }
  const { visible, moreH, top } = listLayout(area, o.options.length);
  const scroll = scrollOf(state, o, visible);
  const hi = highlightOf(state, o);
  const chosen = chosenValues(p);
  const multiple = p.bool("multiple");
  const inset = PANEL_PAD;

  if (moreH) {
    // Scroll strips, pressable only when there's more that way, so every option can be reached.
    const strips: Array<["up" | "down", number, boolean]> = [
      ["up", area.y + PANEL_PAD, scroll > 0],
      ["down", area.y + area.h - PANEL_PAD - moreH, scroll + visible < o.options.length],
    ];
    for (const [dir, y, live] of strips) {
      const strip = partBox(owner, area.x + inset, y, area.w - 2 * inset, moreH);
      if (live) {
        ctx.addHit(strip, { detail: `more:${dir}`, focusable: false });
        if (ctx.isHovered(owner.node, `more:${dir}`)) { ctx.roundRect(strip.x, strip.y, strip.w, strip.h, theme.radius.sm); fillTint(g, c.ink, 0.05); }
      }
      chevron(g, strip.x + strip.w / 2, y + moreH / 2, 9, dir, live ? c.ink : c.line);
    }
  }

  g.font = ctx.font(400, sizes.fieldText);
  g.textBaseline = "middle";
  g.textAlign = "left";
  for (let i = scroll; i < Math.min(o.options.length, scroll + visible); i++) {
    const opt = o.options[i]!;
    const row = partBox(owner, area.x + inset, top + (i - scroll) * ROW_H, area.w - 2 * inset, ROW_H);
    const detail = `opt:${opt.key}`;
    if (opt.available) ctx.addHit(row, { detail, focusable: false });
    const on = isChosen(chosen, opt);
    const hover = ctx.tween(owner.node, "select:option:hover:" + opt.key,
      opt.available && ctx.isHovered(owner.node, detail) ? 1 : 0, MOTION.hover);
    if (i === hi || hover > 0) {
      ctx.roundRect(row.x, row.y + 1, row.w, row.h - 2, theme.radius.sm);
      if (i === hi) fillTint(g, c.accent, 0.14);
      else fillTint(g, c.ink, 0.05 * hover);
    }
    const markW = 22;
    if (multiple) {
      // A box per option, ticked when chosen, so several choices read as several.
      const size = 16, bx = row.x + pad, by = row.y + (ROW_H - size) / 2;
      ctx.roundRect(bx + 0.5, by + 0.5, size - 1, size - 1, 4);
      if (on) { g.fillStyle = c.accent; g.fill(); }
      else { g.strokeStyle = opt.available ? c.muted : c.line; g.lineWidth = 1.5; g.stroke(); }
      if (on) {
        const cx = bx + size / 2, cy = by + size / 2;
        g.beginPath();
        g.moveTo(cx - 4, cy);
        g.lineTo(cx - 1, cy + 3);
        g.lineTo(cx + 4.5, cy - 3.5);
        g.strokeStyle = c.onAccent;
        g.lineWidth = 2;
        g.lineCap = "round";
        g.lineJoin = "round";
        g.stroke();
      }
      g.font = ctx.font(400, sizes.fieldText);
      g.fillStyle = opt.available ? c.ink : c.muted;
      g.fillText(fitText(g, opt.label, row.w - pad * 2 - markW), bx + markW + 4, row.y + ROW_H / 2 + 1);
      continue;
    }
    g.font = ctx.font(on ? 600 : 400, sizes.fieldText);
    g.fillStyle = opt.available ? c.ink : c.muted;
    g.fillText(fitText(g, opt.label, row.w - pad * 2 - markW), row.x + pad, row.y + ROW_H / 2 + 1);
    if (on) {
      // A check mark beside the chosen option.
      const cx = row.x + row.w - pad - 7, cy = row.y + ROW_H / 2;
      g.beginPath();
      g.moveTo(cx - 6, cy);
      g.lineTo(cx - 2, cy + 4);
      g.lineTo(cx + 6, cy - 5);
      g.strokeStyle = c.accent;
      g.lineWidth = 2;
      g.lineCap = "round";
      g.lineJoin = "round";
      g.stroke();
    }
  }
}

export const select: ComponentDef = {
  type: "select",
  category: "input",
  description:
    "A field that opens a list to pick one option from, for choices like a department, status or filter; compact where radio buttons would take too much room. bind= holds the chosen option's value; with multiple=true, a list of the chosen values, for filters like regions to show.",
  text: { description: "The label above the field." },
  props: {
    items: { type: "expression", required: true, description: `The options: a list of records, or of text or numbers. At most ${MAX_SELECT_OPTIONS}.` },
    value: { type: "name", description: "For records, the field holding each option's value (text or a number), e.g. value=id. Options without one, or repeating one, are left out." },
    label: { type: "name", description: "For records, the field shown for each option, e.g. label=name. Default: the value." },
    bind: { type: "state", required: true, description: "State that holds the chosen value, like department or t.status." },
    multiple: {
      type: "boolean", default: false,
      description: "Pick several options: bind= holds a list of their values, starting from a list in state like regions=[\"West\", \"East\"] (or [] for none), and the list stays open while choosing. filter(sales, 'region', regions) keeps the items whose field is any chosen value; an empty list keeps none, so show everything then: {len(regions) ? filter(sales, 'region', regions) : sales}.",
    },
    placeholder: { type: "string", default: "Choose…", description: "Shown while nothing (or a value no option has) is chosen." },
    unavailable: { type: "name", description: "A field that, when true, greys an option out so it can't be chosen, e.g. unavailable=full." },
    disabled: { type: "condition", description: "Expression; when true the field is greyed out and doesn't open." },
    required: { type: "condition", description: "When true, a select left with nothing chosen says Required (or error=) once its list has been opened and closed." },
    error: { type: "string", description: "Its message once it's been used: for a required select left empty, else shown while not empty." },
    on: onProp("after an option is chosen, with bind= already set"),
  },
  picks: [
    { for: "one choice from a long list", write: "select items=teams bind=team" },
    { for: "filtering by several values at once, such as regions or statuses", write: "select items=regions bind=shown multiple=true" },
  ],
  example: `state teams=[{id: "eng", name: "Engineering"}, {id: "sales", name: "Sales"}] team=""
select "Team" items=teams value=id label=name bind=team placeholder="Choose a team"`,
  minWidth: () => 120,
  semantics(box, ctx) {
    const p = ctx.props(box.node);
    const shown = fieldText(p, readOptions(p));
    const { o } = listOf(p, ctx.popup);
    const name = p.text() || ctx.textBefore() || p.str("placeholder", "Choose…");
    const open = ctx.popup !== null;
    const problem = (box.data as unknown as SelectData | undefined)?.problem;
    // While the list is open, focus stays on the field and the arrows move a
    // highlight: the field points at the highlighted option (aria-activedescendant).
    const hi = open ? o.options[highlightOf(ctx.popup as PopupState, o)] : undefined;
    const chosen = chosenValues(p);
    const parts: PartSemantics[] = [{
      detail: undefined,
      role: "combobox",
      name,
      value: { text: shown.text },
      expanded: ctx.popupOpen,
      disabled: p.cond("disabled") || undefined,
      required: p.cond("required") || undefined,
      ...(problem ? { invalid: true, description: problem } : {}),
      controls: open ? "list" : undefined,
      active: hi ? `opt:${hi.key}` : undefined,
    }];
    if (open) {
      parts.push({ detail: "list", role: "listbox", name, multiselectable: p.bool("multiple") || undefined });
      for (const opt of o.options) {
        // The same detail its row is painted with, so a screen reader can choose it directly.
        parts.push({ detail: `opt:${opt.key}`, within: "list", role: "option", name: opt.label, selected: isChosen(chosen, opt), disabled: !opt.available || undefined });
      }
    }
    return { role: "group", detail: "select", parts };
  },
  layout(box, ctx) {
    const p = ctx.props(box.node);
    const field = fieldBox(box, p, ctx.theme.control.height, ctx.theme);
    // What's wrong shows only once the list has been opened and closed, while the choice is still the one it was left with.
    const v = ctx.view?.(box.node);
    const problem = v?.touched && v.stamp === selectStamp(p) && !p.cond("disabled") ? selectProblem(p) : "";
    const lines = problemLines(problem, box.w, ctx);
    const data: SelectData = { problem, lines };
    box.data = data as unknown as Box["data"];
    box.h = field.y - box.y + field.h + problemHeight(lines, ctx.theme);
    if (lines.length) box.band = field.y - box.y + field.h;
    warnAbout(box, p, ctx);
  },
  paint(box, ctx) {
    const p = ctx.props(box.node);
    const { g, theme } = ctx;
    const c = theme.colors;
    const sizes = sizesOf(theme), pad = sizes.fieldPadX;
    const o = readOptions(p);
    const shown = fieldText(p, o);
    const disabled = p.cond("disabled") || !shown.openable;
    const isOpen = ctx.isPopupOpen(box.node);
    const field = fieldBox(box, p, theme.control.height, theme);
    const hot = !disabled && ctx.isHovered(box.node);
    g.save();
    if (p.cond("disabled")) g.globalAlpha *= 0.45;
    const label = p.text();
    if (label) {
      g.font = ctx.font(600, sizes.label);
      g.textAlign = "left";
      g.textBaseline = "top";
      g.fillStyle = c.ink;
      g.fillText(fitText(g, label, box.w), box.x, box.y);
    }
    ctx.roundRect(field.x + 0.5, field.y + 0.5, field.w - 1, field.h - 1, theme.radius.md);
    const focus = ctx.tween(box.node, "select:field:focus", isOpen || ctx.isFocused(box.node) ? 1 : 0, MOTION.selection);
    const hover = ctx.tween(box.node, "select:field:hover", hot ? 1 : 0, MOTION.hover);
    paintField(g, theme, focus, hover);
    const d = box.data as unknown as SelectData | undefined;
    if (d?.problem) paintProblem(ctx, box, field, d.lines);
    g.font = ctx.font(400, sizes.fieldText);
    g.textAlign = "left";
    g.textBaseline = "middle";
    g.fillStyle = shown.muted ? c.muted : c.ink;
    const arrowRoom = 24;
    const room = field.w - pad * 2 - arrowRoom;
    const text = shown.labels.length > 1 ? chosenText(shown.labels, (t) => g.measureText(t).width <= room) : shown.text;
    g.fillText(fitText(g, text, room), field.x + pad, field.y + field.h / 2 + 1);
    chevron(g, field.x + field.w - pad - 6, field.y + field.h / 2, 10, isOpen ? "up" : "down", disabled ? c.line : c.muted);
    g.restore();
    if (!disabled) ctx.addHit(field, { reach: ICON_TAP });
  },
  press(ctx) {
    if (!ctx.popupOpen) open(ctx);
  },
  key(ctx, key) {
    if (key !== "ArrowDown" && key !== "ArrowUp") return false;
    open(ctx);
    return true;
  },
  cursor: () => "pointer",
  validate(p, v) {
    if (p.cond("disabled")) return "";
    v.touched = 1;
    v.stamp = selectStamp(p);
    return selectProblem(p);
  },
  popup: {
    measure(owner, ctx) {
      const p = ctx.props(owner.node);
      const o = readOptions(p);
      if (p.cond("disabled") || !fieldText(p, o).openable) return null;
      const n = o.options.length;
      // Its size follows every option, not the matches, so it doesn't jump while typing.
      const q = n >= SEARCH_FROM ? QUERY_H : 0;
      const rows = (k: number) => q + Math.min(n, k) * ROW_H + 2 * PANEL_PAD + (n > k ? 2 * MORE_H : 0);
      const field = fieldBox(owner, p, ctx.theme.control.height, ctx.theme);
      // Shorter than wanted means scrolling, so the strips are part of the base.
      return { w: Math.max(field.w, 180), h: rows(VISIBLE_OPTIONS), minH: rows(3), snap: { base: q + 2 * PANEL_PAD + 2 * MORE_H, step: ROW_H } };
    },
    paint: paintList,
    press(ctx) {
      const detail = ctx.target.detail;
      if (typeof detail !== "string") return;
      const { o, search } = listOf(ctx.props(ctx.target.node), ctx.popup);
      if (detail.startsWith("more:")) {
        if (!ctx.area) return;
        const { visible } = listLayout(rowsArea(ctx.area, search), o.options.length);
        const s = scrollOf(ctx.popup, o, visible);
        ctx.popup.scroll = Math.max(0, s + (detail === "more:up" ? -1 : 1) * Math.max(1, visible - 1));
        return;
      }
      const option = o.options.find((x) => `opt:${x.key}` === detail);
      if (option) choose(ctx, option);
    },
    key(ctx, key) {
      const { o, search } = listOf(ctx.props(ctx.target.node), ctx.popup);
      if (search) {
        // Typing narrows the list (Space only once something's typed: before that it chooses).
        const q = queryOf(ctx.popup);
        const next = key === "Backspace" ? q.slice(0, -1) : [...key].length === 1 && (key !== " " || q) ? (q + key).slice(0, MAX_QUERY) : null;
        if (next !== null) {
          ctx.popup.query = next;
          ctx.popup.highlight = matchingOptions(readOptions(ctx.props(ctx.target.node)), next).options.find((x) => x.available)?.key ?? null;
          ctx.popup.scroll = 0;
          return true;
        }
      }
      const visible = ctx.area ? listLayout(rowsArea(ctx.area, search), o.options.length).visible : VISIBLE_OPTIONS;
      const hi = highlightOf(ctx.popup, o);
      const first = o.options.findIndex((x) => x.available);
      const last = o.options.length - 1 - [...o.options].reverse().findIndex((x) => x.available);
      const go = (i: number) => { highlight(ctx.popup, o, i, visible); return true; };
      switch (key) {
        case "ArrowDown": return go(hi < 0 ? first : step(o, hi, 1));
        case "ArrowUp": return go(hi < 0 ? last : step(o, hi, -1));
        case "Home": return go(first);
        case "End": return go(last);
        case "PageDown": return go(hi < 0 ? first : step(o, hi, 1, Math.max(1, visible - 1)));
        case "PageUp": return go(hi < 0 ? last : step(o, hi, -1, Math.max(1, visible - 1)));
        case "Enter":
        case " ": {
          const option = o.options[hi];
          if (option) choose(ctx, option);
          return true;
        }
        default: return false;
      }
    },
    point(ctx, detail) {
      const o = readOptions(ctx.props(ctx.target.node));
      const option = o.options.find((x) => `opt:${x.key}` === detail && x.available);
      if (option) ctx.popup.highlight = option.key;
    },
    closed(p, v) {
      if (p.cond("disabled")) return;
      v.touched = 1;
      v.stamp = selectStamp(p);
    },
    wheel(ctx, dy) {
      if (!ctx.area || !dy) return;
      const { o, search } = listOf(ctx.props(ctx.target.node), ctx.popup);
      const { visible } = listLayout(rowsArea(ctx.area, search), o.options.length);
      const rows = Math.max(1, Math.round(Math.abs(dy) / ROW_H));
      ctx.popup.scroll = Math.max(0, Math.min(Math.max(0, o.options.length - visible), scrollOf(ctx.popup, o, visible) + Math.sign(dy) * rows));
    },
  },
};

/** Problems a model can fix, said once per spec by the engine. */
function warnAbout(box: Box, p: PropReader, ctx: LayoutContext): void {
  const warn = (m: string) => ctx.warn?.(`select on line ${box.node.line}: ${m}`);
  const items = p.expr("items");
  const o = readOptions(p);
  if (o.problem === "not-list" && p.has("items")) warn(`items is not a list. Use a list of records with value= and label=, or a list of text`);
  if (o.problem === "too-many" && isList(items)) warn(`${items.length} options is more than the ${MAX_SELECT_OPTIONS} a select offers. Narrow the list with filter() or search()`);
  if (o.missing) warn(`${o.missing} items have no text or number ${p.has("value") ? `in "${p.str("value")}"` : "to use as a value (records need value=)"}, so they aren't offered`);
  if (o.duplicates) warn(`${o.duplicates} items repeat an earlier option's value, so only the first is offered. Values should be unique`);
  const chosen = p.bound();
  if (p.bool("multiple")) {
    if (chosen !== undefined && chosen !== null && chosen !== "" && !isList(chosen)) {
      warn(`with multiple=true, bind= holds a list of the chosen values, but it holds ${JSON.stringify(chosen)}. Start it as a list, like ${p.raw("bind") || "chosen"}=[] or ${p.raw("bind") || "chosen"}=["West"]`);
    } else if (isList(chosen) && !o.problem) {
      const unknown = chosen.filter((v) => !o.options.some((x) => x.value === v));
      if (unknown.length) warn(`bind= holds ${unknown.map((v) => JSON.stringify(v)).join(", ")}, which none of its options has, so ${unknown.length === 1 ? "it isn't" : "they aren't"} shown as chosen`);
    }
  } else if (!o.problem && chosen !== undefined && chosen !== null && chosen !== "" && !o.options.some((x) => x.value === chosen)) {
    warn(`bind= holds ${JSON.stringify(chosen)}, which none of its options has, so it shows the placeholder`);
  }
}
