/**
 * Tables that dress themselves: what a column doesn't say is worked out from
 * what it holds, and only where it's safe to. A column's own format=, tone=,
 * align= or bar= always wins; dress=false on the table turns all of it off.
 *
 * - Numbers: right-aligned with separators. Years, IDs, codes and phone
 *   numbers stay as written, and so does a column of different whole numbers
 *   that run one after another (deal 3100, 3101, 3102): those are codes too,
 *   whatever the field is called, so they're never money, bars or totals.
 * - YYYY-MM-DD text: the date format.
 * - Money: only when a currency shows (the dollar, or one other): in
 *   the column's own header, or in the table's title for the columns that
 *   hold amounts. Quantities, hours and other counts under a "$" title stay numbers.
 * - A status column (named status or stage, or holding only the clear
 *   words below): badges, colored only for those words, neutral for any other.
 * - Whole https addresses: links people can open, or small pictures where the
 *   field is named for one (photo, logo) or the addresses end like one (.png).
 * - One main amount column at most gets bars: four or more rows, none negative,
 *   and only when the table has room for them without squeezing its text.
 *
 * A rise or fall is never colored as good or bad here.
 */
import { fieldOf, isRecord } from "../data";
import type { Value } from "../types";
import { holdsNameNumbers } from "./chart-kit";
import { currencyIn, isMoney } from "../currency";
import { isOpenableUrl } from "../actions";
import { dateText, type FormatName } from "./formats";
import type { Tone } from "./util";

/** What a column says itself; dressing leaves each of these alone. */
export interface Written { format: boolean; tone: boolean; align: boolean; bar: boolean }

export interface DressColumn {
  field: string;
  label: string;
  format: FormatName;
  align: "left" | "right";
  bar: boolean;
  tone?: string;
  written: Written;
  /** The format came from dressing, so values aren't colored by their sign. */
  dressed?: boolean;
  /** Text amounts ("$1,200", "12 kg"): shown as written, sorted by their number. */
  amounts?: boolean;
  /** Each value names its own badge (statusTone). */
  status?: boolean;
  /** Its bar came from dressing: the table drops it again when there's no room for it. */
  barDressed?: boolean;
  /** Whole numbers that are codes (IDs, years, phone numbers): written exactly as they are, 10421 not 10,421. */
  asWritten?: boolean;
  /** Its text opens an address: the field that holds it (href=, or its own for format=link). */
  link?: string;
  /** The values are pictures' addresses, drawn as small pictures (format=image). */
  image?: boolean;
}

/** More rows than this fold to the first FOLD_SHOWN, with Show all under them. */
export const FOLD_OVER = 10;
export const FOLD_SHOWN = 8;
/** Bars need at least this many rows to compare. */
const BAR_ROWS = 4;
/** A status column holds a few short values. */
const STATUS_MAX_VALUES = 8;
const STATUS_MAX_LENGTH = 24;

/** The clear words, and the only ones a status badge is colored for. Anything else is neutral. */
const STATUS_WORDS: Record<string, Tone> = {
  paid: "good", done: "good", complete: "good", completed: "good", delivered: "good", approved: "good",
  passed: "good", resolved: "good", "on track": "good",
  due: "warn", "due soon": "warn", pending: "warn", "at risk": "warn", "on hold": "warn", partial: "warn", "partially paid": "warn",
  late: "bad", overdue: "bad", "past due": "bad", failed: "bad", declined: "bad", rejected: "bad", blocked: "bad",
};

const key = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/** A status value's badge tone: green, orange or red for the clear words, neutral otherwise. */
export const statusTone = (v: string): Tone => STATUS_WORDS[key(v)] ?? "muted";

/** Fields that hold codes, written as they are: postcodes, phone numbers, SKUs, account numbers. */
const CODE_END = /(?:code|zip|zipcode|postal|postcode|phone|telephone|mobile|fax|sku|isbn|account|reference|invoice)$/;
/** Short words that only count as a whole word at the end: order_no, orderNo, tel, pin. */
const CODE_WORD = /(?:^|[^A-Za-z])(?:no|nr|num|number|tel|pin|ean|upc|acct|ref)$|[a-z](?:No|Nr|Num|Number|Tel|Pin|Ref)$/i;
function holdsCodes(field: string): boolean {
  if (holdsNameNumbers(field)) return true;
  const joined = field.toLowerCase().replace(/[^a-z]/g, "");
  return CODE_END.test(joined) || CODE_WORD.test(field) || /^(?:no|nr|num|number|tel|pin|ref)$/.test(joined);
}

/**
 * Whether whole numbers are codes by what they hold: at least SEQUENCE_ROWS of
 * them, all different, and in order nearly every step from one to the next is 1
 * (ticket 8800, 8801, 8803…). Amounts and counts are almost never like that.
 */
const SEQUENCE_ROWS = 3;
function runsInSequence(vals: readonly Value[]): boolean {
  if (vals.length < SEQUENCE_ROWS || !vals.every((v) => typeof v === "number" && Number.isInteger(v))) return false;
  const sorted = (vals as number[]).slice().sort((a, b) => a - b);
  let ones = 0;
  for (let i = 1; i < sorted.length; i++) {
    const step = sorted[i]! - sorted[i - 1]!;
    if (step === 0) return false;
    if (step === 1) ones++;
  }
  // Nearly every step: one gap in five is fine (a deleted ticket).
  return ones >= Math.ceil((sorted.length - 1) * 0.8);
}

/** Whether whole numbers in this field are codes, by its name or what it holds. */
const codesIn = (field: string, vals: readonly Value[]) => holdsCodes(field) || runsInSequence(vals);

/** Whether a column holds numbers the table writes as codes (IDs, years, ticket numbers), never formatted. */
export function isCodeColumn(field: string, items: readonly Value[]): boolean {
  const vals = valuesOf(items, field);
  return vals.length > 0 && vals.every((v) => typeof v === "number" && isFinite(v)) && codesIn(field, vals);
}

/** Fields that hold money by their name: the title's "$" dresses these. */
const MONEY_NAME = /(?:amount|amt|price|cost|costs|total|subtotal|revenue|sales|spend|spent|budget|fee|fees|paid|pay|payment|balance|value|income|profit|salary|wage|wages|charge|tax|owed|due|deposit|refund|expense|expenses|earnings|mrr|arr|gmv|rent|bill|debt|savings|usd|dollars?)$/;
/** Fields that count or measure, never money even under a "$" title. */
const MEASURE_NAME = /(?:qty|quantity|count|units?|hours?|hrs|days?|weeks?|months?|minutes?|mins|seconds?|people|persons|items|pieces|pcs|score|rating|stars|age|percent|pct|share|rank|seats|nights|guests|visits|views|clicks|orders|users|headcount|size|weight|kg|lbs|miles|km)$/;
const nameOf = (s: string) => s.toLowerCase().replace(/[^a-z]/g, " ").trim().split(/\s+/).at(-1) ?? "";
const namesMoney = (c: DressColumn) => MONEY_NAME.test(nameOf(c.field)) || MONEY_NAME.test(nameOf(c.label));
const namesMeasure = (c: DressColumn) => MEASURE_NAME.test(nameOf(c.field)) || MEASURE_NAME.test(nameOf(c.label));

/** The money format a text's currency calls for ("Amount ($)", "Deals, EUR"), or null when it names none. */
const moneyNamed = (s: string): FormatName | null => {
  if (/\$|\bUSD\b|\bdollars?\b/i.test(s)) return "money";
  return currencyIn(s) ?? null;
};

/** Web addresses, whole and safe to open. */
const allAddresses = (vals: readonly Value[]) => vals.every((v) => typeof v === "string" && isOpenableUrl(v.trim()));
/** Fields named for a picture, or addresses that end like one: shown as pictures rather than as links to them. */
const PICTURE_NAME = /(?:image|img|photo|picture|pic|thumbnail|thumb|avatar|logo|icon)(?:url)?$/;
const PICTURE_FILE = /\.(?:png|jpe?g|webp|gif|svg|avif)(?:[?#].*)?$/i;
const holdsPictures = (field: string, vals: readonly Value[]) => PICTURE_NAME.test(field.toLowerCase().replace(/[^a-z]/g, "")) || vals.every((v) => PICTURE_FILE.test(String(v).trim()));

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
/** Text amounts: a number with a currency mark, percent or unit around it. */
const AMOUNT = /^[-+(]?\s*(?:[$\u20AC\u00A3\u00A5\u20B9]|[A-Z]{3}\s)?\s*[-+]?\d[\d,]*(?:\.\d+)?\s*(?:%|[A-Za-z]{1,4}|\))?$/;

/** A column's values that aren't blank. */
function valuesOf(items: readonly Value[], field: string): Value[] {
  const out: Value[] = [];
  for (const item of items) {
    const v = isRecord(item) ? fieldOf(item, field) : undefined;
    if (v === undefined || v === null || (typeof v === "string" && v.trim() === "")) continue;
    out.push(v);
  }
  return out;
}

/** Dresses columns in place (a copy of each), from their values and the table's title. */
export function dressColumns<C extends DressColumn>(columns: readonly C[], items: readonly Value[], title: string): C[] {
  // The title's "$" or "€" is for the amount columns: those named for money, or, when none is, any that isn't a count or measure.
  const titleMoney = moneyNamed(title);
  const anyNamedMoney = columns.some(namesMoney);
  const fromTitle = (c: C) => (!namesMeasure(c) && (namesMoney(c) || !anyNamedMoney) ? titleMoney : null);
  const dressed = columns.map((c) => {
    const vals = valuesOf(items, c.field);
    if (!vals.length) return c;
    const d: C = { ...c };
    if (!c.written.format && c.format === "text" && !c.link && allAddresses(vals)) {
      if (holdsPictures(c.field, vals)) d.image = true;
      else d.link = c.field;
      return d;
    }
    if (!c.written.format && c.format === "text") {
      if (vals.every((v) => typeof v === "number" && isFinite(v))) {
        if (!codesIn(c.field, vals)) {
          d.format = moneyNamed(c.label) ?? fromTitle(c) ?? "number";
          d.dressed = true;
          if (!c.written.align) d.align = "right";
        } else d.asWritten = true;
      } else if (vals.every((v) => typeof v === "string" && ISO_DAY.test(v.trim()) && dateText(v.trim()) !== null)) {
        d.format = "date";
        d.dressed = true;
      } else if (!holdsCodes(c.field) && vals.every((v) => typeof v === "string" && AMOUNT.test(v.trim()) && /\d/.test(v))) {
        // Shown as written (its own currency or unit), lined up like numbers and sorted by them.
        d.amounts = true;
        if (!c.written.align) d.align = "right";
      }
    }
    if (!c.written.tone && d.format === "text" && !d.amounts && isStatus(c.field, vals)) d.status = true;
    return d;
  });
  // Bars: one main amount column at most, and none if the spec writes bar= anywhere.
  if (columns.some((c) => c.written.bar) || items.length < BAR_ROWS) return dressed;
  const amount = (c: C) => (isMoney(c.format) || c.format === "number" || c.format === "compact") && !holdsCodes(c.field) && !c.asWritten;
  const money = dressed.filter((c) => isMoney(c.format));
  const candidates = money.length ? money : dressed.filter(amount);
  if (candidates.length !== 1) return dressed;
  const main = candidates[0]!;
  const nums = valuesOf(items, main.field);
  if (nums.some((v) => typeof v !== "number" || v < 0) || !nums.some((v) => typeof v === "number" && v > 0)) return dressed;
  return dressed.map((c) => (c === main ? { ...c, bar: true, barDressed: true } : c));
}

/** A column of a few short words, named like a status or holding only the clear words. */
function isStatus(field: string, vals: readonly Value[]): boolean {
  if (!vals.every((v) => typeof v === "string" && v.trim().length <= STATUS_MAX_LENGTH && !/\d/.test(v))) return false;
  const distinct = new Set(vals.map((v) => key(v as string)));
  if (distinct.size > STATUS_MAX_VALUES) return false;
  // Named for it: status, payment_status, orderStage. Not state, which is as often a place.
  if (/(?:status|stage)$/.test(field.toLowerCase().replace(/[^a-z]/g, ""))) return true;
  return [...distinct].every((v) => v in STATUS_WORDS);
}
