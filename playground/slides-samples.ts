/** Samples for the deck and slide elements, shown in the playground with no query parameter. */
import type { Sample } from "./samples";

/** A quarterly business review in five slides: stats, a chart, a list and a timeline. */
export const Q3_REVIEW = `state page=0
state months=[{month: "Jul", revenue: 1.48, target: 1.4}, {month: "Aug", revenue: 1.59, target: 1.5}, {month: "Sep", revenue: 1.75, target: 1.6}]
deck bind=page
  slide "Q3 business review" layout=title
    text "Revenue is up 18% on last year, and every month beat its target." style=lead tone=muted
    text "Northwind Outfitters · October 2026" style=caption tone=muted
  slide "Three numbers that sum up the quarter"
    grid min=220
      card
        stat label="Revenue" value="$4.82M" change="+18%"
      card
        stat label="New customers" value="312" change="+9%"
      card
        stat label="Churn" value="2.1%" change="-0.4 pts" good=down
  slide "Every month beat its target"
    chart kind=bar items=months x=month y=revenue,target labels="Revenue ($M),Target ($M)"
  slide "What drove it"
    list
      list-item "Trail packs sold out twice" detail="Restocked in 9 days instead of 21" icon=check
      list-item "Wholesale grew to 40 stores" detail="Up from 26 at the end of Q2" icon=check
      list-item "Returns fell to 4%" detail="New size guide on every product page" icon=check
  slide "What we do next"
    timeline
      step "Hire two in support" time="Nov" status=current
      step "Open the Denver warehouse" time="Dec" status=upcoming
      step "Launch the winter line" time="Jan" status=upcoming`;

/** Every slide layout in one deck. */
const FULL_DECK = `state page=0
state regions=[{region: "West", revenue: 1920000}, {region: "South", revenue: 1240000}, {region: "East", revenue: 980000}, {region: "North", revenue: 680000}]
state months=[{month: "Apr", revenue: 1420000}, {month: "May", revenue: 1470000}, {month: "Jun", revenue: 1580000}, {month: "Jul", revenue: 1510000}, {month: "Aug", revenue: 1560000}, {month: "Sep", revenue: 1750000}]
deck bind=page footer="Northwind"
  slide "Q3 business review" layout=title subtitle="October 2026"
  slide "What we'll cover" layout=agenda
  slide "Revenue this quarter" layout=number value="$4.82M" change="+18%" subtitle="From $4.08M a year ago"
  slide "The West brings in two of every five dollars" layout=split subtitle="$1.92M of $4.82M came from the West. The South was next with $1.24M."
    chart kind=bar items=regions x=region y=revenue labels="Revenue" format=money highlight="West" values=true
  slide "September was our best month yet"
    chart kind=line items=months x=month y=revenue labels="Revenue" format=money
  slide "Support replies three times faster" layout=compare before="9 h; First reply in June" after="3 h; First reply in September"
  slide "Our people" layout=section subtitle="Who made it happen"
  slide "We stopped guessing which orders were late. Now the screen just tells us." layout=quote subtitle="Dana Ortiz, warehouse lead"
  slide "What drove it"
    list
      list-item "Trail packs sold out twice" detail="Restocked in 9 days instead of 21" icon=check
      list-item "Wholesale grew to 40 stores" detail="Up from 26 at the end of Q2" icon=check
      list-item "Returns fell to 4%" detail="New size guide on every product page" icon=check
  slide "What we do next" layout=steps points="Hire two people in support | November; Open the Denver warehouse | December; Start the partner program | January"`;

const POSTER = `subtitle="Sixty food stalls, live music and hot chocolate" brand="Northwind" details="Saturday, January 16; 5 pm to 11 pm; Heritage Square, Phoenix"`;

const MENU = "Dosas:; Plain dosa | $7 | Crisp rice and lentil crepe; Masala dosa | $9 | Filled with spiced potato and onion; Mysore masala dosa | $10 | Red chili chutney and potato; Ghee roast | $11 | Extra thin and extra crisp; Sides:; Idli | $6 | Three steamed rice cakes; Medu vada | $6 | Two lentil fritters; Sambar | $3; Drinks:; Filter coffee | $4; Masala chai | $3; Mango lassi | $5";

export const slideSamples: Record<string, Sample> = {
  fullDeck: {
    label: "Every slide layout (slides)",
    prompt: "Make a ten-slide deck for our Q3 business review, with a chart, a before and after, a quote and next steps.",
    spec: FULL_DECK,
  },
  posters: {
    label: "Four posters (design)",
    prompt: "Make a poster for our winter night market, in four styles.",
    spec: `grid min=220 gap=16
${["calm", "bold", "elegant", "playful"].map((mood) => `  design "Winter Night Market" size=poster layout=cover mood=${mood} ${POSTER}`).join("\n")}`,
  },
  posts: {
    label: "Social posts in four shapes (design)",
    prompt: "Make a social post for our Denver opening: square, portrait, story and wide.",
    spec: `grid min=240 gap=16
${["square", "portrait", "story", "wide"].map((ratio) => `  design "We just opened in Denver" size=social-post ratio=${ratio} subtitle="Next-day delivery now covers all of Colorado" brand="Northwind" details="northwind.com/denver"`).join("\n")}`,
  },
  businessCard: {
    label: "Business card (design)",
    prompt: "Make a business card for Maya Chen, front and back.",
    spec: `row gap=20 wrap=true
  design "Maya Chen" size=business-card subtitle="Head of Sales" brand="Northwind" details="maya@northwind.com; +1 602 555 0142; northwind.com"
  design "Northwind" size=business-card layout=cover subtitle="Fresh food, moved fast"`,
  },
  invitations: {
    label: "Invitations (design)",
    prompt: "Make a wedding invitation and a kid's birthday invitation.",
    spec: `grid min=260 gap=16
  design "Maya & Daniel" size=invitation intro="Together with their families" subtitle="invite you to celebrate their wedding" details="Saturday, June 12, 2027; 4 in the afternoon; Desert Botanical Garden, Phoenix"
  design "Maya & Daniel" size=invitation layout=clean intro="Together with their families" subtitle="invite you to celebrate their wedding" details="Saturday, June 12, 2027; 4 in the afternoon; Desert Botanical Garden, Phoenix"
  design "Aarav turns five" size=invitation mood=playful subtitle="Cake, games and a very big bouncy castle" details="Sunday, March 7; 2 pm to 5 pm; 418 Willow Lane"`,
  },
  menus: {
    label: "Menu with prices (design)",
    prompt: "Make a menu for our dosa stall, in two styles.",
    spec: `grid min=340 gap=16
${['', ' layout=clean mood=elegant'].map((look) => `  design "Dosa Corner" size=menu${look} subtitle="Fresh off the griddle, every Saturday" items="${MENU}" details="Saturdays, 8 am to 1 pm; Uptown Farmers Market"`).join("\n")}`,
  },
  certificate: {
    label: "Certificate (design)",
    prompt: "Make a certificate for Priya Raman, who finished our Product Design course.",
    spec: `design "Priya Raman" size=certificate intro="Certificate of completion" subtitle="for completing the twelve-week Product Design course" brand="Northwind Academy" details="December 18, 2026; Elena Ortiz, Director"`,
  },
  tickets: {
    label: "Event tickets (design)",
    prompt: "Make a ticket for our winter night market, in three styles.",
    spec: `stack gap=16
${["", " layout=cover mood=elegant", " mood=bold"].map((look) => `  design "Winter Night Market" size=ticket${look} intro="Admit one" subtitle="Food stalls, live music and hot chocolate" brand="Northwind" details="Sat, January 16; 5 pm to 11 pm; Heritage Square"`).join("\n")}`,
  },
  q3Review: {
    label: "Q3 business review (slides)",
    prompt: "Make a short slide deck for our Q3 business review: the headline, three key numbers, revenue against target by month, what drove it, and what we do next.",
    spec: Q3_REVIEW,
  },
};
