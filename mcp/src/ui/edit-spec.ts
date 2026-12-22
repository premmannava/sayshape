/**
 * continue_interface's edits, worked out with no DOM: exact-text replacements applied
 * in order, all or nothing, then checked with the parser before anything is shown.
 * The server applies them (server.ts) and sends the new spec to a new view.
 */
import { newProblems } from "../../../src/model/edits";
import type { ParseResult } from "../../../src/parser";
import type { Diagnostic } from "../../../src/types";
import { MAX_SPEC_CHARS } from "../limits";

export interface TextEdit {
  old_text: string;
  new_text: string;
}

/** The most edits one call may make. */
export const MAX_EDITS = 50;
/** The most new errors listed when an edit is refused. */
const MAX_LISTED = 8;

const UNCHANGED = "Nothing was changed.";

export type EditPlan =
  /** steps: the spec after each edit, in order (the last is the new spec). reset: state whose starting value changed. */
  | { ok: true; steps: string[]; warnings: string[]; reset: string[] }
  | { ok: false; error: string };

/** The edits argument, checked: a list of { old_text, new_text } strings, or what's wrong with it. */
export function readEdits(input: unknown): TextEdit[] | string {
  if (!Array.isArray(input) || input.length === 0) return `edits must be a list of { old_text, new_text }, with at least one. ${UNCHANGED}`;
  if (input.length > MAX_EDITS) return `At most ${MAX_EDITS} edits in one call; this has ${input.length}. ${UNCHANGED}`;
  const out: TextEdit[] = [];
  for (const [i, e] of input.entries()) {
    const o = e as { old_text?: unknown; new_text?: unknown } | null;
    if (!o || typeof o !== "object" || typeof o.old_text !== "string" || typeof o.new_text !== "string") {
      return `Edit ${i + 1}: old_text and new_text must both be text (new_text "" deletes). ${UNCHANGED}`;
    }
    out.push({ old_text: o.old_text, new_text: o.new_text });
  }
  return out;
}

/** How many times `part` occurs in `text` (overlaps included, counted up to 100), and where it first does. */
function occurrences(text: string, part: string): { count: number; at: number } {
  let count = 0, at = -1;
  for (let i = text.indexOf(part); i !== -1 && count < 100; i = text.indexOf(part, i + 1)) {
    if (count === 0) at = i;
    count++;
  }
  return { count, at };
}

/** The spec after each edit, or why an edit can't be made. */
export function applyEdits(spec: string, edits: readonly TextEdit[]): { steps: string[] } | { error: string } {
  const steps: string[] = [];
  let text = spec;
  for (const [i, e] of edits.entries()) {
    const which = `Edit ${i + 1}`;
    const after = i > 0 ? ` (as it is after edit${i > 1 ? `s 1–${i}` : " 1"})` : "";
    if (e.old_text === "") return { error: `${which}: old_text is empty. Give the exact text to replace, with enough of its line to match once. ${UNCHANGED}` };
    const { count, at } = occurrences(text, e.old_text);
    if (count === 0) {
      return { error: `${which}: old_text isn't in the spec${after}. read_interface returns the spec the interface shows now. ${UNCHANGED}` };
    }
    if (count > 1) {
      return { error: `${which}: old_text is in the spec${after} ${count === 100 ? "100 or more" : count} times; it must match exactly once. Include more of the text around it. ${UNCHANGED}` };
    }
    text = text.slice(0, at) + e.new_text + text.slice(at + e.old_text.length);
    steps.push(text);
  }
  return { steps };
}

const lineOf = (d: Diagnostic) => `line ${d.line}: ${d.message}`;

/** State declared in both specs whose starting value differs: the engine starts those again. */
export function changedState(before: ParseResult, after: ParseResult): string[] {
  const was = new Map(before.state.map((s) => [s.key, JSON.stringify(s.value)]));
  return after.state.filter((s) => was.has(s.key) && was.get(s.key) !== JSON.stringify(s.value)).map((s) => s.key);
}

/**
 * Apply the edits to `spec` and check the result with `parse` (the view's engine's own
 * options). Refused when an edit doesn't match once, the result is over `limit`, or it
 * has errors the spec didn't have; errors it already had don't block an edit.
 */
export function planEdit(spec: string, input: unknown, parse: (src: string) => ParseResult, limit = MAX_SPEC_CHARS): EditPlan {
  const edits = readEdits(input);
  if (typeof edits === "string") return { ok: false, error: edits };
  const applied = applyEdits(spec, edits);
  if ("error" in applied) return { ok: false, error: applied.error };
  const next = applied.steps.at(-1) ?? spec;
  if (next.length > limit) {
    return { ok: false, error: `The edited spec would be ${next.length.toLocaleString("en")} characters; the limit is ${limit.toLocaleString("en")}. ${UNCHANGED}` };
  }
  const before = parse(spec), after = parse(next);
  const errors = newProblems(before.diagnostics, after.diagnostics);
  if (errors.length) {
    const more = errors.length > MAX_LISTED ? `\n…and ${errors.length - MAX_LISTED} more.` : "";
    return { ok: false, error: `The edited spec has errors the current one doesn't (line numbers are in the edited spec). ${UNCHANGED}\n${errors.slice(0, MAX_LISTED).map(lineOf).join("\n")}${more}` };
  }
  return {
    ok: true,
    steps: applied.steps,
    warnings: newProblems(before.diagnostics, after.diagnostics, "warning").map(lineOf),
    reset: changedState(before, after),
  };
}

