/**
 * The specs the landing page plays and renders with the real engine: the
 * hero's dinner bill split, which streams in line by line, and the four
 * example answers in the gallery below it.
 *
 * They are saved answers, written the way a model would write them; no model
 * runs on the site. test/home.test.ts checks that each one parses with no
 * problems, streams line by line, and that its controls and numbers work.
 */
import type { PresetId } from "../../playground/appearance/presets";

/** A look for a demo: a playground preset, light/dark following the site unless pinned. */
export interface Look {
  preset: PresetId;
  /** Keep this scheme whatever the site's light/dark setting. */
  scheme?: "light" | "dark";
  /** A custom accent, as an app with its own brand color would set. */
  accent?: string;
}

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
  {
    id: "insurance",
    kind: "Insurance plans",
    ask: "Compare these three insurance plans and help me pick one.",
    look: { preset: "blue" },
    spec: `state year="Medium" plans=[{plan: "Bronze", premium: 289, deductible: 6500, visit: 60, network: "Narrow"}, {plan: "Silver", premium: 412, deductible: 2000, visit: 30, network: "Broad"}, {plan: "Gold", premium: 498, deductible: 750, visit: 15, network: "Broad"}]
derive claim={year == "Low" ? 0 : year == "Medium" ? 4000 : 15000}
derive visits={year == "Low" ? 3 : year == "Medium" ? 8 : 15}
derive costs=[{plan: "Bronze", premiums: 289 * 12, care: min(6500, claim) + visits * 60}, {plan: "Silver", premiums: 412 * 12, care: min(2000, claim) + visits * 30}, {plan: "Gold", premiums: 498 * 12, care: min(750, claim) + visits * 15}]
derive totals=[{plan: "Bronze", total: 289 * 12 + min(6500, claim) + visits * 60}, {plan: "Silver", total: 412 * 12 + min(2000, claim) + visits * 30}, {plan: "Gold", total: 498 * 12 + min(750, claim) + visits * 15}]
derive best={first(sort(totals, 'total', 'asc'))}
segmented label="How much care do you expect this year?" bind=year options="Low,Medium,High"
callout "{best.plan} costs least in a {lower(year)} year" detail="{money(best.total)} for the year, premiums and care together" tone=good icon=true
grid min=320
  compare items=plans name=plan pick={best.plan}
    compare-row "Monthly premium" field=premium format=money best=low
    compare-row "Deductible" field=deductible format=money best=low
    compare-row "Doctor visit" field=visit format=money best=low
    compare-row "Network" field=network
  chart "Your year, all in" kind=stacked items=costs x=plan y=premiums,care labels="Premiums,Your care" format=money
button "Choose {best.plan}" on=emit:choose`,
  },
  {
    id: "latency",
    kind: "Slow API",
    ask: "Why are our API response times getting worse?",
    look: { preset: "studio", scheme: "dark" },
    spec: `state range="7 days" week=[{day: "Nov 3", p95: 212, target: 300, errors: 4}, {day: "Nov 4", p95: 220, target: 300, errors: 5}, {day: "Nov 5", p95: 208, target: 300, errors: 4}, {day: "Nov 6", p95: 231, target: 300, errors: 6}, {day: "Nov 7", p95: 452, target: 300, errors: 21}, {day: "Nov 8", p95: 476, target: 300, errors: 24}, {day: "Nov 9", p95: 318, target: 300, errors: 12}] month=[{day: "Oct 13", p95: 205, target: 300, errors: 4}, {day: "Oct 20", p95: 214, target: 300, errors: 5}, {day: "Oct 27", p95: 209, target: 300, errors: 4}, {day: "Nov 3", p95: 302, target: 300, errors: 11}] byEndpoint=[{endpoint: "/checkout", day: "Nov 6", p95: 240}, {endpoint: "/checkout", day: "Nov 7", p95: 690}, {endpoint: "/checkout", day: "Nov 8", p95: 720}, {endpoint: "/search", day: "Nov 6", p95: 180}, {endpoint: "/search", day: "Nov 7", p95: 210}, {endpoint: "/search", day: "Nov 8", p95: 205}, {endpoint: "/login", day: "Nov 6", p95: 120}, {endpoint: "/login", day: "Nov 7", p95: 130}, {endpoint: "/login", day: "Nov 8", p95: 125}]
derive shown={range == "7 days" ? week : month}
segmented bind=range options="7 days,30 days"
grid min=150
  stat label="p95 now" value="318 ms" change="+41%" trend=up good=down
  stat label="Errors per 1,000" value="12" change="+8" trend=up good=down
  meter "Error budget used" kind=gauge value=72 max=100 bands="50,80" good=down
callout "/checkout slowed down after the 2.14 deploy" detail="Its p95 tripled on Nov 7 and 8; search and login stayed flat" tone=warn icon=true
chart "p95 against the 300 ms target" kind=line items=shown x=day y=p95,target labels="p95 (ms),Target"
grid min=260
  chart "Errors per 1,000 requests" kind=bar items=shown x=day y=errors
  chart "p95 by endpoint (ms)" kind=heatmap items=byEndpoint x=day rows=endpoint y=p95`,
  },
  {
    id: "trip",
    kind: "Weekend trip",
    ask: "Plan a weekend in Sedona for four people.",
    look: { preset: "purple" },
    spec: `state nights=2 people=4 day="sat" stops=[{name: "Pink jeep tour, Sedona", cost: 95, on: true}, {name: "Jerome ghost town", cost: 0, on: true}, {name: "Lowell Observatory, Flagstaff", cost: 30, on: true}, {name: "Grand Canyon South Rim", cost: 0, on: false}]
derive extras={sum(filter(stops, 'on', true), 'cost') * people}
derive hotel={nights * 245}
derive food={nights * people * 60}
derive breakdown=[{part: "Hotel", amount: hotel}, {part: "Food", amount: food}, {part: "Activities", amount: extras}]
text "Sedona weekend" style=title
grid min=160
  stepper "Nights" bind=nights min=1 max=5
  stepper "People" bind=people min=1 max=8
  stat label="Trip total" value={money(hotel + food + extras)}
  stat label="Per person" value={money((hotel + food + extras) / people)}
grid min=280
  column
    tabs bind=day
      tab "Saturday" value=sat
        timeline
          step "Pink jeep tour" detail="Two hours on the red rock trails east of town" time="9:00"
          step "Lunch in Jerome" detail="The old mining town on the hill, 40 minutes away" time="12:30"
          step "Sunset at Airport Mesa" detail="Back in Sedona; a short walk up to the overlook" time="17:15"
      tab "Sunday" value=sun
        timeline
          step "Grand Canyon South Rim" detail="Optional: about 2 hours each way, leave early" time="7:30"
          step "Lunch in Flagstaff" detail="On the way back down" time="13:00"
          step "Lowell Observatory" detail="Evening telescope viewing, then 45 minutes home" time="19:00"
    chart "Where the money goes" kind=bar items=breakdown x=part y=amount format=money
  column
    text "Activities" style=lead
    each items=stops as=s
      check "{s.name}{s.cost ? ' · ' + money(s.cost) + ' each' : ' · free'}" bind=s.on`,
  },
  {
    id: "orders",
    kind: "Late orders",
    ask: "Show our open orders and help me find delayed shipments.",
    look: { preset: "neutral" },
    spec: `state show="All" sel="A-1047" orders=[{id: "A-1042", customer: "Northwind", city: "Denver", due: "Nov 6", status: "Delayed", stage: 2}, {id: "A-1043", customer: "Bluebird Co", city: "Austin", due: "Nov 9", status: "On time", stage: 3}, {id: "A-1047", customer: "Kestrel", city: "Chicago", due: "Nov 5", status: "Delayed", stage: 2}, {id: "A-1051", customer: "Harbor & Pine", city: "Seattle", due: "Nov 11", status: "On time", stage: 1}, {id: "A-1052", customer: "Larkspur", city: "Atlanta", due: "Nov 7", status: "Delayed", stage: 3}, {id: "A-1055", customer: "Juniper Labs", city: "Phoenix", due: "Nov 12", status: "On time", stage: 1}]
derive shown={show == "All" ? orders : filter(orders, 'status', show)}
derive o={find(orders, 'id', sel)}
grid min=90
  stat label="Open orders" value={count(orders)}
  stat label="Delayed" value={count(orders, 'status', 'Delayed')}
  stat label="On time" value="{round(count(orders, 'status', 'On time') / count(orders) * 100)}%"
segmented bind=show options="All,Delayed,On time"
grid min=280
  column
    details "{o.id} · {o.customer}" subtitle="{o.city} · due {o.due}"
      detail "Status" value={o.status} tone={o.status == "Delayed" ? "bad" : "good"}
    timeline
      step "Packed" status={o.stage >= 1 ? "done" : "upcoming"}
      step "Left the warehouse" status={o.stage >= 2 ? (o.stage == 2 ? "current" : "done") : "upcoming"}
      step "Out for delivery" status={o.stage >= 3 ? "current" : "upcoming"}
      step "Delivered" status=upcoming
    button "Email the delayed customers" on=emit:email
  list
    each items=shown as=s
      list-item "{s.id} · {s.customer}" detail="{s.city} · due {s.due}" on=set:sel:{s.id}
        badge "{s.status}" tone={s.status == "Delayed" ? "bad" : "good"}`,
  },
];
