/**
 * A part's items from a list of records (rows=, fields=, format=), so its figures are
 * read from the data and never typed. Fields go straight to a part's columns: a ; or |
 * inside a record's text can't split it.
 */
import type { PropReader } from "../../component";
import type { Value } from "../../types";
import { MONTHS } from "../../dates";
import { dateText, FORMAT_NAMES, formatValue, isNumericFormat, needsCents, type FormatName } from "../formats";
import { readFormat } from "../../currency";
import type { Kind } from "./parts";

/** The most rows each kind draws; shares put the rest together as Other, so the whole stays true. */
const MOST: Partial<Record<Kind, number>> = { fill: 4, split: 5, bars: 10, figures: 6, cycle: 6, map: 100, terms: 24, quiz: 20 };

type Row = Record<string, Value>;
const isRow = (v: Value | undefined): v is Row => typeof v === "object" && v !== null && !Array.isArray(v);

/** The fields to show when fields= is left out: the name, then the last number (group() puts its total there). */
function guessed(row: Row): string[] {
  const names = Object.keys(row), [first = ""] = names;
  const last = names.slice(1).reverse().find((n) => typeof row[n] === "number");
  return last ? [first, last] : names;
}

const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;
/** A name that's a date, as people write it: 2026-01 reads Jan (Jan 2026 where the rows span years). */
function dayOf(text: string, withYear: boolean): string {
  const m = MONTH.exec(text), name = m && MONTHS[Number(m[2]) - 1]!.slice(0, 3);
  return name ? (withYear ? `${name} ${m[1]}` : name) : dateText(text) ?? text;
}

/** The rows a part's data gives, null when it has no rows=. */
export function rowsFrom(p: PropReader, kind: Kind, warn: (why: string) => void): string[][] | null {
  if (!p.has("rows")) return null;
  const list = p.expr("rows");
  if (!Array.isArray(list)) { warn(p.exprError("rows") ? `can't read rows=: ${p.exprError("rows")}` : "needs a list in rows=, e.g. rows=byMonth"); return []; }
  const records = (list as readonly Value[]).filter(isRow), one = records[0];
  if (!one) return [];
  const asked = p.str("fields").split(/[|,]/).map((f) => f.trim()).filter(Boolean), fields = asked.length ? asked : guessed(one);
  const missing = fields.filter((f) => !records.some((r) => Object.hasOwn(r, f)));
  if (missing.length) warn(`has no field ${missing.join(", ")} in rows=. Its fields: ${Object.keys(one).join(", ")}`);

  const most = MOST[kind] ?? 12, amount = fields[1] ?? "", whole = kind === "fill" || kind === "split";
  let shown: readonly Row[] = records;
  if (records.length > most) {
    if (whole) {
      const rest = records.slice(most - 1).reduce((sum, r) => sum + (typeof r[amount] === "number" ? r[amount] : 0), 0);
      shown = [...records.slice(0, most - 1), { [fields[0]!]: "Other", [amount]: rest }];
    } else {
      shown = records.slice(0, most);
      warn(`shows the first ${most} of its ${records.length} rows: keep the ones that matter with take(sort(...), ${most})`);
    }
  }
  const format: FormatName = readFormat(p, FORMAT_NAMES, "text");
  // A poster rounds amounts in the thousands to whole money.
  const cents = fields.map((f) => { const all = shown.map((r) => r[f]); return needsCents(all) && all.every((v) => typeof v !== "number" || Math.abs(v) < 1000); });
  const years = new Set(shown.map((r) => MONTH.exec(String(r[fields[0]!]))?.[1]));
  return shown.map((r) => fields.map((f, i) => {
    const v = r[f];
    if (v === undefined || v === null) return "";
    if (i === 0 && typeof v === "string") return dayOf(v, years.size > 1);
    // format= is for the amounts: names, years and notes stay as they are.
    const own: FormatName = i === 0 ? "text" : isNumericFormat(format) ? (typeof v === "number" ? format : "text") : typeof v === "string" ? format : "text";
    return formatValue(v, own, cents[i], f).text;
  }));
}
