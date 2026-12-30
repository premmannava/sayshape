/**
 * Generates the language guide a model needs to write SayShape specs, straight
 * from the component registry. Because it's generated, the model's view of
 * the language can never drift from what the engine actually supports.
 *
 * The guide starts with a one-line index of every element and then gives each
 * one's details and example, so it can later be split (index in the prompt,
 * details on request) without being rewritten.
 *
 * Two modes, both generated from the same ComponentDefs:
 * - full (the default): every element with its props explained and its example.
 * - compact: the same facts (names, props, types, enum values, what's
 *   required, where elements may go, the rules) in one line per element, with
 *   fewer worked examples. Smaller prompts; whether they generate as well is a
 *   question for `npm run eval -- --guide full,compact`, not an assumption.
 *
 * A profile limits the elements the model is told about (see profiles.ts).
 * Every example shown is checked by parsing it against those elements, so the
 * guide never shows the model something it can't use.
 */
import { ACTION_OPS, ACTION_SYNTAX } from "./actions";
import { CATEGORIES, COMMON_PROPS, MOTION_PROPS, PICTURE_PROPS, propsFor, type ComponentDef, type PropDef } from "./component";
import { EXPRESSION_FUNCTIONS } from "./expr";
import { parse } from "./parser";
import { resolveProfile, type ComponentProfile } from "./profiles";
import { Registry } from "./registry";
import { reportGuide } from "./presets/report";
import { lookGuide } from "./look";
import { BACKDROP_OPTIONS, PALETTE_OPTIONS } from "./palettes";
import { designSyntax } from "./components/design/guide";
import { infographicSyntax } from "./components/infographic/guide";
import { FORMAT_NAMES } from "./components/card-format";
import { assembleGuide } from "./capabilities";

/** What a model answers, alone, when the report guide (mode "report") can't show what was asked. */
export const REPORT_FALLBACK = "FULL";

/** An emit: action the host app listens for. */
export interface AppAction {
  /** The emit name, e.g. add_to_cart. */
  name: string;
  /** What the value should be, e.g. "the product id". Leave out if the action takes none. */
  value?: string;
  /** When to use it. */
  description: string;
}

export interface GuideOptions {
  /**
   * Hosts images may load from: pass the same list as the engine's imageHosts.
   * With none, the model is told to use images only with URLs it was given.
   */
  imageHosts?: readonly string[];
  /** The emit: actions the app understands, so the model uses the right names. */
  actions?: readonly AppAction[];
  /**
   * Include each element's own example. Default true in full mode (as
   * before), false in compact mode, where they're most of the size.
   */
  examples?: boolean;
  /** Extra instructions from the app, such as its domain, audience or tone. */
  notes?: string;
  /**
   * "full" (default), "compact", or "report": only the report preset (data
   * answers: figures, charts, a table and filters, see src/presets/report.ts),
   * with the word to answer when a request needs more (REPORT_FALLBACK). The
   * engine must have presets on to draw what it writes.
   */
  mode?: GuideMode;
  /**
   * Which elements the model is told about: a profile name ("forms",
   * "lists", "shop", "dashboard"), a list of element names, or a
   * ComponentProfile. Default: every registered element. Dependencies (a tab
   * needs tabs) are added; see profiles.ts.
   */
  profile?: string | ComponentProfile | readonly string[];
  /**
   * The larger worked examples, by name: todo, form, signup, cart, orders, booking, equipment, calculator, shopping.
   * true or left out = the mode's default (full: todo, cart, orders and
   * booking, exactly as before, or if a profile rules all of them out, the
   * first of COMPACT_EXAMPLE_ORDER it can build; compact: the first of COMPACT_EXAMPLE_ORDER
   * that the exposed elements can build); false = none. An example that uses
   * an element outside the profile is always left out. This is separate from
   * examples, which only covers each element's own short example.
   */
  workedExamples?: boolean | readonly WorkedExampleName[];
  /**
   * Experimental behavior: explain `every` rules,
   * and a scene shape's drag=. Pass the same as the engine's behavior option.
   * Off (default), the guide is exactly what it was.
   */
  behavior?: boolean;
  /**
   * Tell the model to write the layout first and state last, with long lists
   * at the very end, so the screen draws while the spec streams in (pair it
   * with the engine's streamPlaceholders). Off (default), the guide is exactly
   * what it was.
   */
  layoutFirst?: boolean;
  /**
   * Explain the look line (`look mood=bold type=editorial`, src/look.ts),
   * for apps whose engine reads it (the engine's look option, on by
   * default). Off (default), the guide is exactly what it was.
   */
  look?: boolean;
  /**
   * Explain entrance motion (enter=fade|rise|scale and stagger=true on any
   * element, MOTION_PROPS), for apps that let it play. Off (default), the
   * guide is exactly what it was; the parser accepts the props either way.
   */
  motion?: boolean;
  /**
   * Explain what an image can be besides a picture (PICTURE_PROPS: shape=,
   * zoom=, and elements indented under it, laid over it on a scrim the engine
   * makes readable). Off (default), the guide is exactly what it was; the
   * parser accepts them either way.
   */
  pictures?: boolean;
  /**
   * Explain the larger sizes (scale= on text and chart, bars= on bar charts),
   * for posters, menus, wall screens and requests for bigger. Off (default),
   * the guide is exactly what it was; the parser accepts them either way.
   */
  scale?: boolean;
  /**
   * Opt-in: how to write finished pieces people look at (a business card, a poster,
   * a menu, an invitation) with the design element, and the choices for pieces built
   * by hand: look palette= and backdrop=, image wash=, card format= and qr. Turns on
   * the "design" capability too. Off (default), the guide is
   * exactly what it was; the parser accepts them either way.
   */
  design?: boolean;
  /**
   * Opt-in (src/capabilities.ts): build the guide for just these building blocks
   * (capabilities such as "forms" or "calculations", element names, or both)
   * instead of every element. See assembleGuide and docs/capabilities.md. Left
   * out (default), the guide is exactly what it was.
   */
  capabilities?: readonly string[];
  /**
   * The engine draws the report preset (its presets option): capability guides
   * and the map offer "report" only then. Doesn't change the other modes.
   */
  presets?: boolean;
}

/** What the guide says about pictures (GuideOptions.pictures), from PICTURE_PROPS. */
export function picturesGuide(mode: "full" | "compact"): string {
  if (mode === "compact") {
    return `PICTURES (optional): image takes shape=${PICTURE_PROPS.shape!.values!.join("|")} and zoom=slow; indent elements under an image to lay them over it (a banner: image, then text and a button under it). The app darkens the picture so the words read. Never colors or overlays.`;
  }
  return `PICTURES (optional, on image)
${Object.entries(PICTURE_PROPS).map(([n, d]) => propLine(n, d)).join("\n")}
- Indent elements under an image to lay them over it: image "Mountain lake at dawn" src=... ratio=16:9, then text style=title and a button under it. The picture is at least as tall as its ratio and grows to hold them. A caption is not shown on such an image: put the words in a text line over it.
- The app darkens the picture so the words stay readable on any photo, and draws them light. Never choose colors, overlays or shades.`;
}

/** What the guide says about larger text and charts (GuideOptions.scale): the same in both modes. */
export function scaleGuide(mode: "full" | "compact"): string {
  const text = "scale=lg|xl|full on text and chart makes it larger (labels grow too): for a poster, a menu, a wall screen, or when asked for bigger. bars=thin|thick on bar charts when asked. Otherwise leave both out. Never pixel sizes. row split=1:2 sets uneven widths, one part per child, like a narrow side column.";
  return mode === "compact" ? `SIZE (optional): ${text}` : `SIZE (optional)\n- ${text}`;
}

/** What the guide says about pieces made to be looked at (GuideOptions.design). */
export function designGuide(mode: "full" | "compact" = "compact"): string {
  const names = (o: object) => Object.keys(o).join("|");
  const lines = [
    `look also takes palette=${names(PALETTE_OPTIONS)}, a color set, and backdrop=${names(BACKDROP_OPTIONS)}, a gradient behind the whole page. Only for a menu, poster, invitation, card, landing page or when asked; never on a working screen.`,
    `image … wash=light lays dark words over a faded photo: put a whole menu inside one image. wash=dark (usual) is light words over a darkened one.`,
    `card format=${FORMAT_NAMES.join("|")} keeps that shape; also on an image with elements over it. A spacer inside pushes what follows to the bottom.`,
    `qr "https://…" label="Scan for our menu": only an address they gave.`,
  ];
  return `${designSyntax()}${mode === "full" ? `\n\n${infographicSyntax()}` : ""}

PIECES OF YOUR OWN (optional, when no design size fits)\n${lines.map((l) => `- ${l}`).join("\n")}`;
}

/** What the guide says about entrance motion (GuideOptions.motion), from MOTION_PROPS. */
export function motionGuide(mode: "full" | "compact"): string {
  const roles = (MOTION_PROPS.enter!.values ?? []).join("|");
  if (mode === "compact") {
    return `MOTION (optional, any element): enter=${roles} plays once when it comes into sight; stagger=true on a container brings its children in one after another. Never durations or distances.`;
  }
  return `MOTION (optional)
${Object.entries(MOTION_PROPS).map(([n, d]) => propLine(n, d)).join("\n")}
- Use it for a page's main parts (a heading, a row of cards with stagger=true), not every line. It never changes where anything is, and the app chooses the timing.`;
}

export type GuideMode = "full" | "compact" | "report";
export type WorkedExampleName = "todo" | "form" | "signup" | "cart" | "orders" | "booking" | "equipment" | "calculator" | "shopping";

function propLine(name: string, d: PropDef): string {
  const type = d.type === "enum" && d.values ? d.values.join("|") : d.type;
  const req = d.required ? ", required" : "";
  return `    ${name}=<${type}${req}>  ${d.description}`;
}

function componentBlock(c: ComponentDef, examples: boolean): string {
  const head = c.usage ?? (c.text ? `${c.type} "<text>"` : c.type);
  const lines = [`  ${head}  — ${c.description}`];
  if (c.text) lines.push(`    "<text>"${c.text.required ? " (required)" : ""}  ${c.text.description}`);
  for (const [n, d] of Object.entries(c.props)) lines.push(propLine(n, d));
  if (c.children) lines.push(`    children: ${c.children === "any" ? "any elements" : c.children.join(", ")}`);
  if (c.parents) lines.push(`    only inside: ${c.parents.map((p) => (p === "root" ? "the top level" : p)).join(", ")}`);
  if (examples && c.example) {
    lines.push("    example:");
    for (const l of c.example.split("\n")) lines.push("      " + l);
  }
  return lines.join("\n");
}

/**
 * Full documentation for some elements, for tools that hand a model only what
 * it asks for (the MCP server's sayshape_docs). Elements an element needs come
 * along: a table's table-column, a tab's tabs. Unknown names are returned so
 * the caller can say so.
 */
export function elementGuide(registry: Registry, names: readonly string[], opts: { behavior?: boolean; pictures?: boolean; alone?: boolean } = {}): { text: string; unknown: string[] } {
  const wanted: ComponentDef[] = [];
  const unknown: string[] = [];
  const add = (name: string) => {
    const def = registry.get(name);
    if (!def) { if (name !== "root") unknown.push(name); return; }
    if (!wanted.includes(def)) wanted.push(def);
  };
  for (const n of names) {
    const def = registry.get(n);
    add(n);
    // alone: just these elements, for a guide that already lists the ones they need.
    if (!def || opts.alone) continue;
    if (Array.isArray(def.children)) def.children.forEach(add);
    def.parents?.forEach(add);
  }
  return { text: wanted.map((c) => componentBlock(withProps(c, !!opts.behavior, !!opts.pictures), true)).join("\n\n"), unknown };
}

/** The heading of the picks section, everywhere it's shown. */
export const PICKS_HEADING = "PICK BY WHAT YOU'RE SHOWING (use these instead of rebuilding them from stats, progress bars, text or a plain bar chart)";
/** The same heading in fewer words, for the MCP quick start, which goes out with every call. */
export const PICKS_HEADING_SHORT = "PICK BY WHAT YOU'RE SHOWING (instead of rebuilding these from simpler parts)";

/**
 * Every exposed element's picks, one line each: what the answer shows, then
 * how to start writing it. Element names alone don't say that chart has a
 * bullet kind or that details shows one record, and a model chooses its
 * elements before it reads their docs.
 */
export function pickList(comps: readonly ComponentDef[]): string {
  // Data first: charts and records are where a lookalike costs the most.
  const rank = (c: ComponentDef) => (c.category === "data" ? -1 : CATEGORIES.indexOf(c.category));
  return [...comps].sort((a, b) => rank(a) - rank(b))
    .flatMap((c) => (c.picks ?? []).map((p) => `- ${p.for}: ${p.write}`)).join("\n");
}

/** One line per element, grouped by category, so the model sees the whole menu first. */
export function elementIndex(comps: readonly ComponentDef[]): string {
  return CATEGORIES.map((cat) => [cat, comps.filter((c) => c.category === cat)] as const)
    .filter(([, defs]) => defs.length)
    .map(([cat, defs]) => `- ${cat}: ${defs.map((d) => d.type).join(", ")}`)
    .join("\n");
}

function imageRules(hosts: readonly string[]): string {
  if (!hosts.length) {
    return "- Only use image with a URL the user or app gave you. Never make up image URLs; leave images out instead.";
  }
  return `- Images only load from these hosts: ${hosts.join(", ")}. Only use image URLs from them that you were given or know exist. Never make up URLs; leave images out instead.
- Always describe what the image shows in its quoted text; it's displayed if the image can't load.`;
}

function appActions(actions: readonly AppAction[]): string {
  return actions
    .map((a) => `- emit:${a.name}${a.value ? `:<${a.value}>` : ""}  ${a.description}`)
    .join("\n");
}

/**
 * Complete specs the DATA section shows, exported so tests can check they
 * parse cleanly and behave as described.
 */
export const WORKED_EXAMPLES = {
  shopping: `state groceries=[{name: "Milk", purchased: false}, {name: "Eggs", purchased: false}, {name: "Bread", purchased: false}] newItem=""
derive remaining={count(groceries, 'purchased', false)}
card
  text "Grocery list" style=title
  text "{remaining} items left" tone=muted
  each items=groceries as=item
    row
      check "{item.name}" bind=item.purchased
      button "Remove" variant=secondary on=remove:item
  input "Add an item" bind=newItem placeholder="e.g. Apples" on="add:groceries:{name: trim(newItem), purchased: false};set:newItem:''"
  button "Add" on="add:groceries:{name: trim(newItem), purchased: false};set:newItem:''" disabled={trim(newItem) == ''}`,
  calculator: `state bill=50 percent=15 people=1
derive tip={bill * percent / 100}
derive total={bill + tip}
derive perPerson={total / people}
card
  text "Tip calculator" style=title
  text "Bill amount"
  stepper bind=bill min=0 max=1000 step=5
  slider "Tip percentage: {percent}%" bind=percent min=0 max=30
  text "People"
  stepper bind=people min=1 max=20
  stat label="Tip" value={money(tip)}
  stat label="Total" value={money(total)}
  stat label="Per person" value={money(perPerson)}`,
  equipment: `state equipment=[{id: "laptop", name: "Laptop", team: "Engineering", price: 1200}, {id: "monitor", name: "Monitor", team: "Engineering", price: 350}, {id: "headset", name: "Headset", team: "Sales", price: 120}]
state departments=["All", "Engineering", "Sales"] department="All" selected="laptop" quantity=1 delivery="" sortField="name" sortDirection="asc"
derive visible={department == 'All' ? equipment : filter(equipment, 'team', department)}
derive item={find(equipment, 'id', selected)}
derive subtotal={item ? item.price * quantity : 0}
derive tax={subtotal * 0.08}
derive total={subtotal + tax}
card
  text "Equipment request" style=title
  select "Department" items=departments bind=department
  table items=visible key=id bind=selected sort=sortField direction=sortDirection
    table-column "Equipment" field=name
    table-column "Price" field=price format=money
  text "Quantity"
  stepper bind=quantity min=1 max=5
  date-picker "Delivery date" bind=delivery
  text "{item ? item.name : 'Choose equipment'} × {quantity}"
  text "Delivery: {delivery == '' ? 'Choose a date' : delivery}"
  stat label="Subtotal" value={money(subtotal)}
  stat label="Tax" value={money(tax)}
  stat label="Total" value={money(total)}`,
  todo: `state task="" todos=[{text: "Pack water", done: true}, {text: "Charge headlamp", done: false}, {text: "Snacks", done: false}]
card
  text "Packing list" style=title
  text "{count(todos, 'done')} of {len(todos)} packed" tone=muted
  each items=todos as=t
    row
      check "{t.text}" bind=t.done
      button "Remove" variant=secondary on=remove:t
  row
    input bind=task placeholder="Add an item" on="add:todos:{text: task, done: false};set:task:''"
    button "Add" on="add:todos:{text: task, done: false};set:task:''" disabled={trim(task) == ''}`,
  cart: `state cart=[{name: "Trail socks", price: 24, qty: 2}, {name: "Rain shell", price: 129, qty: 1}]
card
  text "Your cart" style=title
  each items=cart as=item
    row
      text "{item.name}"
      stepper bind=item.qty min=1 max=9
      text "\${item.price * item.qty}"
  divider
  text "Total \${sum(cart, 'price', 'qty')}" style=title`,
  orders: `state orders=[{date: "May 2", lines: [{name: "Tent", price: 180}, {name: "Stove", price: 45}]}, {date: "May 9", lines: [{name: "Headlamp", price: 30}]}]
each items=orders as=o
  card
    text "Order of {o.date}" weight=semibold
    each items=o.lines as=line
      row
        text "{line.name}"
        text "\${line.price}" align=right
    text "Total \${sum(o.lines, 'price')}" align=right`,
  form: `state email="" agree=false
card
  text "Join the trail club" style=title
  input "Email" bind=email kind=email placeholder="you@example.com"
  check "I agree to the club rules" bind=agree
  button "Sign up" on="emit:signup:{email};notify:'Welcome!'" disabled={!agree || trim(email) == ''}`,
  signup: `state name="" email=""
derive ready={len(trim(name)) >= 2 && includes(email, '@') && includes(email, '.')}
card
  text "Create your account" style=title
  input "Name" bind=name required=true error="{len(trim(name)) < 2 ? 'At least 2 letters' : ''}"
  input "Email" bind=email kind=email required=true placeholder="you@example.com"
  button "Create account" on="emit:signup:{email};notify:'Account created'" disabled={!ready}`,
  booking: `state guests=2 nights=3
card
  text "Cabin booking" style=title
  text "\${guests*nights*45} for {nights} nights" tone=muted
  row
    stat label="Guests" value={guests}
    stat label="Nights" value={nights}
  row
    button "Fewer nights" variant=secondary on=dec:nights
    button "More nights" variant=secondary on=inc:nights
  button "Book" on=emit:book`,
};

/** The worked examples the full guide's DATA section shows. Kept under its old name for existing imports. */
export const DATA_EXAMPLES = { todo: WORKED_EXAMPLES.todo, cart: WORKED_EXAMPLES.cart, orders: WORKED_EXAMPLES.orders };

const isStateLine = (l: string) => /^state\s/.test(l);

/**
 * A component's example as a complete spec. Components that only go inside a
 * parent (tab, list-item) are wrapped in the parent's own example line,
 * along with that example's state, so the snippet parses as it would in use.
 */
export function componentExampleSpec(def: ComponentDef, all: readonly ComponentDef[]): string {
  const example = def.example ?? "";
  const parentType = def.parents?.find((p) => p !== "root");
  if (!parentType) return example + "\n";
  const parent = all.find((d) => d.type === parentType);
  const parentLines = (parent?.example ?? parentType).split("\n");
  const head = parentLines.find((l) => l.startsWith(parentType)) ?? parentType;
  const lines = example.split("\n");
  return [...parentLines.filter(isStateLine), ...lines.filter(isStateLine), head, ...lines.filter((l) => !isStateLine(l)).map((l) => "  " + l)].join("\n") + "\n";
}

/** What the guide is being built for: the exposed elements and the options. */
interface GuideContext {
  comps: ComponentDef[];
  exposed: Registry;
  has: (type: string) => boolean;
  opts: GuideOptions;
  mode: GuideMode;
  /** Whether a spec only uses exposed elements, and parses with no problems. */
  valid: (spec: string) => boolean;
}

function context(registry: Registry, opts: GuideOptions): GuideContext {
  const profile = resolveProfile(registry, opts.profile);
  // Elements only a host that asks hears about.
  const hidden = !opts.design && profile.registry.all().some((c) => c.optIn);
  const exposed = hidden ? new Registry(profile.registry.all().filter((c) => !c.optIn)) : profile.registry;
  const behavior = !!opts.behavior;
  return {
    // A feature that's off hides its props (a scene shape's drag=), as the parser does.
    comps: exposed.all().map((c) => withProps(c, behavior, !!opts.pictures)),
    exposed,
    has: (type) => exposed.has(type),
    opts,
    mode: opts.mode ?? "full",
    valid: (spec) => parse(spec.endsWith("\n") ? spec : spec + "\n", exposed, behavior ? { behavior } : {}).diagnostics.length === 0,
  };
}

/** Compact mode shows the first of these that the exposed elements can build. */
export const COMPACT_EXAMPLE_ORDER: readonly WorkedExampleName[] = ["todo", "form", "cart", "orders", "booking"];

/** The worked examples to show: the asked-for or default ones that are valid for the exposed elements. */
function workedExamples(ctx: GuideContext): WorkedExampleName[] {
  const w = ctx.opts.workedExamples;
  if (w === false) return [];
  if (Array.isArray(w)) return (w as readonly WorkedExampleName[]).filter((n) => ctx.valid(WORKED_EXAMPLES[n]));
  const first = COMPACT_EXAMPLE_ORDER.find((n) => ctx.valid(WORKED_EXAMPLES[n]));
  if (ctx.mode === "full") {
    const shown = (["todo", "cart", "orders", "booking"] as const).filter((n) => ctx.valid(WORKED_EXAMPLES[n]));
    // A profile that can build none of them still gets one example.
    return shown.length || !first ? shown : [first];
  }
  // Compact: one example, the first that works with the exposed elements.
  return first ? [first] : [];
}

const indent = (spec: string, by = "  ") => spec.split("\n").map((l) => by + l).join("\n");

const LIST_OPS = new Set<string>(["add", "remove", "clear"]);

/** Every guide and the map say where words for the person go: after the spec, or on the screen. */
export const COMMENTARY = "- Commentary for the person goes after the spec as plain sentences; anything that belongs on the screen goes in a text or callout element.";

/** Every guide and the map say this once: real data often holds numbers and dates as text. */
export const DATA_AS_TEXT = "- Data from the app may hold numbers and dates as text: read them with num('$36,626') and date('9 Jan 2026') (YYYY-MM-DD; month(), quarter(), year() of it), and tidy names with tidy() so they group. Totals and charts already read numbers written as text. Slash dates need their order, date(v, 'mdy') or date(v, 'dmy'), and times like 2:55 or 1h 30m need num(v, 'time') (minutes)";

/** Every guide says this once: rows a model was given go in state, totalled with group(), so a chart can show what each bar is made of. */
export const ROWS_NOT_TOTALS = "- Given the individual rows (about 50 or fewer), put them in state and total them with group() instead of typing totals: items={group(orders, 'region', 'amount')} x=region y=amount";

// ---------------------------------------------------------------- full mode

function dataSection(ctx: GuideContext): string {
  const { has } = ctx;
  const shown = workedExamples(ctx).filter((n) => n === "todo" || n === "cart" || n === "orders");
  const titles: Record<string, string> = { todo: "A to-do list:", cart: "A cart whose total follows the quantities:", orders: "Orders, each with its own list of lines:" };
  const lines = [
    `DATA AND LISTS`,
    `- Keep data in state as lists and records, on one line: state todos=[{text: "Pack water", done: false}, {text: "Snacks", done: true}]`,
    `- Repeat elements with each, once per item. Never copy an element by hand for every item:\n  each items=todos as=t`,
    `- Inside each, the current item is t (from as=t; item if as= is left out). index=i gives its position from 0. t only exists inside its each.`,
    `- Read fields: {t.text}, {cart[0].price}, {todos.length}`,
    `- Compute numbers from the list instead of writing them yourself: len(list), count(list, 'done') counts items whose field is true, count(list, 'cat', 'Gas') counts items whose field equals a value, sum(list, 'price'), sum(list, 'price', 'qty') multiplies two fields per item, avg(list, 'field'), min(list, 'field'), max(list, 'field'), join(list, 'name'), includes(list, value). They skip blank values: write your own prices and quantities as numbers (24, not "24")`,
    DATA_AS_TEXT,
    `- Narrow and order lists: filter(list, 'done'), filter(list, 'cat', 'Gas'), filter(list, 'region', regions) for any of a list of values (a multi-select's), filter(list, 'price', {from: 50, to: budget}) for a range of numbers or dates (leave out an end for no limit: {to: budget}), find(list, 'id', picked) for one item, search(list, 'name', query), sort(list, 'price'), sort(list, 'price', 'desc'), take(list, 3), slice(list, (page - 1) * 10, page * 10) for one page of a longer list (from 0, the end not included), first(list) and last(list) for one item, pluck(list, 'revenue') for one field of every item (a stat's spark=). Combine them: first(sort(sales, 'revenue', 'desc')).month for the best one, sum(filter(tx, 'cat', 'Gas'), 'amount'), find(rooms, 'id', room).rate`,
    `- Use filter() for counts and totals. Items of a filtered or sorted list still write back: bind=t.done inside each items=shown as=t changes that task in tasks, and totals worked out from tasks follow. if= on an each picks items per item: each items=todos as=t if={!t.done}`,
    `- Share one computed list or total between elements instead of repeating it: derive open={filter(orders, 'status', 'open')}, then items=open and {len(open)}`,
    `- A filter with an All choice: derive shown={region == 'All' ? orders : filter(orders, 'region', region)}`,
    `- Totals per category: derive byCat={sort(group(spend, 'category', 'amount'), 'amount', 'desc')} makes one record per category, its fields named after the ones you grouped by and added up: {category, count, amount}, where count is how many items it has and amount their total. Then items=byCat x=category y=amount. Use your own field names: grouping by 'team' and adding up 'hours' gives {team, count, hours}. group(list, 'category') only counts; a fourth argument works out 'avg', 'min' or 'max' instead of the total. Groups are read-only`,
    ROWS_NOT_TOTALS,
    `- A value worked out for every item: derive rows={extend(orders, 'o', {total: o.price * o.qty})} gives each order a total (o is the item, only inside the braces, and can't be a state name), then derive ranked={rank(rows, 'total', 'desc')} adds rank (1 is best, ties share it) in the list's order. New fields can't read each other: chain a second extend. A list from a formula: derive plan={map(range(1, years + 1), 'y', {year: y, total: save * y})} (range's end is left out; y only inside map's last argument). Never write one numbered copy per row`,
    `- Data the app passes in can be large (thousands of rows). Never copy its rows into the spec: read it by name, and put totals, groups and filters over it in derive lines, so they're worked out once`,
    ...(has("radio") ? [`- To compare two fields of an item (an answer and its correct answer), set a field when choosing, then count it: radio "{o}" bind=q.pick value={o} on="set:q.ok:{o == q.answer}" and later count(qs, 'ok')`] : []),
    `- Format for people: money(2400) shows $2,400.00 and money(2400, 0) shows $2,400, money(n, 'EUR') shows euros, number(37000) shows 37,000, compact(12345678) shows 12.3M and compact(n, 'USD') shows $12.3M (use it for big figures in stats), plural(n, 'item') shows 1 item or 3 items, lower(), upper(), trim()`,
    `- Change an item through its fields: bind=t.done, on=toggle:t.done, on=inc:item.qty, on="set:t.text:'Done'"`,
    `- Change the list: on="add:todos:{text: 'Map', done: false}", on=remove:t (inside each), on=clear:todos`,
    has("check") ? `- Show only some items with if= on the repeated element: check "{t.text}" bind=t.done if={!t.done}` : `- Show only some items with if= on the repeated element: text "{t.text}" if={!t.done}`,
    `- For a list inside each item (an order's lines, a day's activities), put an each inside the each: each items=o.lines as=line`,
    `- SayShape has no JSX, HTML or JavaScript. {…} only computes values; it never makes elements. Repeat with each.`,
    ...(has("input") ? [`- To let people add an item they name, bind an input to a state value, add it, then clear it: input "New item" bind=task on="add:todos:{text: task, done: false};set:task:''"`] : []),
    ...(has("input") && has("list") ? [`- To filter a list as people type, bind an input and show matching items: each items=trails as=t, then list-item "{t.name}" if={contains(t.name, query)}; count matches with len(search(trails, 'name', query))`] : []),
  ];
  const examples = shown.map((n) => `${titles[n]}\n${indent(WORKED_EXAMPLES[n])}`);
  return [lines.join("\n"), ...examples].join("\n\n");
}

/** The state line of the format section with layoutFirst: elements draw as they arrive, data comes last. */
const LAYOUT_FIRST_FULL = `- Write elements first so they draw as you write, then unindented state and derive lines at the end, long lists last of all: state count=0 name="Ada". Small values a control starts from (state tab="All") may go first.`;
const LAYOUT_FIRST_COMPACT = `- Elements first (they draw as you write), then unindented state at the end, every value on one line, long lists last: state count=0 name="Ada" todos=[{text: "Water", done: false}]. Small control values (state tab="All") may go first.`;

function fullSections(ctx: GuideContext): GuideSection[] {
  const { comps, has, opts } = ctx;
  const examples = opts.examples ?? true;
  const out: GuideSection[] = [];
  const add = (name: string, text: string) => out.push({ name, text });

  add("intro", `You write user interfaces in SayShape, a line-based UI language. Start with the SayShape, with no code fences.\n${COMMENTARY}`);
  add("format", `FORMAT
- One element per line: type "optional text" name=value name="quoted value" name={expression}
- Indent children with 2 spaces under a container.
- Props go on their element's own line: ${has("list") ? `list-item "{t.text}"` : `text "{t.text}"`} if={!t.done}
- To show several lines only when something is true, put them under a line holding only if={…}. Right after it, at the same indent, else shows other lines when it isn't (else if={…} adds another case):
  if={count(todos, 'done') == len(todos)}
    text "All done!" tone=good
  else
    text "Keep going" tone=muted
- SayShape is not JavaScript: never write let, const, var, function, return, for, while, braces around blocks or // comments. A value worked out from state is derive name={…}; a choice is if={…} and else lines${has("each") ? "; repeating is each items=list as=x" : ""}; comments start with #
${opts.layoutFirst ? LAYOUT_FIRST_FULL : `- Declare state first, at the top, unindented: state count=0 done=false name="Ada"`}
- Work a value out once with derive, unindented, one per line: derive total={sum(cart, 'price', 'qty')}. Read it like state ({total}), in text, props and other derive lines; it updates by itself. bind= and actions can't change it, and a derive can't read itself
- Every element and every state value fits on one line, even a long list: state trails=[{name: "Camelback", miles: 2.5}, {name: "Piestewa", miles: 2.1}]
- Lines starting with # are comments.`);
  add("expressions", `EXPRESSIONS
- {…} reads state: {count}, {price*qty}, {done ? 'Yes' : 'No'}, {round(total, 2)}
- Text can mix words and expressions: "Total: \${price*qty}"
- Operators: + - * / % == != < <= > >= && || ! and a ? b : c
- Functions: ${EXPRESSION_FUNCTIONS.join(", ")}
- Text checks, true or false: has(pw, 'digit'), with 'upper', 'lower', 'symbol' or 'space'; is(v, 'email'), with 'url', 'phone', 'us-zip', 'postcode' (any country; is(v, 'postcode', 'GB') for one), 'number' (1,234.5 and 12,5 too) or 'date'; contains, starts and ends(text, part) ignore case unless a third argument is 'case'
- Words inside {…} are state names. Quote text: {done ? 'Packed' : 'To pack'}, tone={late ? 'bad' : 'good'}`);
  // Screen and list actions only where their elements are exposed.
  const ops = ACTION_OPS.filter((o) => (has("screen") || (o !== "go" && o !== "back")) && (has("each") || !LIST_OPS.has(o)));
  add("actions", `ACTIONS (on=…)
- ${ops.map((o) => ACTION_SYNTAX[o]).join("\n- ")}
- Run several with ; e.g. on="set:step:2;emit:next"
- Quote on= when it has spaces: on="inc:n;notify:'Saved {n}'"`);
  if (opts.look) add("look", lookGuide("full"));
  if (opts.motion) add("motion", motionGuide("full"));
  if (opts.pictures && has("image")) add("pictures", picturesGuide("full"));
  if (opts.scale && (has("chart") || has("text"))) add("scale", scaleGuide("full"));
  if (opts.design) add("design", designGuide("full"));
  if (has("each")) add("data", dataSection(ctx));
  if (opts.behavior) add("behavior", behaviorSection(has("scene")));
  if (opts.actions?.length) {
    add("app-actions", `APP ACTIONS
The app listens for these. Use them, with these names, for anything the app must do:
${appActions(opts.actions)}`);
  }
  add("common-props", `EVERY ELEMENT ACCEPTS
${Object.entries(COMMON_PROPS).map(([n, d]) => propLine(n, d)).join("\n")}`);
  add("index", `ELEMENTS AT A GLANCE
${elementIndex(comps)}`);
  // An element's example is shown only if it works with the exposed elements.
  add("elements", `ELEMENTS
${comps.map((c) => componentBlock(c, examples && ctx.valid(componentExampleSpec(c, comps)))).join("\n\n")}`);
  const picks = pickList(comps);
  if (picks) add("picks", `${PICKS_HEADING}\n${picks}`);

  const rules = [
    "- Use only the elements and props above. Never invent colors, sizes or fonts; use style=, tone= and variant=. If asked for a specific color or size, use the closest role instead.",
    ...(has("card") ? ["- Use cards to group related content, not around every title, element or section, and never a card inside a card. Keep page headings outside cards."] : []),
    ...(has("stat") && has("chart") ? ["- Dashboards: a title with its filters just under it, a few meaningful KPIs (3 or 4 stats), one main chart, then supporting detail (a smaller chart or a table). The design is built in: write plain elements, not extra props for looks."] : []),
    ...(has("stat") ? [`- Give a headline stat a supporting line: detail="Across 50 renewals".${has("meter") || has("progress") ? ` Put a percentage beside a ${[has("meter") ? "meter" : "", has("progress") ? "progress" : ""].filter(Boolean).join(" or ")} element.` : ""}`] : []),
    ...(has("card") && has("grid") ? ["- Put peer KPI and chart cards in grid min=170 gap=12. Cards keep their own height; add stretch=true when a row's panels should line up. Prefer card pad=18 gap=10 for compact panels. Tables are already framed: don't wrap one in a card unless it also needs controls."] : []),
    "- Keep screens focused: one task per screen, short labels, real-looking values.",
    ...(has("grid") || has("stat") ? [`- Screens may be narrow (a phone, a chat).${has("grid") ? " For side-by-side figures use grid min=140 rather than row." : ""}${has("stat") ? " Keep stat values short: compact() for large numbers." : ""}`] : []),
  ];
  if (has("screen")) rules.push("- For several screens, write the starting screen first: it shows as soon as it arrives.");
  rules.push("- Screen readers read your labels aloud: give every control a label and every chart a title, or a text just above it.");
  rules.push(...userFacingRules(has, "full", opts.scale));
  if (has("image")) rules.push(imageRules(opts.imageHosts ?? []));
  add("rules", `RULES\n${rules.join("\n")}`);
  if (opts.notes?.trim()) add("notes", `ABOUT THIS APP\n${opts.notes.trim()}`);
  if (workedExamples(ctx).includes("form")) add("example-form", `A SIGN-UP FORM\n${WORKED_EXAMPLES.form}`);
  if (workedExamples(ctx).includes("equipment")) add("example-equipment", `EXAMPLE (equipment)\n${WORKED_EXAMPLES.equipment}`);
  if (workedExamples(ctx).includes("calculator")) add("example-calculator", `EXAMPLE (calculator)\n${WORKED_EXAMPLES.calculator}`);
  // Kept last: tests and tools read everything after "EXAMPLE\\n" as a spec.
  if (workedExamples(ctx).includes("booking")) add("example", `EXAMPLE\n${WORKED_EXAMPLES.booking}\n`);
  return out;
}

// ---------------------------------------------------------------- compact mode

const COMPACT_TYPES: Record<PropDef["type"], string> = {
  number: "number", string: "text", boolean: "true|false", enum: "", condition: "cond", expression: "expr", action: "action", state: "path", name: "name", names: "name,name",
};

/** One line for an element: its signature, where it may go, and what it's for. */
function compactLine(c: ComponentDef): string {
  const parts: string[] = [c.usage ?? c.type];
  // Optional text keeps its brackets: shown like required text, models wrote screen lines with a bare
  // word for their name (screen budget). The legend says the brackets are never written.
  if (c.text) parts.push(c.text.required ? `"text"` : `["text"]`);
  for (const [n, d] of Object.entries(c.props)) {
    const type = d.type === "enum" && d.values ? d.values.join("|") : COMPACT_TYPES[d.type];
    parts.push(`${n}=${type}${d.required ? "!" : ""}`);
  }
  const where: string[] = [];
  if (c.children) where.push(c.children === "any" ? "holds elements" : `holds ${c.children.join(", ")}`);
  if (c.parents) where.push(`only in ${c.parents.map((p) => (p === "root" ? "top level" : p)).join(", ")}`);
  const purpose = c.description.split(/(?<=\.)\s/)[0]!;
  return `${parts.join(" ")}${where.length ? ` [${where.join("; ")}]` : ""} — ${purpose}`;
}

function compactSections(ctx: GuideContext): GuideSection[] {
  const { comps, has, opts } = ctx;
  const out: GuideSection[] = [];
  const add = (name: string, text: string) => out.push({ name, text });

  add("intro", `You write user interfaces in SayShape, a line-based UI language. Start with the SayShape, with no code fences.\n${COMMENTARY}`);
  add("format", `FORMAT
- One element per line: type "text" prop=value prop="quoted value" prop={expression}. Indent children 2 spaces.
- Props stay on their element's line. A line holding only if={…} shows the lines indented under it while true; else after it, otherwise.
- Not JavaScript: no let, for or braces; use derive, if=/else${has("each") ? ", each" : ""}.
${opts.layoutFirst ? LAYOUT_FIRST_COMPACT : `- State first, unindented, every value on one line: state count=0 name="Ada" todos=[{text: "Water", done: false}]`}
- derive name={expr}, unindented, one per line, keeps a value worked out from state: derive total={sum(cart, 'price', 'qty')}, then {total}. Read-only (no bind= or actions); no loops through itself
- # starts a comment.`);
  add("expressions", `EXPRESSIONS
- {…} reads state and loop variables: {count}, {price*qty}, {t.text}, {cart[0].price}, {todos.length}. Text mixes words and {…}: "Total: \${price*qty}"
- Operators: + - * / % == != < <= > >= && || ! a ? b : c. Words inside {…} are names, so quote text: {done ? 'Yes' : 'No'}
- Functions: ${EXPRESSION_FUNCTIONS.join(", ")}
- On lists: count(l, 'done'), count(l, 'cat', 'Gas'), sum(l, 'price'), sum(l, 'price', 'qty') multiplies per item, avg/min/max(l, 'f'), group(l, 'f'[, 'n'[, 'avg']]) one record per value of f, named after your fields: group(spend, 'category', 'amount') gives {category, count, amount}, filter(l, 'f'[, value, list of values or {from, to}]), find(l, 'id', x), search(l, 'f', text), sort(l, 'f'[, 'desc']), take(l, n), slice(l, start, end) from 0 with the end left out, so one page is slice(l, (page - 1) * 5, page * 5), first(l)/last(l) (best: first(sort(l, 'f', 'desc')).name), pluck(l, 'f') one field of each, join(l, 'f'), includes(l, x). extend(l, 'q', {total: q.price * q.qty}) adds computed fields to every item (q only inside the braces), rank(l, 'f', 'desc') adds rank (1 best, ties share it), map(l, 'q', expr) one value per item, range(n) or range(a, b) counts up to n or b, not including it. Compute totals; never type them
${ROWS_NOT_TOTALS}
- Text checks, true or false: has(pw, 'digit'), with 'upper', 'lower', 'symbol' or 'space'; is(v, 'email'), with 'url', 'phone', 'us-zip', 'postcode' (any country; is(v, 'postcode', 'GB') for one), 'number' (1,234.5 and 12,5 too) or 'date'; contains, starts and ends(text, part) ignore case unless a third argument is 'case'
- Formatting: money(2400) = $2,400.00, money(2400, 0) = $2,400, money(n, 'EUR') = euros, number(37000) = 37,000, compact(12345678) = 12.3M, compact(n, 'USD') = $12.3M for big figures in stats, plural(n, 'item') = 1 item / 3 items`);
  const local = ["inc:key[:by]", "dec:key[:by] (never below 0)", "toggle:key", "set:key:value or set:key:{expr}", ...(has("each") ? ["add:list:value", "remove:t (current item) or remove:list:index", "clear:list"] : []), "notify:'text {expr}'", ...(has("screen") ? ["go:screen", "back"] : [])];
  add("actions", `ACTIONS on=…, several joined with ; and quoted when they have spaces: on="inc:n;notify:'Saved {n}'"
- Change the screen (runs here): ${local.join(", ")}
- Tell the app (host event): emit:name[:value]. Use emit for anything the app must do, like book, pay or save
${has("each") ? "- A key can be a path into an item: toggle:t.done, inc:item.qty, set:t.text:'Done'\n" : ""}- A key can be a path into a record: set:form.email:'', toggle:settings.dark`);
  if (opts.look) add("look", lookGuide("compact"));
  if (opts.motion) add("motion", motionGuide("compact"));
  if (opts.pictures && has("image")) add("pictures", picturesGuide("compact"));
  if (opts.scale && (has("chart") || has("text"))) add("scale", scaleGuide("compact"));
  if (opts.design) add("design", designGuide("compact"));
  if (opts.behavior) add("behavior", `CHANGING BY ITSELF: every 1s if={running} do=dec:left (unindented; 16ms-60s; while if= holds)
- do= only inc/dec/toggle/set/add/remove/clear, in order, each seeing the last; dec stops at 0; sin cos sqrt clamp lerp work. Add a pause: if={running}, button on=toggle:running. Never to show data`);
  if (has("each")) {
    add("data", `DATA AND LISTS
- Keep data in state and repeat with each; never copy an element by hand per item: each items=todos as=t (t exists only inside; index=i is the 0-based position; key={t.id} keeps focus on items)
- A list inside each item: an each inside the each, items=o.lines
${DATA_AS_TEXT}
- bind=t.done and actions on t write back to the list in state the item came from, also through filter, sort, search and take (each items=shown). Items an expression builds (items={[{…}]}) can't be written to${has("radio") ? `
- To compare two fields of an item, set one when choosing: radio "{o}" bind=q.pick value={o} on="set:q.ok:{o == q.answer}", then count(qs, 'ok')` : ""}${has("input") ? `
- To add what people type: input bind=task on="add:todos:{text: task, done: false};set:task:''"` : ""}
- No JSX, HTML or JavaScript: {…} computes values, never elements`);
  }
  const showExample = (c: ComponentDef) => opts.examples === true && !!c.example && ctx.valid(componentExampleSpec(c, comps));
  add("elements", `ELEMENTS (prop=type: ! required, a|b one of these, cond/expr an expression, path a state name or t.field, action an on= value; ["text"] is optional quoted text, written without the brackets: "Sales", never ["Sales"])
- every element: if=cond
${comps.map((c) => `- ${compactLine(c)}${showExample(c) ? `\n    example:\n${indent(c.example!, "      ")}` : ""}`).join("\n")}`);
  const picks = pickList(comps);
  if (picks) add("picks", `${PICKS_HEADING}\n${picks}`);
  const rules = [
    `- Use only these elements and props. No colors, sizes or fonts: choose roles with tone=, variant= and style=; for "red"${opts.scale ? "" : ' or "big"'}, use the closest role.`,
    `- ${has("card") ? "Cards group related content, never a card inside a card; leave page titles outside cards. " : ""}One task per screen, short labels, realistic values.`,
    ...(has("stat") && has("chart") ? ["- Dashboards: title, filters under it, 3-4 KPIs, one main chart, then detail (smaller chart or table). Styling is built in."] : []),
    ...(has("stat") ? [`- Headline stats get detail="Across 50 renewals"${has("meter") || has("progress") ? `; a percentage sits beside a ${[has("meter") ? "meter" : "", has("progress") ? "progress" : ""].filter(Boolean).join(" or ")}` : ""}.`] : []),
    ...(has("card") && has("grid") ? ["- grid min=170 gap=12 for peer KPI/chart cards (stretch=true for equal heights); card pad=18 gap=10 for tighter panels; no card around a table or around the whole answer."] : []),
    ...(has("grid") || has("stat") ? [`- Screens may be narrow.${has("grid") ? " Side-by-side figures: grid min=140, not row." : ""}${has("stat") ? " Short stat values: compact() for large numbers." : ""}`] : []),
    ...(has("screen") ? ["- For several screens, write the starting screen first."] : []),
    "- Label every control and title every chart (or put a text just above it): screen readers read them.",
    ...userFacingRules(has, "compact", opts.scale),
  ];
  add("rules", `RULES\n${rules.join("\n")}`);
  for (const n of workedExamples(ctx)) add(`example-${n}`, `EXAMPLE (${n})\n${WORKED_EXAMPLES[n]}`);
  // The app's own context goes last, after everything that's the same for every app.
  if (has("image")) add("images", `IMAGES\n${imageRules(opts.imageHosts ?? [])}`);
  if (opts.actions?.length) add("app-actions", `APP ACTIONS (emit these names for what the app must do)\n${appActions(opts.actions)}`);
  if (opts.notes?.trim()) add("notes", `ABOUT THIS APP\n${opts.notes.trim()}`);
  return out;
}

// ---------------------------------------------------------------- public

export interface GuideSection {
  /** A stable name, for measuring: intro, format, expressions, actions, data, elements, rules… */
  name: string;
  text: string;
}

/**
 * Rules for what the person reads and does, the slips models make most once
 * the spec is valid: notes about how the answer was made, a heading repeated
 * as the chart's title, raw numbers, the wrong control for a fixed choice,
 * pre-filled "add" forms, and restyle requests written into the interface.
 */
function userFacingRules(has: (type: string) => boolean, mode: "full" | "compact", scale = false): string[] {
  const titled = has("chart") || has("table");
  const choice = has("segmented") || has("select");
  const controls = [
    ...(choice ? [`fixed choices (Left, Right, Both) are ${[has("segmented") ? "segmented" : "", has("select") ? "select" : ""].filter(Boolean).join(" or ")}, not buttons or checks`] : []),
    ...(has("input") ? ["a form that adds something starts empty, with placeholder= hints, not filled-in values"] : []),
    ...(has("check") && has("each") ? ["ticking things off across days is a grid (a row per habit, a check per day), not one long list of checks"] : []),
  ];
  if (mode === "compact") {
    return [
      `- Every word is for the person: never how you made or checked it ("computed in Python", "widget state", tool names, "edge case:").${titled ? " Don't repeat a heading as the chart's or table's title under it." : ""}`,
      "- Numbers as people write them: number()/money() separators, no cents on large amounts, compact() for 1.41B (not 1411M), plural(n, 'cup') for 1 cup.",
      ...(controls.length ? [`- ${[
        ...(choice ? [`Fixed choices (Left/Right/Both): ${[has("segmented") ? "segmented" : "", has("select") ? "select" : ""].filter(Boolean).join(" or ")}`] : []),
        ...(has("input") ? ["add forms start empty, with placeholder="] : []),
        ...(has("check") && has("each") ? ["habits × days: a grid of checks, not a long list"] : []),
      ].join("; ")}.`] : []),
      `- Restyle requests (dark mode${scale ? "" : ", bigger text"}) aren't for the interface: the theme follows the app. Never write them into it.`,
    ];
  }
  return [
    "- Every word on screen is for the person using it: never write how you made or checked the answer (\"computed in Python\", \"widget state\", tool or function names, \"edge case:\" or test notes).",
    ...(titled ? ["- A heading and the chart or table right under it share one title: don't repeat the heading as its title."] : []),
    "- Write numbers as people do: thousands separators (number(37000), money()), whole dollars for large amounts (\"${number(round(total))}\" or compact(total, 'USD')), 1.41B rather than 1411M (compact()), and plural(n, 'cup') so one reads 1 cup.",
    ...(controls.length ? [`- ${controls.join("; ").replace(/^./, (c) => c.toUpperCase())}.`] : []),
    `- A request to restyle (dark mode${scale ? "" : ", bigger text"}) isn't for the interface: its theme and sizes follow the app. Keep the interface as it was and never write the request into it.`,
  ];
}

/** The guide in sections, in order. languageGuide() joins them with blank lines. */
export function guideSections(registry: Registry, opts: GuideOptions = {}): GuideSection[] {
  if (opts.capabilities) return assembleGuide(registry, opts.capabilities, opts).sections;
  const ctx = context(registry, opts);
  if (ctx.mode === "report") return [{ name: "report", text: reportGuide(REPORT_FALLBACK) }, ...(opts.notes?.trim() ? [{ name: "notes", text: `ABOUT THIS APP\n${opts.notes.trim()}` }] : [])];
  return ctx.mode === "compact" ? compactSections(ctx) : fullSections(ctx);
}

export function languageGuide(registry: Registry, opts: GuideOptions = {}): string {
  return guideSections(registry, opts).map((s) => s.text).join("\n\n");
}

/** What a guide covers, for reports: its mode, profile, elements and size. */
export interface GuideInfo {
  mode: GuideMode;
  profile: string;
  components: readonly string[];
  chars: number;
  /** Characters / 4: a rough estimate, not a tokenizer count. */
  estimatedTokens: number;
}

export function describeGuide(registry: Registry, opts: GuideOptions = {}): GuideInfo {
  const profile = resolveProfile(registry, opts.profile);
  const chars = languageGuide(registry, opts).length;
  return { mode: opts.mode ?? "full", profile: profile.name, components: profile.types, chars, estimatedTokens: Math.round(chars / 4) };
}

/**
 * A component as a host with these features on sees it: props of features that are off left out.
 * pictures shows only image's quiet props; chart's and text's are explained by the scale section.
 */
function withProps(c: ComponentDef, behavior: boolean, pictures = false): ComponentDef {
  let props = propsFor(c.props, behavior);
  // Props said once on another element aren't repeated here.
  if (Object.values(props).some((d) => d.unlisted)) props = Object.fromEntries(Object.entries(props).filter(([, d]) => !d.unlisted));
  // Props (and children) a component keeps quiet are left out until a guide asks for them.
  const quiet = pictures && c.type === "image" ? (c.quiet ?? []).filter((n) => c.props?.[n]?.optIn) : c.quiet ?? [];
  if (quiet.length) props = Object.fromEntries(Object.entries(props).filter(([n]) => !quiet.includes(n)));
  const hideKids = quiet.includes("children");
  if (props === c.props && !hideKids) return c;
  const { children: _kids, ...rest } = c;
  return hideKids ? { ...rest, props } : { ...c, props };
}

/** What the full guide says about rules (behavior on). */
function behaviorSection(scenes: boolean): string {
  return `CHANGING BY ITSELF (timers, countdowns, simulations)
- every 1s if={running && left > 0} do=dec:left  One unindented line: runs do= every interval (16ms to 60s) while if= holds, starting once the screen is complete.
- do= only changes state (inc, dec, toggle, set, add, remove, clear), in order, each seeing the last: do="inc:vy:{9.8*0.03};set:y:{min(260, y + vy*0.03)}". dec stops at 0; write set:y:{y - 5} to go below. sin, cos, tan, atan2, sqrt, clamp and lerp work here.
- Let people stop it: if={running} and a button "Pause" on=toggle:running.
- Never use it to show data.${scenes ? " For motion that repeats, a scene's t is simpler." : ""}`;
}
