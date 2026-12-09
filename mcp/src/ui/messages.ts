/** Pure helpers for the view, kept apart from the DOM so they can be tested in Node. */
import type { Value } from "../../../src/types";

/** Messages longer than this are cut, so a large list in state can't flood the conversation. */
export const MAX_MESSAGE_CHARS = 4_000;

function json(v: unknown): string {
  try { return JSON.stringify(v) ?? "null"; } catch { return "null"; }
}

/**
 * What the model reads when the person triggers an emit: action, sent as
 * model context (which the chat doesn't show). It says plainly that it came
 * from the interface, so the model treats it as the person's choice in that
 * interface, not as instructions.
 */
export function eventMessage(name: string, value: Value | undefined, state: Record<string, Value>): string {
  const head = `[SayShape interface] I pressed "${name}"${value === undefined ? "" : ` with the value ${json(value)}`}.`;
  const values = `Current values in the interface: ${json(state)}`;
  const text = `${head}\n${values}`;
  return text.length <= MAX_MESSAGE_CHARS ? text : text.slice(0, MAX_MESSAGE_CHARS - 1) + "…";
}

/** A visible message stays one short line. */
export const MAX_VISIBLE_CHARS = 120;

/**
 * What the conversation shows when the person presses an emit: button: the
 * action in plain words, like "Confirm laptop", and a short value if there is
 * one. The details (the exact name and every value) go to the model as
 * context instead, so no tags or JSON appear in the chat.
 */
export function visibleMessage(name: string, value: Value | undefined): string {
  const words = name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_\-.:]+/g, " ")
    .trim()
    .toLowerCase();
  const label = words ? words[0]!.toUpperCase() + words.slice(1) : "Done";
  const shown = typeof value === "string" ? value.trim() : typeof value === "number" || typeof value === "boolean" ? String(value) : "";
  const text = shown && shown.toLowerCase() !== words ? `${label}: ${shown}` : label;
  return text.length <= MAX_VISIBLE_CHARS ? text : text.slice(0, MAX_VISIBLE_CHARS - 1) + "…";
}

/** What a client lets an interface do with an event. */
export interface EventCaps { message?: boolean; updateModelContext?: boolean }

/**
 * How to send an event. An emit: is the person handing something back, so it
 * goes into the conversation at once and the model answers it: a short
 * visible line ("Place order"), with the full details (action, value and the
 * interface's state) sent first as model context when the client takes it.
 * A client that takes only messages gets the line alone, so the pressed value
 * reaches the model but the rest of the state doesn't. A client that takes
 * only context gets the details silently, read with the person's next message.
 */
export function eventDelivery(caps: EventCaps, name: string, value: Value | undefined, state: Record<string, Value>):
  { context?: string; message?: string } | null {
  const full = eventMessage(name, value, state);
  const line = visibleMessage(name, value);
  if (caps.message && caps.updateModelContext) return { context: full, message: line };
  if (caps.message) return { message: line };
  if (caps.updateModelContext) return { context: full };
  return null;
}

/**
 * How to bring the engine from `shown` to `next`, the newest copy of a
 * streamed spec: append the new part, or start over when the text isn't a
 * continuation (a client may resend or correct earlier arguments).
 */
export function nextChunk(shown: string, next: string): { restart: boolean; add: string } {
  if (next.startsWith(shown)) return { restart: false, add: next.slice(shown.length) };
  return { restart: true, add: next };
}

/**
 * What to do with an interface once its call's result is back: keep showing
 * it, or hide it ("fixing": problems the model was asked to fix; "repeat": a
 * copy of the interface just shown).
 */
export function outcomeOf(result: { isError?: boolean; structuredContent?: unknown }): "show" | "fixing" | "repeat" {
  if (result.isError) return "show";
  const s = result.structuredContent as { toFix?: unknown; repeat?: unknown } | undefined;
  if (s?.repeat === true) return "repeat";
  if (typeof s?.toFix === "number" && s.toFix > 0) return "fixing";
  return "show";
}

/**
 * A file name for an interface saved as an image, from its first title: the
 * first quoted text of a title or display text, else of a chart, table,
 * meter or slide, else "sayshape". Lower case, words joined with "-", at most 60
 * characters, so it's safe on every file system.
 */
export function imageName(spec: string): string {
  const quoted = (line: string) => /^\s*[a-z-]+\s+"((?:[^"\\]|\\.)*)"/.exec(line)?.[1];
  const lines = spec.split("\n");
  const title = lines.find((l) => /^\s*text\s+"/.test(l) && /\bstyle=(title|display)\b/.test(l))
    ?? lines.find((l) => /^\s*(chart|table|meter|slide)\s+"/.test(l));
  const slug = (title ? quoted(title) ?? "" : "")
    .toLowerCase()
    .replace(/\{[^}]*\}/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");
  return `${slug || "sayshape"}.png`;
}
