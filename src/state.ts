import { isList, makeList, toData } from "./data";
import { collectDataNotes, evaluate, type Scope } from "./expr";
import type { Value } from "./types";

/**
 * A row taken out of a list for a "what if" (a chart block's Take out): the
 * screen is drawn as if it weren't there, but the list keeps it. Rows are
 * the list's own records, found by identity, so one a form adds is never out.
 */
export interface LeftOut { list: string; row: Value; name: string }

/**
 * Read through a scope, a name prefixed with this gives its actual value,
 * every row in, while anything is left out (and undefined otherwise, or for
 * a name nothing left out changes). `#` can't be written in a spec's names.
 */
export const ACTUAL = "#actual:";

/**
 * The scope with every row in: what actions, emit: and lists of rows read,
 * so writes and what's sent to the app never lose a row that's only left out.
 */
export function actualScope(scope: Scope): Scope {
  return (name) => {
    const v = scope(ACTUAL + name);
    return v === undefined ? scope(name) : v;
  };
}

/** A derived value as the store needs it: see DerivedDef in parser.ts. */
export interface Derivation {
  name: string;
  expr: string;
  line: number;
  reads: readonly string[];
}

/** Thrown when something tries to set a derived name. */
export class DerivedWriteError extends Error {
  constructor(readonly key: string, line: number) {
    super(`Can't set ${key}: it's derived (derive ${key} on line ${line}) and changes only when what it's computed from changes`);
    this.name = "DerivedWriteError";
  }
}

type Listener = (key: string, value: Value) => void;

/**
 * Holds the values that `{expressions}`, `bind=` and actions read and write,
 * and the derived values worked out from them.
 *
 * Derived values (derive total={…}) are read like state but never stored or
 * written. Each is worked out the first time it's read and kept until a
 * value it reads changes: setting a state value forgets the derived values
 * that depend on it, directly or through other derived values, and nothing
 * else. One that can't be worked out is undefined (shown as —), never an
 * older result, and is reported once through onDerivedError.
 */
export class Store {
  private values = new Map<string, Value>();
  private listeners = new Set<Listener>();
  /** The last starting value each state line declared, to notice when a spec changes it. */
  private declared = new Map<string, string>();
  private derived = new Map<string, Derivation>();
  /** Worked-out derived values; undefined means it failed. Absent means not worked out yet. */
  private computed = new Map<string, Value | undefined>();
  /** What working out each derived value noted about its data (values a total skipped), kept with the value. */
  private notes = new Map<string, string[]>();
  /** For each name, the derived values that read it directly. */
  private readers = new Map<string, Set<string>>();
  /** Derived values being worked out right now, to stop a loop the parser didn't catch. */
  private working = new Set<string>();
  /** Rows left out for a what if, in the order they were taken out. */
  private out: LeftOut[] = [];
  /** Each list as drawn while rows are out of it, kept while the list and what's out stay the same. */
  private shown = new Map<string, { from: Value; to: Value }>();
  /** Told when a derived value can't be worked out. */
  onDerivedError: ((d: Derivation, error: string) => void) | null = null;

  /**
   * A state value, or a derived value worked out now: the actual ones, with
   * every row in. What the screen draws, with rows left out, is read through scope.
   */
  get(key: string): Value | undefined {
    if (!this.derived.has(key)) return this.values.get(key);
    return this.out.length ? this.actualDerived(key) : this.derivedValue(key);
  }

  /** The rows left out for a what if. */
  leftOut(): readonly LeftOut[] {
    return this.out;
  }

  /**
   * Leave a row of a list in state out of what the screen draws, never out of
   * the list. False when the list isn't state or doesn't hold that row.
   */
  leaveOut(list: string, row: Value, name: string): boolean {
    const v = this.values.get(list);
    if (!isList(v) || !v.includes(row) || this.out.some((o) => o.list === list && o.row === row)) return false;
    this.out = [...this.out, { list, row, name }];
    this.whatIfChanged(list);
    return true;
  }

  /** Put every row left out back. */
  putBack(): void {
    const lists = new Set(this.out.map((o) => o.list));
    this.out = [];
    for (const l of lists) this.whatIfChanged(l);
  }

  private whatIfChanged(list: string): void {
    this.shown.delete(list);
    this.stale(list);
  }

  /** A state value as the screen draws it: a list without the rows left out of it. */
  private seen(key: string): Value | undefined {
    const v = this.values.get(key);
    if (!this.out.length || !isList(v)) return v;
    const gone = this.out.filter((o) => o.list === key);
    if (!gone.length) return v;
    const kept = this.shown.get(key);
    if (kept && kept.from === v) return kept.to;
    const to = makeList(v.filter((r) => !gone.some((o) => o.row === r)));
    this.shown.set(key, { from: v, to });
    return to;
  }

  /** A name's actual value for ACTUAL reads: only while rows are out, and only state and derived names. */
  private actual(name: string): Value | undefined {
    if (!this.out.length) return undefined;
    if (this.derived.has(name)) return this.actualDerived(name);
    return this.values.get(name);
  }

  /** A derived value worked out with every row in. Not kept: it's only read by actions while something is out. */
  private actualDerived(name: string): Value | undefined {
    const d = this.derived.get(name)!;
    const key = ACTUAL + name;
    if (this.working.has(key)) return undefined;
    this.working.add(key);
    try {
      const r = evaluate(d.expr, actualScope(this.scope));
      return r.ok ? r.value : undefined;
    } finally {
      this.working.delete(key);
    }
  }

  /** Every state value (not derived ones), for finding where an item lives. */
  entries(): IterableIterator<[string, Value]> {
    return this.values.entries();
  }

  /** Whether a state value is set (derived values aren't state). */
  has(key: string): boolean {
    return this.values.has(key);
  }

  isDerived(key: string): boolean {
    return this.derived.has(key);
  }

  /** The derive line a name comes from, if it's derived. */
  derivation(key: string): Derivation | undefined {
    return this.derived.get(key);
  }

  /** Replace the derived values (from a parsed spec). Everything is worked out afresh. */
  derive(defs: readonly Derivation[]): void {
    this.derived = new Map(defs.map((d) => [d.name, d]));
    this.computed.clear();
    this.notes.clear();
    this.readers.clear();
    for (const d of defs) {
      for (const r of d.reads) {
        let set = this.readers.get(r);
        if (!set) this.readers.set(r, (set = new Set()));
        set.add(d.name);
      }
    }
  }

  /** Every derived value, worked out now, for tools and tests. */
  /** Notes about data from the derived values worked out so far, on their derive lines. */
  derivedNotes(): Array<{ line: number; message: string }> {
    return [...this.notes].flatMap(([name, notes]) => {
      const d = this.derived.get(name);
      return d && this.computed.has(name) ? notes.map((message) => ({ line: d.line, message })) : [];
    });
  }

  /** As the screen shows them: worked out without any rows left out. */
  derivedSnapshot(): Record<string, Value | undefined> {
    return Object.fromEntries([...this.derived.keys()].map((k) => [k, this.derivedValue(k)]));
  }

  private derivedValue(name: string): Value | undefined {
    if (this.computed.has(name)) return this.computed.get(name);
    const d = this.derived.get(name)!;
    if (this.working.has(name)) return undefined;
    this.working.add(name);
    const { value: r, notes } = collectDataNotes(() => evaluate(d.expr, this.scope), false);
    this.working.delete(name);
    const value = r.ok ? r.value : undefined;
    this.computed.set(name, value);
    if (notes.length) this.notes.set(name, notes);
    else this.notes.delete(name);
    if (!r.ok) this.onDerivedError?.(d, r.error);
    return value;
  }

  /** Forget the derived values that read a name, and the ones that read those. */
  private stale(name: string): void {
    const queue = [name];
    const seen = new Set<string>();
    while (queue.length) {
      const n = queue.pop()!;
      for (const d of this.readers.get(n) ?? []) {
        if (seen.has(d)) continue;
        seen.add(d);
        this.computed.delete(d);
        this.notes.delete(d);
        queue.push(d);
      }
    }
  }

  /**
   * Change a value. Lists and records are copied into plain, frozen SayShape data,
   * so they can be passed straight from an app (`sayshape.state.set("rows", rows)`).
   * Throws a DataError explaining the problem for values that can't be data,
   * such as functions, class instances or cycles.
   */
  set(key: string, value: Value): void {
    const d = this.derived.get(key);
    if (d) throw new DerivedWriteError(key, d.line);
    value = toData(value);
    if (this.values.get(key) === value) return;
    this.values.set(key, value);
    // A row left out that the list no longer holds is forgotten, so the screen never claims what isn't so.
    const held = isList(value) ? value : null;
    if (this.out.some((o) => o.list === key && !held?.includes(o.row))) this.out = this.out.filter((o) => o.list !== key || held?.includes(o.row));
    this.shown.delete(key);
    this.stale(key);
    for (const l of this.listeners) l(key, value);
  }

  /**
   * Apply a `state` line's starting value. A value the user has changed is
   * kept while the spec re-parses (streaming, small edits), but when the
   * spec now declares something different (a model refined the screen with
   * new data), the new declaration wins.
   */
  declare(key: string, value: Value): void {
    const declared = JSON.stringify(value);
    const before = this.declared.get(key);
    this.declared.set(key, declared);
    // Set by the app or an action, never declared: the app's data wins.
    if (this.values.has(key) && before === undefined) return;
    if (this.values.has(key) && before === declared) return;
    this.set(key, value);
  }

  clear(): void {
    this.out = [];
    this.shown.clear();
    this.values.clear();
    this.declared.clear();
    this.computed.clear();
    this.notes.clear();
  }

  snapshot(): Record<string, Value> {
    return Object.fromEntries(this.values);
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /**
   * The scope expressions draw the screen with: lists without the rows left
   * out of them, and derived values worked out from those. ACTUAL names reach
   * the actual values (actualScope).
   */
  readonly scope = (name: string): Value | undefined => {
    if (name.startsWith(ACTUAL)) return this.actual(name.slice(ACTUAL.length));
    return this.derived.has(name) ? this.derivedValue(name) : this.seen(name);
  };
}
