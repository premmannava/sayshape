/**
 * Scalar motion for the SayShape canvas renderer.
 *
 * Components share this clock instead of owning timers. Weak ownership means
 * old parsed screens are released automatically. A first render is already
 * at its real value; only subsequent changes animate.
 */
import { easeOut } from "./ghost";

interface Track { from: number; to: number; start: number; duration: number }

function sample(s: Track, at: number): number {
  if (s.duration <= 0) return s.to;
  const t = Math.max(0, Math.min(1, (at - s.start) / s.duration));
  return s.from + (s.to - s.from) * easeOut(t);
}

export class MotionValues {
  private nodes = new WeakMap<object, Map<string, Track>>();

  value(node: object, key: string, target: number, at: number, duration: number, enabled: boolean, frame: () => void): number {
    if (!Number.isFinite(target)) return 0;
    let values = this.nodes.get(node);
    if (!values) { values = new Map(); this.nodes.set(node, values); }
    const previous = values.get(key);
    if (!enabled || !Number.isFinite(at) || !Number.isFinite(duration) || duration <= 0) {
      values.set(key, { from: target, to: target, start: at, duration: 0 });
      return target;
    }
    if (!previous) {
      values.set(key, { from: target, to: target, start: at, duration });
      return target;
    }
    if (previous.to !== target) {
      const current = sample(previous, at);
      values.set(key, { from: current, to: target, start: at, duration });
      if (current !== target) frame();
      return current;
    }
    const current = sample(previous, at);
    if (current !== target && at < previous.start + previous.duration) frame();
    return current;
  }
}

/** The entrances a spec can ask for with enter=. */
export const ENTER_ROLES = ["fade", "rise", "scale"] as const;
export type EnterRole = (typeof ENTER_ROLES)[number];

/** How long an entrance takes. */
export const ENTER_MS = 520;
/** How long the plain fade-in of a new element (with no enter=) takes. */
export const APPEAR_MS = 240;
/** The wait between one child's entrance and the next under stagger=true. */
export const STAGGER_MS = 80;
/** Children past this many in one frame start with the last step, so a long list doesn't take seconds. */
export const MAX_STAGGER_STEPS = 10;
/** scale starts at this size of the element's own. */
export const ENTER_SCALE = 0.94;
/** How much of an element (in CSS pixels, or all of it when smaller) must be in sight before it enters. */
export const SIGHT_PX = 24;

/** Where an entrance is, for one frame: how opaque, how far down and how large. */
export interface EnterPose { alpha: number; dy: number; scale: number }

/** The pose of an entrance at progress p (0..1, before easing): rise moves up by `rise` pixels, scale grows from ENTER_SCALE. */
export function enterPose(role: EnterRole, p: number, rise: number): EnterPose {
  const e = easeOut(Math.max(0, Math.min(1, p)));
  return {
    alpha: e,
    dy: role === "rise" ? (1 - e) * rise : 0,
    scale: role === "scale" ? ENTER_SCALE + (1 - ENTER_SCALE) * e : 1,
  };
}

/**
 * When each element began something that plays once (its fade-in, its
 * entrance, a component's long-running motion), by element id and name.
 * Ids are the element's line and type, so these carry across re-parses and
 * streamed lines: an element already shown never plays again. A spec edit
 * that moves lines up or down moves these with them (remap).
 */
export class MotionStarts {
  private at = new Map<string, number>();

  get(id: string, name: string): number | undefined {
    return this.at.get(`${name}\u0000${id}`);
  }

  set(id: string, name: string, t: number): void {
    this.at.set(`${name}\u0000${id}`, t);
  }

  clear(): void {
    this.at.clear();
  }

  /**
   * Move every start along with its element's line after a spec edit: `line`
   * gives an old line's new number, or null when that line was changed or
   * removed (what it held is new, so it plays as new).
   */
  remap(line: (old: number) => number | null): void {
    const next = new Map<string, number>();
    for (const [key, t] of this.at) {
      const cut = key.indexOf("\u0000");
      const id = movedId(key.slice(cut + 1), line);
      if (id !== null) next.set(`${key.slice(0, cut)}\u0000${id}`, t);
    }
    this.at = next;
  }
}

/**
 * The most old-by-new cells lineShift compares in the changed middle of two specs (1000 lines
 * against 1000): past it, that middle counts as changed, as a whole new spec would.
 */
const MAX_DIFF_CELLS = 1_000_000;

/**
 * Where each line of an old spec is in a new one: a model's edits (lines inserted, replaced or
 * deleted, anywhere, several at once) leave the other lines as they were, shifted. The lines the
 * two share at the start and end are matched first; the unchanged lines between changed ones are
 * then matched in order (a longest common subsequence), so a line between two edits keeps its
 * element. In each run of changed lines, old and new lines in the same place (counted from either
 * end of the run) that are the same element at the same depth (input "Search" to input "Find") are
 * that element, edited: it keeps focus, the field being typed in and view state. Other changed
 * lines map to null. Lines count from 1.
 */
export function lineShift(before: string, after: string): (old: number) => number | null {
  if (before === after) return (n) => n;
  const a = before.split("\n"), b = after.split("\n");
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  const shift = b.length - a.length;
  const middle = matchLines(a.slice(head, a.length - tail), b.slice(head, b.length - tail));
  return (n) => {
    if (n <= head) return n;
    if (n > a.length - tail) return n + shift;
    const to = middle[n - head - 1];
    return to === undefined || to < 0 ? null : to + head + 1;
  };
}

/**
 * For each line of a, its index in b when it is unchanged (a longest common subsequence) or is
 * the same element edited in the same place within a run of changed lines (sameElement), else -1.
 */
function matchLines(a: readonly string[], b: readonly string[]): number[] {
  const out = unchangedLines(a, b);
  // Each run of changed lines: old a[i..k) against new b[j..nextJ), between unchanged lines or the ends.
  let i = 0, j = 0;
  for (let k = 0; k <= a.length; k++) {
    if (k < a.length && out[k]! < 0) continue;
    const nextJ = k < a.length ? out[k]! : b.length;
    let lo = 0;
    while (i + lo < k && j + lo < nextJ && sameElement(a[i + lo]!, b[j + lo]!)) out[i + lo] = j + lo++;
    for (let hi = 1; k - hi >= i + lo && nextJ - hi >= j + lo && sameElement(a[k - hi]!, b[nextJ - hi]!); hi++) out[k - hi] = nextJ - hi;
    i = k + 1;
    j = nextJ + 1;
  }
  return out;
}

/** The same element at the same depth: the same indentation and the same first word (input, table, card). */
function sameElement(x: string, y: string): boolean {
  const a = /^(\s*)(\S+)/.exec(x), b = /^(\s*)(\S+)/.exec(y);
  return a !== null && b !== null && a[1] === b[1] && a[2] === b[2];
}

/** For each line of a, its index in b when it is unchanged (a longest common subsequence), else -1. */
function unchangedLines(a: readonly string[], b: readonly string[]): number[] {
  const out = new Array<number>(a.length).fill(-1);
  const n = a.length, m = b.length;
  if (n === 0 || m === 0 || n * m > MAX_DIFF_CELLS) return out;
  // len[i * (m + 1) + j]: the longest common run of a[i..] and b[j..].
  const w = m + 1;
  const len = new Uint32Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      len[i * w + j] = a[i] === b[j] ? len[(i + 1) * w + j + 1]! + 1 : Math.max(len[(i + 1) * w + j]!, len[i * w + j + 1]!);
    }
  }
  for (let i = 0, j = 0; i < n && j < m; ) {
    if (a[i] === b[j]) out[i++] = j++;
    else if (len[(i + 1) * w + j]! >= len[i * w + j + 1]!) i++;
    else j++;
  }
  return out;
}

/**
 * An element id (`7:text`, a report part's `7.2:chart`, an each copy's
 * `7:check#3`) moved to its line in an edited spec, or null when its line
 * changed or went (`line` from lineShift). Ids without a line, like "root", stay.
 */
export function movedId(id: string, line: (old: number) => number | null): string | null {
  const m = /^(\d+)(?=[.:])/.exec(id);
  if (!m) return id;
  const to = line(Number(m[1]));
  return to === null ? null : `${to}${id.slice(m[1]!.length)}`;
}
