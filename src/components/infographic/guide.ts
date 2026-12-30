/**
 * What a model reads to write an infographic (the "infographic" capability). Sent only when one
 * is asked for. test/infographic.test.ts checks it against the elements' props and draws the examples.
 */
import { PICTURE_NAMES } from "./pictures";

export const INFOGRAPHIC_EXAMPLES = [
  `infographic "How a mortgage works" picture=house subtitle="A $350,000 loan over 30 years at 6.5%"
  part "Where your money goes" kind=fill picture=house items="Interest | $446,406 | Paid to the bank; Your loan | $350,000 | What you borrowed"
  part "Interest in each payment" kind=bars items="Year 1 | 85%; Year 10 | 74%; Year 20 | 49%; Year 30 | 3%"
  part "saved by paying $200 more a month" kind=number value="$108,097" note="And you finish six years sooner."`,
  `infographic "From cherry to cup" picture=cup mood=playful subtitle="Four steps behind your coffee"
  part "How it's made" kind=steps items="Pick | Cherries turn red | basket; Dry | Beans lose most of their water | sun; Roast | Heat brings out flavor | flame; Brew | Hot water, just off the boil | coffee"
  part "pounds of cherries make one pound of beans" kind=count value="5 to 1" picture="cherry; bean"`,
  `state sales=[{month: "Jan", item: "Tents", amount: 4200}, {month: "Feb", item: "Boots", amount: 6100}, {month: "Feb", item: "Tents", amount: 2500}]
derive byItem={sort(group(sales, 'item', 'amount'), 'amount', 'desc')}
infographic "{byItem[0].item} led sales" picture=growth subtitle="{count(sales)} orders, {money(sum(sales, 'amount'))} in all"
  part "Sales by month" kind=bars rows={group(sales, 'month', 'amount')} fields="month | amount" format=money
  part "What sold" kind=split rows=byItem fields="item | amount" format=money
  part "average order" kind=number value="{money(round(avg(sales, 'amount')))}"`,
] as const;

export function infographicSyntax(): string {
  return `INFOGRAPHIC: one tall picture that explains a topic. You write the words and numbers; it chooses the places, sizes, art and colors, so never add cards, charts, images or titles around it.
- infographic "Short title" picture=<name> subtitle="One line" mood=bold|elegant|playful (leave mood out for a plain, businesslike look)
- Then 2 to 4 indented lines: part "Heading" kind=... items="..." note="optional line". In items=, a ; separates items and a | separates an item's fields, so use neither inside words.

KINDS: choose the ones that let people SEE the answer, and mix them: at most one of steps, list and cycle, and at least one other kind whenever you know a true number, share or contrast.
- fill: shares of a whole, inside a picture. picture=<name> items="Name | 60% | note; ..." (2 to 4; amounts like $1,200 work too)
- split: shares of a whole, as one bar. items="Name | 50% | note | icon; ..." (2 to 5)
- count: value="3 of 10" with picture=<name>, or value="5 to 1" with picture="<name>; <name>". The heading says what it counts, e.g. "adults sleep too little".
- compare: 2 or 3 things side by side. items="Name | point | point | point; Name | point | ..." Good for allowed and not allowed, before and after, this or that.
- bars: sizes against each other or over time. items="Name | amount; ..." (3 to 8)
- steps: things done or happening in order. items="Name | note | icon; ..." (3 to 8)
- list: things with no order: tips, features, benefits, parts, types. items="Name | note | icon; ..." (3 to 8)
- cycle: steps that start over (seasons, habits, plan and review). items="Name | note | icon; ..." (3 to 6), picture=<name> for its middle. Not for things that end.
- timeline: dated events. items="1969 | Name | note; ..."
- figures: 3 to 6 results to report together. items="Revenue | $4.2M | Up 12% on last year; ..." (what | figure | note)
- map: countries on a world map. items="Brazil | 38% | note; ..." (country | amount | note; up to 100; amount and note optional). Countries only, by their usual English names, never cities or states.
- levels: moving between named levels over time. levels="Top; Middle; Low" axis="start; end" items="Low | 2; Top | 1; ..." (level | how long)
- terms: words and their meanings. items="Osmosis | Water moving through a membrane; ..." (3 to 10)
- quiz: questions to practice, answers listed under them. items="What gas do plants take in? | Carbon dioxide; ..." (3 to 8)
- number: one key figure, always last. value="7–9" (very short); the heading says what it counts, e.g. "hours a night".

A STUDY SHEET (to revise a topic): up to 5 parts: the idea as steps, list or another kind, then terms, then quiz last.

FROM DATA: when figures come from rows (a file, state or the app's data), never type them or add them up yourself.
- rows=<list> fields="name | amount" format=money in place of items=. fields= names the list's fields in the kind's order. Total rows with group(list, 'field', 'number field'), order with sort(list, 'amount', 'desc'), keep a few with take(list, 8).
- One figure goes in braces in any text: {money(sum(sales, 'amount'))}, {count(sales)}, {avg(sales, 'amount')}, {byItem[0].item}. Name a list you use twice with a derive line.
- A headline that names a winner reads it from the data too.

PICTURES: ${PICTURE_NAMES.join(", ")}. An icon's name works too.
ICONS: check x warning info clock arrow-up arrow-down refresh sun moon cloud droplet globe home building map dollar card cart package bar-chart percent tag briefcase file target bolt idea lock shield key user users calendar mail phone chat star trophy flag heart search settings edit eye database server code image music video mic laptop camera compass route send note activity gauge flame plant leaf bowl coffee bed car plane bus train

RULES
- Headings say something ("From budget to keys", not "The steps"). Notes under 10 words. Sentence case.
- Only facts and numbers you're sure of, in the right order; "about" goes in the note, not in value=. When a number is an example, say so in a note.

EXAMPLES
${INFOGRAPHIC_EXAMPLES.join("\n\n")}`;
}
