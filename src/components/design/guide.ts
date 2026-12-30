/**
 * What a model reads to write a design (the "design" capability, src/capabilities.ts, and
 * GuideOptions.design). Sent only when a design is asked for, so it can hold a whole answer:
 * every size, the words each one takes and examples to copy. test/design.test.ts checks it
 * against the element's own props and parses the examples.
 */
export const DESIGN_EXAMPLES = [
  `design "Maya Chen" size=business-card subtitle="Head of Sales" brand="Northwind" details="maya@northwind.com; +1 602 555 0142; northwind.com"`,
  `design "Casa Flora" size=menu mood=elegant subtitle="Lunch, every day" items="Starters:; Corn soup | $9 | Roasted corn and lime; House salad | $8; Mains:; Fish tacos | $16 | Three, with slaw" details="11 am to 3 pm; 210 Main Street"`,
  `design "Maya & Daniel" size=invitation intro="Together with their families" subtitle="invite you to celebrate their wedding" details="Saturday, June 12; 4 in the afternoon; Desert Botanical Garden"`,
  `grid min=260
  design "Winter Night Market" size=poster mood=bold brand="Northwind" subtitle="Food stalls and live music" details="Saturday, January 16; 5 pm to 11 pm; Heritage Square"
  design "Winter Night Market" size=poster mood=elegant brand="Northwind" subtitle="Food stalls and live music" details="Saturday, January 16; 5 pm to 11 pm; Heritage Square"`,
] as const;

export function designSyntax(): string {
  return `DESIGN: one line draws one finished piece. You give the words and what it is; it chooses the type sizes, places, art and colors, so never add cards, titles, images or colors around it.
- design "Main words" size=... subtitle="..." brand="..." details="one; two; three"
- size= and its main words: business-card (the person's name), poster and social-post (the event or offer), invitation (who or what it's for), menu (the place's name), certificate (who gets it), ticket (the event).
- subtitle= the line under them: a job title, what the event is, what the certificate is for. intro= the line above: "Together with their families", "Certificate of completion", or "Admit one" on a ticket's stub.
- brand= the company. details= contact lines, or the date, time and place, separated by semicolons, short ones first. On a certificate: the date, then each signer, like "Elena Ortiz, Director".
- items= only on a menu: "Heading:" or "Name | price | short note", separated by semicolons, all in one items=. About 24 with notes fit; more go in a second menu.
- ratio= only on a social-post: square (usual), portrait, story or wide.
- layout=split|clean|cover (color beside the words, plain, or full color): leave it out unless asked. A card's back is a second design with layout=cover and the company's name.
- mood=calm|bold|elegant|playful sets the art and the typeface; pick the one that suits the subject. type=modern|serif|condensed|rounded only to change the typeface. variant=2, 3... is another look for the same words.
- photo= only an address they gave or that is sure to work.
- Main words are short, in sentence case. Use the facts they gave; leave out a date, price, phone or address you don't know, and say what's missing in your reply. When they ask for prices or a sample without giving any, use example ones and say they're examples.
- Options to choose from, or a front and back: several designs in a grid min=260 (min=420 for tickets and certificates), each with another mood or variant.

DESIGN EXAMPLES
${DESIGN_EXAMPLES.join("\n\n")}`;
}
