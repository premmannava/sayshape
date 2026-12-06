/**
 * The specs the landing page plays and renders with the real engine: the
 * hero's dinner bill split, which streams in line by line, the short spec
 * shown in "How it works", and the four example answers in the gallery
 * (taken from catalog.ts).
 *
 * They are saved answers, written the way a model would write them; no model
 * runs on the site. test/home.test.ts checks that each one parses with no
 * problems, streams line by line, and that its controls and numbers work.
 */
import type { PresetId } from "../../playground/appearance/presets";
import { exampleById } from "./catalog";

/** A look for a demo: a playground preset, light/dark following the site unless pinned. */
export interface Look {
  preset: PresetId;
  /** Keep this scheme whatever the site's light/dark setting. */
  scheme?: "light" | "dark";
  /** A custom accent, as an app with its own brand color would set. */
  accent?: string;
}

// ---------------------------------------------------------------- how it works

/** The middle step of "How it works": what a model writes, shown as highlighted text (not drawn). */
export const howSpec = `state days=2 hikers=3
card
  text "Yosemite weekend" style=title
  row
    stat label="Days" value={days}
    stat label="Water (L)" value={days * hikers * 3}
  button "Add day" on=inc:days`;

// ---------------------------------------------------------------- hero

export const heroAsk = "Dinner was $186 for 5 of us, and two of us didn't drink. What does everyone owe?";

/**
 * Food ($132) splits five ways; drinks ($54) split among whoever had them
 * (everyone, if nobody did). Shares are rounded to cents and the first
 * person takes the leftover cent, so they always add up to the total.
 */
export const heroSpec = `state tip=20 people=[{name: "Maya", drinks: true}, {name: "Sam", drinks: true}, {name: "Priya", drinks: false}, {name: "Leo", drinks: false}, {name: "Ana", drinks: true}]
derive drinkers={count(people, 'drinks', true)}
derive total={round(186 * (1 + tip / 100), 2)}
derive raw={extend(people, 'p', {owes: round((drinkers ? 132 / 5 + (p.drinks ? 54 / drinkers : 0) : 186 / 5) * (1 + tip / 100), 2)})}
derive split={extend(raw, 'p', {owes: p.name == "Maya" ? round(p.owes + total - sum(raw, 'owes'), 2) : p.owes})}
text "Dinner for five" style=title
text "$132 of food split five ways, and $54 of drinks split between whoever had them." style=caption tone=muted
slider "Tip: {tip}%" bind=tip min=15 max=25 step=1
each items=people as=p
  row align=center
    text "{p.name}" weight=semibold
    switch "Drinks" bind=p.drinks
    text "{money(find(split, 'name', p.name).owes)}" align=right weight=semibold
grid min=120
  stat label="Bill" value="$186.00"
  stat label="Tip" value={money(total - 186)}
  stat label="Total" value={money(total)}`;

/** What the hero's cursor does once the answer is drawn: the tip down to 18%, then Leo had a drink after all. */
export const heroSteps = [
  { kind: "slide", bind: "tip", to: 18 },
  { kind: "toggle", index: 3 },
] as const;

// ---------------------------------------------------------------- showcases

export interface Showcase {
  id: string;
  /** A short name for its tab. */
  kind: string;
  /** The question a person asked. */
  ask: string;
  look: Look;
  spec: string;
}

export const showcases: Showcase[] = [
  showcase("weekend-away", "Weekend away", "Find us a place for a weekend away."),
  showcase("cafe-order", "Café order", "I'm at the corner café. What should I get?"),
  showcase("order-tracking", "Order tracking", "Where is my order?"),
  showcase("sales-this-week", "Sales this week", "How did sales go this week?"),
];

/** An everyday example from the gallery, in the default look, following the site's light/dark. */
function showcase(id: string, kind: string, ask: string): Showcase {
  const e = exampleById(id);
  if (!e) throw new Error(`no example "${id}" in catalog.ts`);
  return { id, kind, ask, look: { preset: "system" }, spec: e.spec };
}
