/**
 * Turns spec text into a tree of SayShapeNodes.
 *
 * The format is one element per line; indentation means "inside of":
 *
 *   state count=0
 *   card
 *     text "Clicked {count} times"
 *     button "Add one" on=inc:count
 *
 * The parser never throws. Problems become diagnostics with line numbers, and
 * the offending line (with anything nested under it) is skipped, so a model's
 * mistake costs one element, not the whole screen.
 */
import { actionExpressions, parseActions } from "./actions";
import { COMMON_PROPS, propsFor, universalProp, type ComponentDef, type PropDef } from "./component";
import { MAX_RULES, MAX_RULE_ACTIONS, MAX_RULE_INTERVAL, MIN_RULE_INTERVAL, RULE_OPS, SCREEN_STATE, type RuleDef } from "./behavior";
import { RULE_FUNCTIONS } from "./math";
import { dragAxis, readPaths } from "./drag-axis";
import { looksLikeData, parseData } from "./data";
import { currencyIn, isCurrency, type CurrencyCode } from "./currency";
import { bareExpression, checkSyntax, identifiers, moneyIn, namedItems, quotedTemplate, splitTemplate, wholeExpression, type ExpressionFunctions } from "./expr";
import { actionTargets } from "./actions";
import { loopNames } from "./each";
import { checkLets, MAX_LETS, readLet, visibleLets, type LetLine } from "./lets";
import { PATH } from "./paths";
import { literal } from "./actions";
import type { Registry } from "./registry";
import { expandPresets } from "./presets/report";
import { LOOK_DEFAULT, LOOK_EXTRA_PROPS, LOOK_PROPS, lookOptions, type Look, type LookExtra, type LookProp } from "./look";
import type { Diagnostic, SayShapeNode, Value } from "./types";

/**
 * How deeply elements may nest. Real screens use under ten levels; the limit
 * stops a runaway or hostile spec from overflowing the engine's recursive
 * layout and paint (which fail somewhere past 500 levels).
 */
export const MAX_DEPTH = 100;

/** How many `[` and `{` are still open at the end of a line, outside quotes. */
export function openBrackets(line: string, depth = 0): number {
  let quote = "";
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (quote) { if (c === "\\") i++; else if (c === quote) quote = ""; continue; }
    if (c === "'" || c === '"') quote = c;
    else if (c === "[" || c === "{") depth++;
    else if (c === "]" || c === "}") depth--;
  }
  return depth;
}

/**
 * The condition block, written as a line holding only if={…}. It isn't a
 * registered component: it never reaches layout, which replaces it with its
 * children when the condition holds (see shownChildren in layout.ts).
 */
export const IF_BLOCK: ComponentDef = {
  type: "if",
  category: "layout",
  description: "Shows the lines indented under it only while its condition is true.",
  props: {},
  children: "any",
  layout(box) {
    box.h = 0;
  },
};

/** Elements with no box of their own, whose children belong to the container around them. */
export const TRANSPARENT = new Set(["each", "if"]);

/** A type a spec may write: never one of the engine's own elements (Registry.internal). */
function defOf(type: string, registry: Registry): ComponentDef | undefined {
  return type === "if" ? IF_BLOCK : registry.has(type) ? registry.get(type) : undefined;
}

export interface ParseOptions {
  /** Ignore the last line if it has no trailing newline (it may still be streaming). */
  partial?: boolean;
  /**
   * Used with partial: a name read before its state line (layout first, data
   * last) isn't reported as unknown yet, since the line may still be on its
   * way. Without partial, or off (default), nothing changes.
   */
  deferUnknownNames?: boolean;
  /** Props given to the invisible root column. */
  rootProps?: Record<string, string>;
  /**
   * State the app supplies itself (sayshape.state.set), so reading it isn't
   * reported as an unknown name.
   */
  knownNames?: readonly string[];
  /**
   * Experimental, opt-in behavior: read `every`
   * rule lines and props that need it (a scene shape's drag=). Off, the
   * language and the result are exactly what they were.
   */
  behavior?: boolean;
  /**
   * Opt-in presets (src/presets/): `report` blocks are expanded into ordinary
   * elements before the spec is read, and the result says what they became.
   * Off (default), `report` is an unknown element, as it always was.
   */
  presets?: boolean;
  /**
   * With presets: the values of data the host supplies (sayshape.state.set),
   * so a report can name a table's columns and choose number formats from them.
   */
  presetValue?: (name: string) => unknown;
  /**
   * Read a look line (`look mood=bold type=editorial`, src/look.ts), which
   * chooses the look of the whole interface. Default true; false ignores
   * look lines with a warning, for hosts that keep their own look.
   */
  look?: boolean;
}

/** A spec's look line: the choices it made, and its line. */
export type LookLine = Look & { line: number };

/** A derive line's value: a name, its expression, and the names that expression reads. */
export interface DerivedDef {
  name: string;
  expr: string;
  line: number;
  /** Every name the expression reads (state, host data or other derived values). */
  reads: string[];
}

/** The most derived values one spec may declare. */
export const MAX_DERIVED = 200;

export interface ParseResult {
  root: SayShapeNode;
  state: Array<{ key: string; value: Value; line: number }>;
  /** Derived values that can be worked out: no duplicates, collisions or cycles. */
  derived: DerivedDef[];
  diagnostics: Diagnostic[];
  nodeCount: number;
  /** Number of complete lines consumed. */
  lines: number;
  /** Rules (`every 1s … do=…`) that can run. Present only when parsed with behavior on. */
  rules?: RuleDef[];
  /**
   * With presets on and a report in the spec: the spec as ordinary SayShape
   * (what the reports became), and the data names reports read. Line numbers
   * everywhere else in the result are the original spec's.
   */
  presets?: { expanded: string; reads: string[] };
  /** The look line's choices, when the spec has one that chose something (and look lines are on). */
  look?: LookLine;
}

interface LineTokens {
  type: string;
  text?: string;
  props: Record<string, string>;
  /** Props whose value was written in quotes: text, even when it looks like a number. */
  quoted: Set<string>;
  problems: string[];
}

/** Tokenize one element line: `type "text" key=value key="quoted" key={expr}`. */
export function tokenizeLine(body: string): LineTokens {
  // No prototype, so prop names like toString or __proto__ are plain keys, not inherited ones.
  const out: LineTokens = { type: "", props: Object.create(null) as Record<string, string>, quoted: new Set(), problems: [] };
  let i = 0;
  const n = body.length;
  const skipWs = () => { while (i < n && /\s/.test(body[i]!)) i++; };

  const readQuoted = (): string | null => {
    const q = body[i]!;
    let j = i + 1, s = "";
    while (j < n && body[j] !== q) {
      // \n is a line break; any other character after a backslash is itself.
      if (body[j] === "\\" && j + 1 < n) { j++; s += body[j] === "n" ? "\n" : body[j]; j++; continue; }
      s += body[j]; j++;
    }
    if (j >= n) return null;
    i = j + 1;
    return s;
  };

  /** A `{…}` expression or a `[…]` list, which may hold spaces, quotes and each other. */
  const readGroup = (): string | null => {
    let depth = 0, j = i, quote = "";
    for (; j < n; j++) {
      const c = body[j]!;
      if (quote) { if (c === "\\") j++; else if (c === quote) quote = ""; continue; }
      if (c === "'" || c === '"') quote = c;
      else if (c === "{" || c === "[") depth++;
      else if ((c === "}" || c === "]") && --depth === 0) break;
    }
    if (depth !== 0 || j >= n) return null;
    const s = body.slice(i, j + 1);
    i = j + 1;
    return s;
  };

  /** A bare value: runs to whitespace, but `{...}` inside it may contain spaces. */
  const readBare = (): string => {
    let s = "";
    while (i < n && !/\s/.test(body[i]!)) {
      if (body[i] === "{" || body[i] === "[") {
        const b = readGroup();
        if (b === null) { s += body.slice(i); i = n; break; }
        s += b;
      } else { s += body[i]; i++; }
    }
    return s;
  };

  skipWs();
  const m = /^[A-Za-z][\w-]*/.exec(body.slice(i));
  if (!m) { out.problems.push(`Expected an element name at the start of the line`); return out; }
  out.type = m[0];
  i += m[0].length;

  while (i < n) {
    skipWs();
    if (i >= n) break;
    const c = body[i]!;
    if (c === '"' || c === "'") {
      const s = readQuoted();
      if (s === null) { out.problems.push(`Unclosed quote`); break; }
      if (out.text === undefined) out.text = s;
      else out.problems.push(`Extra text "${s}" ignored; an element takes one quoted text`);
      continue;
    }
    const key = /^[A-Za-z_][\w-]*(?==)/.exec(body.slice(i));
    if (key) {
      i += key[0].length + 1;
      const start = i;
      let v: string | null;
      const quoted = body[i] === '"' || body[i] === "'";
      if (quoted) v = readQuoted();
      else if (body[i] === "{" || body[i] === "[") v = readGroup() ?? null;
      else v = readBare();
      if (v === null) {
        const what = body[start] === "[" ? `its "[" isn't closed with "]"` : body[start] === "{" ? `its "{" isn't closed with "}"` : "its quote isn't closed";
        out.problems.push(`Unclosed value for "${key[0]}": ${what} on this line`);
        break;
      }
      if (key[0] in out.props) out.problems.push(`"${key[0]}" is set twice; using the last one`);
      out.props[key[0]] = v;
      if (quoted) out.quoted.add(key[0]); else out.quoted.delete(key[0]);
      continue;
    }
    const word = readBare();
    out.problems.push(`Unexpected "${word}". Props look like name=value`);
  }
  return out;
}

/**
 * One state line: name=value pairs. A value that couldn't be read adds its
 * name to `skipped`, so the lines that use it aren't also told it doesn't
 * exist: the state line's own warning is the one to fix.
 */
function parseStateLine(body: string, line: number, diags: Diagnostic[], skipped: Set<string>): Array<{ key: string; value: Value; line: number }> {
  const t = tokenizeLine("state " + body);
  for (const p of t.problems) {
    diags.push({ line, severity: "warning", message: p });
    const unclosed = /^Unclosed value for "([^"]+)"/.exec(p);
    if (unclosed) skipped.add(unclosed[1]!);
  }
  if (t.text !== undefined) diags.push({ line, severity: "warning", message: `state lines take name=value pairs, not quoted text` });
  const out: Array<{ key: string; value: Value; line: number }> = [];
  for (const [key, raw] of Object.entries(t.props)) {
    if (looksLikeData(raw)) {
      const r = parseData(raw);
      if ("error" in r) {
        diags.push({ line, severity: "warning", message: `State "${key}" wasn't set: ${r.error}. Write lists like [1, 2] and records like {name: "Ada", age: 36}, on one line` });
        skipped.add(key);
        continue;
      }
      out.push({ key, value: r.value, line });
      continue;
    }
    if (wholeExpression(raw) !== null) diags.push({ line, severity: "warning", message: `Initial state "${key}" must be a plain value, list or record, not an expression` });
    // A quoted value is text: state zip="02139" keeps its leading zero, and code="56" stays "56".
    out.push({ key, value: t.quoted.has(key) ? raw : literal(raw), line });
  }
  return out;
}

/** Names nothing may be called: what expressions refuse to read, and state the engine sets. */
const RESERVED = new Set(["__proto__", "constructor", "prototype", "screen"]);


/**
 * A shape with drag=true (behavior on) whose x= and y= don't say what it
 * moves, or whose other axis reads a name the drag doesn't move, so it would
 * stay still with no sign of why (y={py + 0} next to x={px}).
 */
function dragProblems(props: Readonly<Record<string, string>>, fixed: ReadonlySet<string>): string[] {
  const x = dragAxis(props.x), y = dragAxis(props.y);
  if (!x && !y) return [`drag=true needs x= or y= to be a state name or item path, so it knows what to move: x={px} y={py}, or x={clamp(u, 40, 560)} to keep it between 40 and 560. Other formulas stay still`];
  const out: string[] = [];
  for (const [axis, target, other] of [["x", x, "y"], ["y", y, "x"]] as const) {
    if (target) continue;
    const expr = props[axis] === undefined ? null : wholeExpression(props[axis]!);
    if (expr === null) continue;
    const stray = readPaths(expr).find((p) => !fixed.has(p.split(".")[0]!) && p !== x?.path && p !== y?.path);
    if (stray) out.push(`${axis}={${expr}} reads ${stray}, which this drag doesn't move, so ${axis} stays still while ${other} moves. To drag it, write ${axis}={${stray}}, or ${axis}={clamp(${stray}, 0, 300)} to keep it in a range`);
  }
  return out;
}

const RULE_PROPS = new Set(["if", "do", "on"]);

/**
 * A rule line: `every 1s if={running} do=dec:left`. Problems that would make it
 * run wrongly (no interval, no do=, an action that isn't a state change, a
 * condition that doesn't parse) skip it; anything else keeps it.
 */
function parseRuleLine(body: string, line: number, diags: Diagnostic[]): RuleDef | null {
  const skip = (message: string): null => { diags.push({ line, severity: "error", message: `${message}. This rule was skipped` }); return null; };
  const m = /^every\s+(\d+(?:\.\d+)?|\.\d+)\s*(ms|s)(?=\s|$)(.*)$/.exec(body);
  if (!m) return skip("A rule starts with every and how often, like every 1s or every 250ms, then if={…} and do=…");
  const every = Number(m[1]) * (m[2] === "s" ? 1000 : 1);
  if (!(every > 0)) return skip("A rule's interval must be more than 0, like every 1s");
  const tok = tokenizeLine("every " + m[3]!);
  for (const p of tok.problems) diags.push({ line, severity: "warning", message: p });
  if (tok.text !== undefined) diags.push({ line, severity: "warning", message: `A rule takes no quoted text; it was ignored. Write every 1s if={…} do=…` });
  for (const name of Object.keys(tok.props)) {
    if (!RULE_PROPS.has(name)) diags.push({ line, severity: "warning", message: `A rule has no "${name}"; it was ignored. Rules take if={condition} and do=actions` });
  }
  // Models reach for on=, the action prop everywhere else: read it as do=, with nothing to fix.
  const src = tok.props.do ?? tok.props.on;
  if (src === undefined) return skip("A rule needs do= with what to change, like every 1s if={running} do=dec:left");
  const parsed = parseActions(src, RULE_FUNCTIONS);
  if ("error" in parsed) return skip(`In do=: ${parsed.error}`);
  const banned = parsed.actions.find((a) => !RULE_OPS.has(a.op));
  if (banned) return skip(`Rules only change state (inc, dec, toggle, set, add, remove, clear); ${banned.op} can't run on a timer. To tell the app something, put emit: on a button`);
  if (parsed.actions.length > MAX_RULE_ACTIONS) return skip(`A rule runs at most ${MAX_RULE_ACTIONS} actions; split it into two rules`);
  if (actionTargets(parsed.actions).includes(SCREEN_STATE)) return skip(`Rules can't change ${SCREEN_STATE}: that changes what's on screen with no press. Show things with an if= block instead`);
  let cond: string | undefined;
  if (tok.props.if !== undefined) {
    cond = bareExpression(tok.props.if);
    const err = checkSyntax(cond, RULE_FUNCTIONS);
    if (err) return skip(`In if=: ${err}`);
  }
  return {
    line,
    every: Math.min(MAX_RULE_INTERVAL, Math.max(MIN_RULE_INTERVAL, every)),
    ...(cond !== undefined ? { if: cond } : {}),
    do: src,
    actions: parsed.actions,
  };
}

/**
 * Checks on a spec's rules once every line is known: at most MAX_RULES; a
 * rule people can't stop (nothing on screen writes what its if= reads); a
 * rule that writes what a dialog binds (opening one moves focus with no press).
 */
function checkRules(rules: RuleDef[], controls: ReadonlySet<string>, dialogs: ReadonlySet<string>, diags: Diagnostic[]): RuleDef[] {
  for (const r of rules.slice(MAX_RULES)) diags.push({ line: r.line, severity: "warning", message: `A spec has at most ${MAX_RULES} rules, so this one was skipped. Put more actions in one rule's do=` });
  const kept = rules.slice(0, MAX_RULES);
  for (const r of kept) {
    const reads = r.if === undefined ? [] : identifiers(r.if, RULE_FUNCTIONS);
    if (!reads.some((n) => controls.has(n))) {
      diags.push({ line: r.line, severity: "warning", message: `Nothing on the screen can stop this rule, so it runs for as long as the screen is open. Add if={running} and a button "Pause" on=toggle:running` });
    }
    const opens = actionTargets(r.actions).filter((n) => dialogs.has(n));
    if (opens.length) {
      diags.push({ line: r.line, severity: "warning", message: `Rules can't open or close a dialog (${opens[0]} is a dialog's bind=), since that moves focus with no press, so that write is skipped. Show it with an if= block instead, like a callout` });
    }
  }
  return kept;
}

/** One derive line: name={expression} pairs. Problems skip the pair, not the line. */
function parseDeriveLine(body: string, line: number, diags: Diagnostic[]): DerivedDef[] {
  // A derived value is always an expression, so models often leave out the braces:
  // derive order=find(orders, 'id', picked). One such pair takes the rest of the line.
  const bare = /^([A-Za-z_]\w*)\s*=\s*(?!\{)(\S.*)$/.exec(body.trim());
  // A fixed value (derive b=5) still gets the advice to use state.
  if (bare && !RESERVED.has(bare[1]!) && (checkSyntax(bare[2]!.trim()) !== null || identifiers(bare[2]!.trim()).length > 0)) {
    const expr = bare[2]!.trim();
    const err = checkSyntax(expr);
    if (err === null) return [{ name: bare[1]!, expr, line, reads: identifiers(expr) }];
    // Not several name=value pairs: report the expression's own problem, not missing braces.
    if (!/\s[A-Za-z_]\w*=/.test(expr)) {
      diags.push({ line, severity: "warning", message: `derive ${bare[1]}: ${err}` });
      return [];
    }
  }
  const t = tokenizeLine("derive " + body);
  for (const p of t.problems) diags.push({ line, severity: "warning", message: p });
  if (t.text !== undefined) diags.push({ line, severity: "warning", message: `derive lines take name={expression} pairs, not quoted text, like derive total={price * qty}` });
  const out: DerivedDef[] = [];
  for (const [name, raw] of Object.entries(t.props)) {
    if (!/^[A-Za-z_]\w*$/.test(name) || RESERVED.has(name)) {
      diags.push({ line, severity: "warning", message: `"${name}" can't be a derived name. Use letters, digits and _, like derive total={…}` });
      continue;
    }
    const expr = wholeExpression(raw);
    if (expr === null) {
      diags.push({ line, severity: "warning", message: `derive ${name} needs an expression in braces, like derive ${name}={price * qty}. For a fixed starting value, use state ${name}=…` });
      continue;
    }
    const err = checkSyntax(expr);
    if (err) {
      diags.push({ line, severity: "warning", message: `derive ${name}: ${err}` });
      continue;
    }
    const text = quotedTemplate(expr);
    if (text !== null) diags.push({ line, severity: "warning", message: `derive ${name}: {"${text}"} is plain text, so its braces show as they are. Fill in values where the text is shown instead, in quotes without braces around them: value="${text}"` });
    out.push({ name, expr, line, reads: identifiers(expr) });
  }
  return out;
}

/**
 * Derived values that read themselves, directly or through others. Each is
 * reported with the loop it's in (total → tax → total) and left out.
 */
function findCycles(defs: readonly DerivedDef[], diags: Diagnostic[]): Set<string> {
  const byName = new Map(defs.map((d) => [d.name, d]));
  const cyclic = new Set<string>();
  const state = new Map<string, "visiting" | "done">();
  const path: string[] = [];
  const visit = (name: string): void => {
    const s = state.get(name);
    if (s === "done") return;
    if (s === "visiting") {
      const loop = [...path.slice(path.indexOf(name)), name];
      const fresh = loop.slice(0, -1).filter((n) => !cyclic.has(n));
      loop.slice(0, -1).forEach((n) => cyclic.add(n));
      if (fresh.length) {
        const first = byName.get(loop[0]!)!;
        diags.push({ line: first.line, severity: "warning", message: `derive ${loop[0]} depends on itself (${loop.join(" → ")}), so ${loop.length > 2 ? "none of these are" : "it isn't"} worked out. Compute each from state instead` });
      }
      return;
    }
    state.set(name, "visiting");
    path.push(name);
    for (const r of byName.get(name)!.reads) if (byName.has(r)) visit(r);
    path.pop();
    state.set(name, "done");
  };
  for (const d of defs) visit(d.name);
  return cyclic;
}

/** A state name or path written without braces, like pages or t.qty. */
const BARE_NAME = /^[A-Za-z_]\w*(\.[A-Za-z_]\w*)*$/;

/** Every expression a line reads, for checking which names it uses. */
function expressionsOf(text: string | undefined, props: Record<string, string>, defs: Record<string, PropDef>, fns?: ExpressionFunctions): string[] {
  const out: string[] = [];
  const template = (s: string) => { for (const p of splitTemplate(s)) if ("expr" in p) out.push(p.expr); };
  if (text !== undefined) template(text);
  for (const [name, raw] of Object.entries(props)) {
    const def = defs[name] ?? universalProp(name);
    if (!def) continue;
    const whole = wholeExpression(raw);
    if (def.type === "action") {
      const r = parseActions(raw, fns);
      if ("actions" in r) out.push(...actionExpressions(r.actions));
    } else if (def.type === "state") {
      if (PATH.test(raw)) out.push(raw);
    } else if (whole !== null) out.push(whole);
    else if (def.type === "condition" || def.type === "expression") out.push(raw);
    else if (def.type === "number" && BARE_NAME.test(raw)) out.push(raw);
    else if (raw.includes("{")) template(raw);
  }
  return out;
}

/**
 * enter= and stagger= where they can't play: on an element drawn by its
 * parent or one that only stands for others (each, if), or stagger= on an
 * element without children. Component props of the same name are its own.
 */
function motionProblems(type: string, props: Record<string, string>, def: ComponentDef): string[] {
  const out: string[] = [];
  for (const name of ["enter", "stagger"] as const) {
    if (!(name in props) || def.props[name]) continue;
    if (def.drawnByParent || def.noBox) out.push(`${name}= on a ${type} doesn't play, since its ${def.parents?.[0] ?? "parent"} draws it. Put ${name}= on the ${def.parents?.[0] ?? "parent"}`);
    else if (type === "each" || type === "if") out.push(`${name}= on ${type} doesn't play: ${type} has no look of its own. Put ${name}= on the element around it (stagger=true there brings its items in one after another), or on the lines inside`);
    else if (name === "stagger" && !def.children) out.push(`stagger= only works on an element with children, and "${type}" has none. Use enter= here, or put stagger=true on the element around it`);
  }
  return out;
}

/** What a line starting with "on" gets: there are no handler blocks; actions go on the element. */
export const ON_BLOCK_MESSAGE =
  `There are no "on" blocks. Put the action on the element that runs it: button "Choose" on=emit:choose:{item.name}. ` +
  `emit: sends the choice to the assistant, which answers it. To also change the screen, chain actions: on=set:chosen:{item.name};emit:choose:{item.name}`;

/**
 * What to write instead of a line of JavaScript (or another language), by its first word.
 * Models reach for code when a spec needs logic; each message names the SayShape way, so one
 * repair can fix it.
 */
const CODE_WORDS: Record<string, string> = {
  let: "SayShape has no variables. For a value worked out from state, write derive name={…} at the top level; for a value people change, write state name=value",
  const: "SayShape has no variables. For a value worked out from state, write derive name={…} at the top level; for a value people change, write state name=value",
  var: "SayShape has no variables. For a value worked out from state, write derive name={…} at the top level; for a value people change, write state name=value",
  function: "SayShape has no functions of your own. Work a value out with derive name={…}, using the built-in ones like sum(), filter() and find()",
  def: "SayShape has no functions of your own. Work a value out with derive name={…}, using the built-in ones like sum(), filter() and find()",
  return: "SayShape has no functions or return. Write the elements themselves, and work values out with derive name={…}",
  for: "To repeat elements, write each items=list as=x and indent the elements under it",
  foreach: "To repeat elements, write each items=list as=x and indent the elements under it",
  while: "To repeat elements, write each items=list as=x and indent the elements under it",
  else: "Write else on its own line with nothing after it, and indent the lines it shows under it. For another condition, write else if={…}",
  elif: "Write else if={…} on its own line, right after the if= block it follows",
  elseif: "Write else if={…} on its own line, right after the if= block it follows",
  switch: "Write a line holding only if={…} for each case, or else if={…} after the first",
  import: "SayShape can't run code or load modules. Write only SayShape lines: elements, state and derive",
  export: "SayShape can't run code or load modules. Write only SayShape lines: elements, state and derive",
  class: "SayShape can't run code. Write only SayShape lines: elements, state and derive",
  console: "SayShape can't run code. Write only SayShape lines: elements, state and derive",
  document: "SayShape can't run code. Write only SayShape lines: elements, state and derive",
  window: "SayShape can't run code. Write only SayShape lines: elements, state and derive",
};

/*
 * The two checks below run on whatever a model writes, so they must take time
 * in proportion to the line. They used to be single regexes,
 * /^[}\])](\s*[,;)\]}]*)?(\s*else\b.*)?$/ and
 * /^[A-Z][a-z]*\s+\w+(\s+\w+)+[\s\w,.:;'!?-]*$/, which give the same answers
 * but backtrack quadratically on a long line ("}" and 20,000 spaces took about
 * half a second). test/parser-linear.test.ts compares them on random lines.
 */

/** A line that only closes a block, as code would: "}", "});", "} else {"... */
function isClosingLine(body: string): boolean {
  if (!/^[}\])]/.test(body)) return false;
  // What's left after the closing brackets and punctuation may only be an else.
  return /^(?:\s*else\b.*)?$/.test(body.slice(1).replace(/^\s*[,;)\]}]*/, ""));
}

/** Prose: a capitalised word, then at least two more, with only word characters, spaces and sentence punctuation. */
function isSentence(body: string): boolean {
  return /^[A-Z][a-z]*\s+\w+\s+\w/.test(body) && /^[\s\w,.:;'!?-]*$/.test(body);
}

/** A SayShape message for a line that's code or prose rather than an element, or undefined. */
export function codeLineMessage(body: string): string | undefined {
  if (/^(\/\/|\/\*|\*\/|--\s)/.test(body)) return "Comments start with #, like # Totals";
  if (isClosingLine(body)) return "SayShape has no braces around blocks: the lines under an if= or each line are indented under it instead, and nothing closes it";
  const word = /^([A-Za-z_]\w*)/.exec(body)?.[1];
  if (word && Object.prototype.hasOwnProperty.call(CODE_WORDS, word)) return CODE_WORDS[word];
  // A sentence: a capitalised word, then more words, with no props or quoted text.
  if (isSentence(body)) {
    return "Only SayShape lines go in a spec. Leave explanations out, or start them with # as comments";
  }
  return undefined;
}

/** Why an element can't go in its container, with what does go there and, for common slips, what to do instead. */
function cantContain(parentName: string, parentType: string, type: string, accepts: ComponentDef["children"]): string {
  let msg = `${parentName} can't contain "${type}"`;
  if (Array.isArray(accepts)) msg += `; it holds ${accepts.join(", ")}`;
  return msg;
}

/** The warning for "${money(x)}": shown once on screen, but the spec should drop its own sign. */
function checkProp(name: string, raw: string, def: PropDef, line: number, diags: Diagnostic[], fns?: ExpressionFunctions): void {
  const warn = (message: string) => diags.push({ line, severity: "warning", message });
  const whole = wholeExpression(raw);
  if (whole !== null) {
    const err = checkSyntax(whole, fns);
    if (err) warn(`In ${name}: ${err}`);
    const text = err ? null : quotedTemplate(whole);
    if (text !== null) warn(`In ${name}: {"${text}"} is plain text, so its braces show as they are. To fill in values, put the text in quotes without braces around it: ${name}="${text}"`);
    return;
  }
  switch (def.type) {
    case "number":
      // A bare name (pages=pages) reads that value, like items=sales does; expressionsOf checks it exists.
      if (isNaN(Number(raw)) && !BARE_NAME.test(raw)) warn(`${name} should be a number or {expression}, got "${raw}"`);
      break;
    case "boolean":
      if (raw !== "true" && raw !== "false") warn(`${name} should be true or false, got "${raw}"`);
      break;
    case "enum":
      if (def.currency && isCurrency(raw.toUpperCase())) break;
      if (def.values && !def.values.includes(raw)) warn(`${name} should be one of ${def.values.join(", ")}${def.currency ? ", or a currency's code like EUR" : ""}; got "${raw}"`);
      break;
    case "condition":
    case "expression": {
      const err = checkSyntax(raw, fns);
      if (err) warn(`In ${name}: ${err}`);
      break;
    }
    case "action": {
      const r = parseActions(raw, fns);
      if ("error" in r) warn(r.error);
      break;
    }
    case "state":
      if (!PATH.test(raw)) warn(`${name} should be a state name or a path like t.done, got "${raw}"`);
      break;
    case "name":
      if (!/^[A-Za-z_]\w*$/.test(raw)) warn(`${name} should be a plain name (letters, digits and _), got "${raw}"`);
      break;
    case "names":
      if (!/^[A-Za-z_]\w*(,[A-Za-z_]\w*)*$/.test(raw)) warn(`${name} should be one or more plain names (letters, digits and _) separated by commas with no spaces, like ${name}=revenue,cost; got "${raw}"`);
      break;
    case "string":
      for (const part of splitTemplate(raw)) {
        if ("expr" in part) { const err = checkSyntax(part.expr, fns); if (err) warn(`In ${name}: ${err}`); }
      }
      break;
  }
}

/**
 * What the open elements around a line give its expressions (ComponentDef.provides):
 * the names they fill in, whether they fill in any name, and the nearest extra functions.
 */
function providedTo(stack: readonly SayShapeNode[], registry: Registry): { names: string[]; anyNames: boolean; functions?: ExpressionFunctions } {
  const names: string[] = [];
  let anyNames = false;
  let functions: ExpressionFunctions | undefined;
  for (const n of stack) {
    const p = registry.get(n.type)?.provides;
    if (!p) continue;
    if (p.names) names.push(...p.names);
    if (p.anyNames) anyNames = true;
    if (p.functions) functions = p.functions;
  }
  return functions ? { names, anyNames, functions } : { names, anyNames };
}

/**
 * What an element is called inside the elements open around a line
 * (ComponentDef.provides.renames), the nearest first: icon in a scene is the
 * scene's glyph. Only renames to a registered element count.
 */
function renamedIn(stack: readonly SayShapeNode[], indent: number, type: string, registry: Registry): string {
  for (let i = stack.length - 1; i > 0; i--) {
    const n = stack[i]!;
    if (n.indent >= indent) continue;
    const to = registry.get(n.type)?.provides?.renames;
    if (to && Object.hasOwn(to, type) && registry.get(to[type]!)) return to[type]!;
  }
  return type;
}

/** Warnings that change nothing on screen: the parser ignored a prop or some text (the messages below in parse()). */
const HARMLESS = /has no prop "|is a weight, not a style|doesn't take quoted text; it was ignored/;

/**
 * Whether a model should be asked to fix this problem before its interface is shown.
 * Every error does, and so does nearly every warning: a broken expression, a value
 * outside a prop's choices or a name nothing defines keeps the element but leaves part
 * of it wrong or empty, so a host that sends back only errors misses those.
 */
export function needsFix(d: Diagnostic): boolean {
  return d.severity === "error" || !HARMLESS.test(d.message);
}

export function parse(src: string, registry: Registry, opts: ParseOptions = {}): ParseResult {
  if (!opts.presets || !HAS_PRESET.test(src)) return parseSpec(src, registry, opts);
  if (opts.partial) {
    const cut = src.lastIndexOf("\n");
    src = cut < 0 ? "" : src.slice(0, cut + 1);
  }
  // What the spec itself declares, to name a report's columns from its data: read once without presets.
  const plain = parseSpec(src, registry, { ...opts, presets: false, partial: false });
  const values = new Map<string, unknown>(plain.state.map((s) => [s.key, s.value]));
  const names = new Set<string>([...values.keys(), ...plain.derived.map((d) => d.name), ...(opts.knownNames ?? [])]);
  const x = expandPresets(src, {
    value: (n) => (values.has(n) ? values.get(n) : opts.presetValue?.(n)),
    known: (n) => names.has(n) || opts.presetValue?.(n) !== undefined,
  });
  const result = parseSpec(x.text, registry, { ...opts, partial: false });
  // Back to the original spec's lines; elements a report made get ids of their own from the report line.
  const orig = (line: number) => x.lines[line - 1] ?? line;
  const walk = (n: SayShapeNode) => {
    if (n.id !== "root") {
      const part = x.part[n.line - 1] ?? 0;
      n.line = orig(n.line);
      n.id = part ? `${n.line}.${part}:${n.type}` : `${n.line}:${n.type}`;
    }
    n.children.forEach(walk);
  };
  walk(result.root);
  for (const st of result.state) st.line = orig(st.line);
  for (const d of result.derived) d.line = orig(d.line);
  for (const r of result.rules ?? []) r.line = orig(r.line);
  if (result.look) result.look.line = orig(result.look.line);
  const diagnostics = [...result.diagnostics.map((d) => ({ ...d, line: orig(d.line) })), ...x.diagnostics].sort((a, b) => a.line - b.line);
  return { ...result, diagnostics, lines: (src.match(/\n/g) ?? []).length, presets: { expanded: x.text, reads: x.reads } };
}

const HAS_PRESET = /^\s*report(\s|$)/m;

function parseSpec(src: string, registry: Registry, opts: ParseOptions = {}): ParseResult {
  if (opts.partial) {
    const cut = src.lastIndexOf("\n");
    src = cut < 0 ? "" : src.slice(0, cut + 1);
  }
  const root: SayShapeNode = { id: "root", type: "column", props: { ...(opts.rootProps ?? {}) }, children: [], line: 0, indent: -1 };
  const diagnostics: Diagnostic[] = [];
  const state: ParseResult["state"] = [];
  const stack: SayShapeNode[] = [root];
  let nodeCount = 0;
  let skipDeeperThan: number | null = null;
  let last: SayShapeNode | null = null;
  // A state line whose list or record was left open: the lines after it are probably the rest of it.
  let openState: { line: number; reported: boolean } | null = null;
  // The first "on" block, which carries the explanation; later ones point back to it.
  let onBlockLine: number | null = null;
  // The conditions of an if= line and the else if= lines after it, for an else that follows.
  const chains = new WeakMap<SayShapeNode, string[]>();
  let pendingChain: string[] | null = null;
  // State names whose value couldn't be read; their own line already says why.
  const skippedState = new Set<string>();
  // Names each line reads that it isn't inside the each for, checked once every each is known.
  const outsideUses: Array<{ line: number; names: string[] }> = [];
  const eaches: SayShapeNode[] = [];
  // State that bind= and actions write, so reading it before the first write isn't a mistake.
  const written = new Set<string>(opts.knownNames ?? []);
  // Where bind= and actions write, to report writes to derived names.
  const writes: Array<{ name: string; line: number }> = [];
  const derivedLines: DerivedDef[] = [];
  // A scene's let lines, checked for loops and reach once every line is known.
  const letLines: LetLine[] = [];
  /** Each block's let lines so far, so finding the lets a line sees never walks a block's other lines. */
  const letsOf = new WeakMap<SayShapeNode, SayShapeNode[]>();
  // Names extend() and map() give their items, checked against state and derived names once those are known.
  const itemUses: Array<{ line: number; names: Array<{ name: string; fn: string }> }> = [];
  // Behavior (opt-in): rules, what controls write (so a rule can be stopped), and what dialogs bind.
  const rules: RuleDef[] = [];
  const controls = new Set<string>();
  const dialogs = new Set<string>();
  // The look line (the first one), and the first element, which a look should come before.
  let look: LookLine | undefined;
  let lookLine: number | null = null;
  let firstElement: number | null = null;

  const lines = src.split("\n");
  if (lines.at(-1) === "") lines.pop();

  lines.forEach((raw, idx) => {
    const lineNo = idx + 1;
    const expanded = raw.replace(/\t/g, "  ");
    const body = expanded.trim();
    if (!body || body.startsWith("#")) return;
    const indent = expanded.length - expanded.trimStart().length;

    if (skipDeeperThan !== null) {
      if (indent > skipDeeperThan) return;
      skipDeeperThan = null;
    }

    if (opts.behavior && /^every(\s|$)/.test(body)) {
      // A rule belongs to the whole screen: indented, it's read as if at the top, except inside an each.
      if (indent > 0 && stack.some((n) => n.type === "each" && n.indent < indent)) {
        diagnostics.push({ line: lineNo, severity: "warning", message: `Rules can't go inside each: a rule belongs to the whole screen, not one item, so this one was skipped. Write it unindented, at the top` });
        return;
      }
      const rule = parseRuleLine(body, lineNo, diagnostics);
      if (rule) {
        rules.push(rule);
        for (const n of actionTargets(rule.actions)) { written.add(n); writes.push({ name: n, line: lineNo }); }
        const exprs = [...(rule.if === undefined ? [] : [rule.if]), ...actionExpressions(rule.actions)];
        const names = [...new Set(exprs.flatMap((e) => identifiers(e, RULE_FUNCTIONS)))];
        if (names.length) outsideUses.push({ line: lineNo, names });
      }
      return;
    }

    // A host's own element named look keeps its line.
    if (/^look(\s|$)/.test(body) && !registry.has("look")) {
      if (opts.look === false) {
        diagnostics.push({ line: lineNo, severity: "warning", message: `This app keeps its own look, so the look line was ignored. Leave it out` });
      } else if (indent > 0) {
        diagnostics.push({ line: lineNo, severity: "warning", message: `look goes at the top level, unindented, as the first line: it chooses the look of the whole interface, not one element. This one was ignored` });
      } else if (lookLine !== null) {
        diagnostics.push({ line: lineNo, severity: "warning", message: `The look was already chosen on line ${lookLine}, so this line was ignored. Put every choice on that one line, like look mood=bold shape=soft` });
      } else {
        lookLine = lineNo;
        if (firstElement !== null) diagnostics.push({ line: lineNo, severity: "warning", message: `look goes before the first element (line ${firstElement}), so the screen doesn't change its look while it draws. It still applies to the whole interface; move it to the top` });
        const chosen = parseLookLine(body.slice(4), lineNo, diagnostics);
        if (Object.keys(chosen).length) look = { ...chosen, line: lineNo };
      }
      return;
    }

    if (/^derive(\s|$)/.test(body)) {
      // A derived value belongs to the whole screen. Written indented, under an element, it's
      // simply read as if it were at the top (models often put it beside what shows it), except
      // inside an each, where it would be the same for every item, not one per item.
      if (indent > 0) {
        if (stack.some((n) => n.type === "each" && n.indent < indent)) {
          diagnostics.push({ line: lineNo, severity: "warning", message: `derive lines can't go inside each: a derived value is one for the whole screen, not one per item, so this one was skipped. Work it out in the text that shows it, like {item.price * item.qty}` });
          skipDeeperThan = indent;
          return;
        }
      }
      derivedLines.push(...parseDeriveLine(body.slice(6), lineNo, diagnostics));
      return;
    }

    if (/^state(\s|$)/.test(body)) {
      // State belongs to the whole screen wherever it's written, so an indented state line is read
      // as if it were at the top, with nothing to fix.
      state.push(...parseStateLine(body.slice(5), lineNo, diagnostics, skippedState));
      openState = openBrackets(body) > 0 ? { line: lineNo, reported: false } : null;
      return;
    }

    // Code that isn't a word: closing braces, other languages' comments, if (…) {.
    const early = /^([}\])]|\/\/|\/\*|\*\/|--\s)/.test(body) ? codeLineMessage(body) : /^if\s*\(/.test(body) ? "Write a line holding only if={…}, like if={count > 0}, and indent the lines it shows under it" : undefined;
    if (early && !openState) {
      diagnostics.push({ line: lineNo, severity: "error", message: `${early}. This line and anything under it were skipped` });
      skipDeeperThan = indent;
      return;
    }

    // JSX or code where an element should be, like {items.map(…)} or <list-item>.
    if (/^[{<]/.test(body) && !openState) {
      diagnostics.push({ line: lineNo, severity: "warning", message: `Lines start with an element name. SayShape has no JSX or code; to repeat elements for each item, use each items=list as=x and put the elements under it` });
      skipDeeperThan = indent;
      return;
    }

    // else and else if={…}: an if block shown when none of the conditions before it held.
    const elseLine = /^else(\s+if=(.*))?$/.exec(body);
    let line = body;
    if (elseLine && !openState) {
      let p = stack.length - 1;
      while (p > 0 && stack[p]!.indent >= indent) p--;
      const prev = stack[p]!.children.at(-1);
      const before = prev && prev.indent === indent ? chains.get(prev) : undefined;
      if (!before) {
        diagnostics.push({ line: lineNo, severity: "error", message: `else goes right after a line with if={…}, at the same indent, with the lines it shows indented under it. Nothing came before it, so it and the lines under it were skipped` });
        skipDeeperThan = indent;
        return;
      }
      const own = elseLine[2] === undefined ? undefined : wholeExpression(elseLine[2].trim()) ?? undefined;
      if (elseLine[2] !== undefined && own === undefined) {
        diagnostics.push({ line: lineNo, severity: "error", message: `else if needs a condition in braces, like else if={count > 3}. It and the lines under it were skipped` });
        skipDeeperThan = indent;
        return;
      }
      const cond = [...before.map((c) => `!(${c})`), ...(own === undefined ? [] : [`(${own})`])].join(" && ");
      line = `if if={${cond}}`;
      pendingChain = own === undefined ? null : [...before, own];
    }

    // A line holding only if={…} is a condition block for the lines under it.
    // Any other prop on a line of its own was meant for an element.
    const loneProp = elseLine ? null : /^([A-Za-z_][\w-]*)=/.exec(body);
    if (loneProp && !openState) {
      const block = tokenizeLine(`if ${body}`);
      if (loneProp[1] === "if" && !block.problems.length && block.text === undefined && Object.keys(block.props).join() === "if") {
        line = `if ${body}`;
      } else {
        const name = loneProp[1]!;
        if (name === "elif" || name === "elseif") {
          diagnostics.push({ line: lineNo, severity: "error", message: `${CODE_WORDS[name]}. This line and anything under it were skipped` });
          skipDeeperThan = indent;
          return;
        }
        diagnostics.push({ line: lineNo, severity: "warning", message: `A line can't start with ${name}=, so it was ignored. Put it on the element it's for, like list-item "Milk" ${name}=…` });
        return;
      }
    }

    const tok = tokenizeLine(line);
    if (!tok.type && openState) {
      if (!openState.reported) {
        openState.reported = true;
        diagnostics.push({ line: lineNo, severity: "warning", message: `This looks like more of the state value on line ${openState.line}, which was skipped. Write the whole value on line ${openState.line}, like state items=[{name: "A"}, {name: "B"}]` });
      }
      return;
    }
    openState = null;
    // An element that means something else inside an enclosing one (icon in a scene draws a glyph) becomes it, silently.
    const asWritten = tok.type;
    if (tok.type) tok.type = renamedIn(stack, indent, tok.type, registry);
    // Messages name the element as it was written (icon in a scene, not glyph).
    const shownType = asWritten && asWritten !== tok.type ? `${asWritten}" in a "${stack[stack.length - 1]?.type ?? "scene"}` : tok.type;
    // "on choose_a" blocks are a common guess at handling a press inside the spec. Say how it works
    // instead, once, without the knock-on messages about the rest of the line.
    if (tok.type === "on" && !defOf("on", registry)) {
      diagnostics.push({ line: lineNo, severity: "error", message: onBlockLine === null ? ON_BLOCK_MESSAGE : `Another "on" block, skipped; see line ${onBlockLine}` });
      onBlockLine ??= lineNo;
      skipDeeperThan = indent;
      return;
    }
    // let a={…} names a value inside a scene (when scenes are on); anywhere else it's still code.
    if (tok.type === "let" && registry.has("let")) {
      const inScene = stack.some((n) => n.type === "scene" && n.indent < indent);
      const got = !inScene ? { error: `${CODE_WORDS.let}. This line and anything under it were skipped` }
        : letLines.length >= MAX_LETS ? { error: `A spec has at most ${MAX_LETS} let lines, so this one was skipped. Work values out in fewer lets, or write the formula where it's used` }
        : readLet(tok, providedTo(stack, registry).functions);
      if ("error" in got) {
        diagnostics.push({ line: lineNo, severity: "error", message: got.error });
        skipDeeperThan = indent;
        return;
      }
      tok.props = Object.assign(Object.create(null) as Record<string, string>, { name: got.name, value: got.value });
      tok.quoted.clear();
    }
    // A line of code or prose: say what to write instead, without the tokenizer's complaints about it.
    const code = tok.type && !defOf(tok.type, registry) ? codeLineMessage(body) : undefined;
    if (code) {
      diagnostics.push({ line: lineNo, severity: "error", message: `${code}. This line and anything under it were skipped` });
      skipDeeperThan = indent;
      return;
    }
    for (const p of tok.problems) diagnostics.push({ line: lineNo, severity: "warning", message: p });
    if (!tok.type) { skipDeeperThan = indent; return; }

    const found = defOf(tok.type, registry);
    // Props of an opt-in feature that's off are left out, as if they didn't exist.
    const shownProps = found && propsFor(found.props, !!opts.behavior);
    const def = found && shownProps !== found.props ? { ...found, props: shownProps! } : found;
    if (!def) {
      diagnostics.push({ line: lineNo, severity: "error", message: `Unknown element "${tok.type}". It was skipped, along with anything inside it` });
      skipDeeperThan = indent;
      return;
    }

    if (last && indent > last.indent && !defOf(last.type, registry)?.children) {
      diagnostics.push({ line: lineNo, severity: "error", message: `"${tok.type}" is indented under "${last.type}" (line ${last.line}), which can't contain anything` });
      skipDeeperThan = indent;
      return;
    }
    while (stack.length > 1 && stack[stack.length - 1]!.indent >= indent) stack.pop();
    const parent = stack[stack.length - 1]!;
    // What the elements around this line give its expressions (a scene's t and math); nothing, unless one provides it.
    const provided = providedTo(stack, registry);
    const fns = provided.functions;
    // stack holds the root and every open container, so a new element sits at depth stack.length.
    if (stack.length > MAX_DEPTH) {
      diagnostics.push({ line: lineNo, severity: "error", message: `Nested too deeply (more than ${MAX_DEPTH} levels). This line and anything inside it were skipped; flatten the layout` });
      skipDeeperThan = indent;
      return;
    }
    // each is transparent: what's inside it is checked against the container around it.
    let owner = stack.length - 1;
    while (owner > 0 && TRANSPARENT.has(stack[owner]!.type)) owner--;
    const container = stack[owner]!;
    const parentDef = container === root ? registry.get("column") : registry.get(container.type);
    const accepts = parentDef?.children;
    const parentName = container === root ? "the top level" : `"${container.type}" (line ${container.line})`;
    const fits = TRANSPARENT.has(tok.type) ? !!accepts : !!accepts && (accepts === "any" || accepts.includes(tok.type));
    if (!fits) {
      diagnostics.push({ line: lineNo, severity: "error", message: cantContain(parentName, container.type, tok.type, accepts) });
      skipDeeperThan = indent;
      return;
    }
    if (def.parents && !def.parents.includes(container === root ? "root" : container.type)) {
      diagnostics.push({ line: lineNo, severity: "error", message: `"${tok.type}" only goes inside ${def.parents.join(" or ")}` });
      skipDeeperThan = indent;
      return;
    }
    if (def.unusable) {
      let why: string | undefined;
      try { why = def.unusable(tok.props, tok.text); } catch { why = undefined; }
      if (why) {
        diagnostics.push({ line: lineNo, severity: "error", message: `${why}. This line and anything under it were skipped` });
        skipDeeperThan = indent;
        return;
      }
    }
    if (def.text?.required && tok.text === undefined) {
      diagnostics.push({ line: lineNo, severity: "warning", message: `"${tok.type}" needs quoted text, like ${tok.type} "Label"` });
    }
    if (tok.text !== undefined && !def.text) {
      diagnostics.push({ line: lineNo, severity: "warning", message: `"${tok.type}" doesn't take quoted text; it was ignored` });
    }
    if (tok.text?.includes("{") && !def.text?.code) {
      for (const part of splitTemplate(tok.text)) {
        if ("expr" in part) {
          const err = checkSyntax(part.expr, fns);
          if (err) diagnostics.push({ line: lineNo, severity: "warning", message: `In text: ${err}` });
        }
      }
    }
    // style=semibold is a weight written as a style: use it as one rather than cost a retry.
    const styleDef = def.props.style, weightDef = def.props.weight;
    if (styleDef?.type === "enum" && weightDef?.type === "enum" && tok.props.style !== undefined && tok.props.weight === undefined
      && !styleDef.values?.includes(tok.props.style) && weightDef.values?.includes(tok.props.style)) {
      const w = tok.props.style;
      tok.props.weight = w;
      delete tok.props.style;
      diagnostics.push({ line: lineNo, severity: "warning", message: `${w} is a weight, not a style, so it was used as weight=${w}` });
    }
    for (const [name, rawValue] of Object.entries(tok.props)) {
      const pdef = def.props[name] ?? universalProp(name);
      if (!pdef) {
        const known = [...Object.keys(def.props).filter((n) => !def.props[n]!.optIn), ...Object.keys(COMMON_PROPS)];
        diagnostics.push({ line: lineNo, severity: "warning", message: `"${shownType}" has no prop "${name}". Known props: ${known.join(", ")}` });
        continue;
      }
      // A prop the element draws with itself (a scene's shake=) reads what it provides inside.
      const ownFns = def.provides?.ownProps?.includes(name) ? def.provides.functions ?? fns : fns;
      checkProp(name, rawValue, pdef, lineNo, diagnostics, ownFns);
    }
    for (const message of motionProblems(tok.type, tok.props, def)) diagnostics.push({ line: lineNo, severity: "warning", message });
    if ("tip" in tok.props && def.drawnByParent && !def.props.tip) {
      const parent = def.parents?.[0] ?? "its parent";
      diagnostics.push({ line: lineNo, severity: "warning", message: `tip= on a ${tok.type} isn't shown, since its ${parent} draws it. Put the tip on the ${parent}, or on a text or icon near it` });
    }
    for (const [name, pdef] of Object.entries(def.props)) {
      const exempt = pdef.unlessProp && pdef.unlessProp.values.includes(tok.props[pdef.unlessProp.name] ?? "");
      if (pdef.required && !exempt && !(name in tok.props)) diagnostics.push({ line: lineNo, severity: "warning", message: `"${shownType}" needs ${name}=` });
    }
    if (def.check) {
      // A component's own check must never stop parsing (rule 2).
      let found: string[] = [];
      try { found = def.check(tok.props, tok.text); } catch { found = []; }
      for (const message of found) diagnostics.push({ line: lineNo, severity: "warning", message });
    }
    if (tok.type === "if" && tok.props.if === undefined) {
      diagnostics.push({ line: lineNo, severity: "warning", message: `An if block needs a condition, like if={count > 0}; the lines under it always show` });
    }
    // Lets above this line, in its block and the ones around it (a scene's let a={…}).
    const lets = visibleLets(stack, letsOf);
    if (opts.behavior && def.props.drag?.needs && tok.props.drag !== undefined && tok.props.drag !== "false") {
      // Names that aren't state: the scene's own (t, PI), each's index and lets.
      const fixed = new Set<string>([...provided.names, ...lets.keys()]);
      for (const n of stack) if (n.type === "each" && n.props.index) fixed.add(n.props.index);
      for (const message of dragProblems(tok.props, fixed)) diagnostics.push({ line: lineNo, severity: "warning", message });
      for (const axis of ["x", "y"] as const) {
        const root = dragAxis(tok.props[axis])?.path.split(".")[0];
        if (root && lets.has(root)) diagnostics.push({ line: lineNo, severity: "warning", message: `${axis}= names the let ${root} (line ${lets.get(root)!.line}), which a drag can't move: it moves state. Drag a state value instead, like ${axis}={p${axis}} with state p${axis}=…` });
      }
    }
    if (tok.type === "each" && tok.props.as !== undefined && tok.props.as === tok.props.index) {
      diagnostics.push({ line: lineNo, severity: "warning", message: `each uses "${tok.props.as}" for both as= and index=; give them different names` });
    }

    const inScope = new Set<string>(provided.names);
    if (def.provides?.ownProps?.length) for (const n of def.provides.names ?? []) inScope.add(n);
    for (const n of stack) if (n.type === "each") for (const name of loopNames(n)) inScope.add(name);
    for (const name of lets.keys()) inScope.add(name);
    // An each's own items= and key= are read outside and inside it respectively; only check items=.
    const exprs = tok.type === "each"
      ? (tok.props.items === undefined ? [] : [bareExpression(tok.props.items)])
      : expressionsOf(def.text?.code ? undefined : tok.text, tok.props, def.props, fns);
    const names = [...new Set(exprs.flatMap((e) => identifiers(e, fns)))].filter((n) => !inScope.has(n));
    if (names.length && !provided.anyNames) outsideUses.push({ line: lineNo, names });
    const items = [...new Map(exprs.flatMap((e) => namedItems(e, fns)).map((n) => [n.name, n] as const)).values()];
    for (const { name, fn } of items) {
      if (inScope.has(name)) diagnostics.push({ line: lineNo, severity: "warning", message: `${fn}() names its item "${name}", which is already a loop variable here. Give the item another name` });
    }
    if (items.length) itemUses.push({ line: lineNo, names: items.filter((n) => !inScope.has(n.name)) });
    for (const [name, raw] of Object.entries(tok.props)) {
      const pdef = def.props[name] ?? universalProp(name);
      const wrote = (n: string) => { written.add(n); controls.add(n); if (!inScope.has(n)) writes.push({ name: n, line: lineNo }); };
      if (pdef?.type === "state" && PATH.test(raw)) wrote(raw.split(".")[0]!);
      if (pdef?.type === "action") {
        const r = parseActions(raw, fns);
        if ("actions" in r) {
          actionTargets(r.actions).forEach(wrote);
          // set:order:o stores the text "o", never the item o: a silent mistake models make.
          for (const a of r.actions) {
            if ((a.op === "set" || a.op === "add") && inScope.has(a.value)) {
              diagnostics.push({ line: lineNo, severity: "warning", message: `${a.op}:${a.key}:${a.value} stores the text "${a.value}". To store the item, write ${a.op}:${a.key}:{${a.value}}` });
            }
          }
        }
      }
    }

    const node: SayShapeNode = {
      id: `${lineNo}:${tok.type}`,
      type: tok.type,
      ...(tok.text !== undefined ? { text: tok.text } : {}),
      props: tok.props,
      ...(tok.quoted.size ? { quoted: [...tok.quoted] } : {}),
      children: [],
      line: lineNo,
      indent,
    };
    parent.children.push(node);
    if (tok.type === "let") { const own = letsOf.get(parent); if (own) own.push(node); else letsOf.set(parent, [node]); }
    last = node;
    // An else after this node needs the conditions so far: its own if=, or the chain it continues.
    if (elseLine) { if (pendingChain) chains.set(node, pendingChain); }
    else if (tok.props.if !== undefined) chains.set(node, [bareExpression(tok.props.if)]);
    pendingChain = null;
    nodeCount++;
    firstElement ??= lineNo;
    if (tok.type === "each") eaches.push(node);
    if (tok.type === "let") letLines.push({ node, parent, reads: exprs.flatMap((e) => identifiers(e, fns)), lets, scope: inScope });
    if (tok.type === "dialog" && tok.props.bind !== undefined) dialogs.add(tok.props.bind.split(".")[0]!);
    if (def.children) stack.push(node);
  });

  const derived = checkDerived(derivedLines, state, writes, diagnostics);
  // Derived names count as defined, even ones left out for a cycle (that's reported already).
  for (const d of derivedLines) if (d.reads.length) outsideUses.push({ line: d.line, names: d.reads });
  const defined = new Set([...state.map((s) => s.key), ...derivedLines.map((d) => d.name)]);
  for (const d of derivedLines) itemUses.push({ line: d.line, names: namedItems(d.expr) });
  for (const { line, names } of itemUses) {
    for (const { name, fn } of names) {
      if (defined.has(name) || ENGINE_STATE.includes(name)) {
        diagnostics.push({ line, severity: "warning", message: `${fn}() names its item "${name}", but "${name}" is already ${derivedLines.some((d) => d.name === name) ? "derived" : "state"}, so it would mean two things. Give the item another name, like '${name}_'` });
      }
    }
  }
  // A state value that couldn't be read is reported on its own line; saying again on every line that uses it hides that.
  const known = new Set([...defined, ...skippedState]);
  const uses = checkLets(letLines, new Set([...known, ...written, ...ENGINE_STATE]), outsideUses, diagnostics);
  nodeCount -= letLines.filter((l) => !l.parent.children.includes(l.node)).length;
  checkNames(uses, eaches, known, written, diagnostics, !!(opts.partial && opts.deferUnknownNames));
  // Stable sort keeps each line's diagnostics in the order they were found.
  const kept = opts.behavior ? checkRules(rules, controls, dialogs, diagnostics) : undefined;
  diagnostics.sort((a, b) => a.line - b.line);
  const currency = currencyIn(src);
  if (currency && currency !== "USD") {
    useCurrency(root, currency, registry);
    for (const d of derived) d.expr = moneyIn(d.expr, currency);
  }
  return { root, state, derived, diagnostics, nodeCount, lines: lines.length, ...(kept ? { rules: kept } : {}), ...(look ? { look } : {}) };
}

/** A spec that shows one currency, and not the dollar: its format=money and money(n) are in that one. */
function useCurrency(node: SayShapeNode, currency: CurrencyCode, registry: Registry): void {
  const inText = (raw: string) => (!raw.includes("money(") || !raw.includes("{") ? raw
    : splitTemplate(raw).map((part) => ("text" in part ? part.text : `{${moneyIn(part.expr, currency)}}`)).join(""));
  const def = registry.get(node.type);
  if (node.text !== undefined && !def?.text?.code) node.text = inText(node.text);
  for (const [name, raw] of Object.entries(node.props)) {
    node.props[name] = raw === "money" && def?.props[name]?.currency ? currency : inText(raw);
  }
  for (const c of node.children) useCurrency(c, currency, registry);
}

/** Words for what a look never sets, so a model reaching for one hears why. */
const NOT_LOOK = /^(colou?rs?|accent|background|bg|fg|foreground|font|fonts|family|face|size|sizes|radius|corners|spacing|padding|gap|palette|brand|theme|dark|light)$/i;

/**
 * A look line's props: one named option each. An unknown prop or option is
 * left out with a warning that lists what's there; the rest still apply.
 */
function parseLookLine(body: string, line: number, diags: Diagnostic[]): Look {
  const t = tokenizeLine("look " + body);
  const out: Record<string, string> = {};
  const known = LOOK_PROPS.join(", ");
  for (const m of t.problems) diags.push({ line, severity: "warning", message: `look: ${m}` });
  if (t.text !== undefined) diags.push({ line, severity: "warning", message: `look takes named choices, not quoted text, so "${t.text}" was ignored. Write look ${LOOK_PROPS.map((p) => `${p}=…`).join(" ")}` });
  for (const [name, raw] of Object.entries(t.props)) {
    const extra = (LOOK_EXTRA_PROPS as string[]).includes(name);
    if (!extra && !(LOOK_PROPS as string[]).includes(name)) {
      diags.push({ line, severity: "warning", message: NOT_LOOK.test(name)
        ? `look never sets colors, fonts or sizes (the app chooses those), so ${name}= was ignored. look takes ${known}`
        : `look has no "${name}", so it was ignored. look takes ${known}` });
      continue;
    }
    const prop = name as LookProp | LookExtra;
    const options = lookOptions(prop);
    const value = raw.trim();
    if (!options.includes(value)) {
      diags.push({ line, severity: "warning", message: /^[{#]|\d/.test(value)
        ? `look ${prop}= takes one of its names, never a value or an expression, so ${prop}=${value} was ignored. Use one of: ${options.join(", ")}`
        : `look ${prop}=${value} isn't one of its choices, so it was ignored. Use one of: ${options.join(", ")}` });
      continue;
    }
    if (value !== LOOK_DEFAULT) out[prop] = value;
  }
  return out as Look;
}

/**
 * The derived values a spec can use: the first of each name, not a state
 * name, at most MAX_DERIVED, and not part of a cycle. Writes to them through
 * bind= or actions are reported.
 */
function checkDerived(lines: DerivedDef[], state: ParseResult["state"], writes: Array<{ name: string; line: number }>, diags: Diagnostic[]): DerivedDef[] {
  const stateKeys = new Set(state.map((s) => s.key));
  const kept: DerivedDef[] = [];
  const seen = new Map<string, number>();
  for (const d of lines) {
    const first = seen.get(d.name);
    if (first !== undefined) {
      diags.push({ line: d.line, severity: "warning", message: `${d.name} is already derived on line ${first}, so this one is ignored. Give it another name` });
      continue;
    }
    if (stateKeys.has(d.name)) {
      const at = state.find((s) => s.key === d.name)!.line;
      diags.push({ line: d.line, severity: "warning", message: `${d.name} is already state (line ${at}), so derive ${d.name} is ignored. A name is either state or derived; rename one` });
      continue;
    }
    if (kept.length >= MAX_DERIVED) {
      diags.push({ line: d.line, severity: "warning", message: `A spec can derive at most ${MAX_DERIVED} values, so derive ${d.name} is ignored` });
      continue;
    }
    seen.set(d.name, d.line);
    kept.push(d);
  }
  const cyclic = findCycles(kept, diags);
  const usable = kept.filter((d) => !cyclic.has(d.name));
  const lineOf = new Map(kept.map((d) => [d.name, d.line]));
  for (const w of writes) {
    const at = lineOf.get(w.name);
    if (at !== undefined) diags.push({ line: w.line, severity: "warning", message: `${w.name} is derived (line ${at}), so bind= and actions can't change it. Change the state it's computed from instead` });
  }
  return usable;
}

/** State the engine sets itself: the visible screen's name. */
const ENGINE_STATE = ["screen"];

/**
 * Warn about names a line reads that nothing defines, slips that would
 * otherwise just show a dash: a loop variable outside its each, or a word
 * meant as text but left unquoted ({done ? Yes : No}).
 */
function checkNames(uses: Array<{ line: number; names: string[] }>, eaches: SayShapeNode[], stateKeys: Set<string>, written: Set<string>, diags: Diagnostic[], deferUnknown = false): void {
  const defined = new Map<string, { each: SayShapeNode; prop: string }>();
  for (const e of eaches) {
    const as = e.props.as ?? "item";
    if (!defined.has(as)) defined.set(as, { each: e, prop: e.props.as ? `as=${as}` : `as=item, the default` });
    if (e.props.index && !defined.has(e.props.index)) defined.set(e.props.index, { each: e, prop: `index=${e.props.index}` });
  }
  for (const { line, names } of uses) {
    for (const name of names) {
      if (stateKeys.has(name) || ENGINE_STATE.includes(name)) continue;
      const d = defined.get(name);
      // Writing t.done outside its each doesn't make t exist there, so loop variables are checked first.
      if (!d && written.has(name)) continue;
      // Layout first: the state line may still be streaming in; the last parse reports it.
      if (!d && deferUnknown) continue;
      diags.push(d
        ? { line, severity: "warning", message: `"${name}" only exists inside the each on line ${d.each.line} (${d.prop}). Indent this line under it, or use a state name` }
        : { line, severity: "warning", message: `"${name}" isn't state or a loop variable, so it shows as nothing. To show it as text, quote it: '${name}'. To use state, declare it: state ${name}=…` });
    }
  }
}
