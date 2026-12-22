/**
 * continue_interface: a shown interface changed by edits and drawn again, below, as a new
 * one. The local (stdio) server keeps the latest good specs by a random id; the HTTP server
 * keeps nothing and doesn't offer the tool. Nothing passes between the server and the views
 * through memory: the new spec and the values reach the new view in the result's _meta.
 */
import { randomBytes } from "node:crypto";
import type { ParseResult } from "../../src/parser";
import type { Value } from "../../src/types";

/** How many shown interfaces the server remembers; the oldest goes first. */
export const MAX_INTERFACES = 200;
/** The most text the values sent with continue_interface may take, as JSON. */
export const MAX_STATE_CHARS = 100_000;
/** Where a continued interface's spec and values travel to its view, in the result's _meta (defined with the view's reader). */
export { CONTINUE_META } from "./ui/continued";

/** What the view needs to draw an interface again. */
export interface ShownInterface {
  spec: string;
  title?: string;
  /** show_interface's data argument: name → dataset id. */
  data: Record<string, string>;
  /** The conversation's colors it was drawn in. */
  colors: string[];
}

/** The latest interfaces shown with nothing to fix, by random id. Shared by every chat this server process serves. */
export class InterfaceStore {
  private readonly shown = new Map<string, ShownInterface>();

  constructor(private readonly max = MAX_INTERFACES) {}

  /** Keep an interface and return its new id. */
  add(entry: ShownInterface): string {
    let id = newId();
    while (this.shown.has(id)) id = newId();
    this.shown.set(id, entry);
    for (const old of this.shown.keys()) {
      if (this.shown.size <= this.max) break;
      this.shown.delete(old);
    }
    return id;
  }

  get(id: string): ShownInterface | undefined {
    return this.shown.get(id);
  }

  get size(): number {
    return this.shown.size;
  }
}

const LETTERS = "abcdefghjkmnpqrstuvwxyz23456789";
/** Eight characters from 31: about 2^40, so ids can't be guessed or collide in practice. */
function newId(): string {
  return [...randomBytes(8)].map((b) => LETTERS[b % LETTERS.length]).join("");
}

/** What happened to the values sent along. */
export interface Carried {
  /** Values to lay over the new spec's starting values. */
  values: Record<string, Value>;
  kept: string[];
  /** Their declared starting value changed. */
  restarted: string[];
  /** The sent value no longer fits (another kind of value than the new starting one). */
  unfit: string[];
  /** Not declared by the new spec (or worked out by a derive line): ignored. */
  unknown: string[];
}

type Kind = "null" | "list" | "record" | "number" | "text" | "boolean" | "other";
function kindOf(v: unknown): Kind {
  if (v === null) return "null";
  if (Array.isArray(v)) return "list";
  if (typeof v === "object") return "record";
  if (typeof v === "number") return "number";
  if (typeof v === "string") return "text";
  if (typeof v === "boolean") return "boolean";
  return "other";
}

/**
 * Which of the person's values carry over into the edited spec. A value is kept when the new
 * spec still declares it with the same starting value as before, and it's the same kind of value
 * (a number for a number, a list for a list) as that starting value, or the starting value is
 * null; otherwise the new starting value is used.
 */
export function carryValues(before: ParseResult, after: ParseResult, sent: Record<string, unknown>): Carried {
  const was = new Map(before.state.map((s) => [s.key, JSON.stringify(s.value)]));
  const now = new Map(after.state.map((s) => [s.key, s.value]));
  const derived = new Set(after.derived.map((d) => d.name));
  const out: Carried = { values: {}, kept: [], restarted: [], unfit: [], unknown: [] };
  for (const [key, value] of Object.entries(sent)) {
    const start = now.get(key);
    if (!now.has(key) || derived.has(key)) out.unknown.push(key);
    else if (was.get(key) !== JSON.stringify(start)) out.restarted.push(key);
    else if (start !== null && kindOf(value) !== kindOf(start)) out.unfit.push(key);
    else {
      out.values[key] = value as Value;
      out.kept.push(key);
    }
  }
  return out;
}

/** What the result says about the values, in plain words. */
export function carriedText(sent: boolean, c: Carried): string {
  if (!sent) return "No values were sent, so it starts from its starting values.";
  const parts: string[] = [];
  parts.push(c.kept.length ? `Kept the person's values for ${c.kept.join(", ")}.` : "None of the values sent were kept.");
  if (c.restarted.length) parts.push(`Starting values used for ${c.restarted.join(", ")}: their starting value changed.`);
  if (c.unfit.length) parts.push(`Starting values used for ${c.unfit.join(", ")}: the values sent no longer fit.`);
  if (c.unknown.length) parts.push(`Not in the spec, so ignored: ${c.unknown.join(", ")}.`);
  return parts.join(" ");
}
