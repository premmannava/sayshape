/**
 * Currency shows exactly one sign. Models naturally write "${money(x)}", and
 * money() adds the sign itself, which showed $$1,250.00. Data also arrives
 * already formatted ("$1,250.00"), which money() showed as a dash.
 */
import { describe, expect, it } from "vitest";
import { evaluate, interpolate, moneyIn } from "../src/expr";
import { currencyIn } from "../src/currency";
import { parse } from "../src/parser";
import { Registry } from "../src/registry";
import { coreComponents } from "../src/components";
import { Store } from "../src/state";
import { render } from "../src/testing";
import type { Value } from "../src/types";

const registry = new Registry();
for (const c of coreComponents) registry.register(c);

const store = new Store();
store.set("n", 1250);
store.set("neg", -84.1);
store.set("big", 250000);
store.set("text", "$1,250.00");
store.set("plain", "1,000");
store.set("eur", 12.5);
store.set("none", null as unknown as Value);
const show = (s: string) => interpolate(s, store.scope);
const val = (src: string) => {
  const r = evaluate(src, store.scope);
  if (!r.ok) throw new Error(r.error);
  return r.value;
};

describe("one currency sign", () => {
  it("drops a $ written before money()", () => {
    expect(show("${money(n)}")).toBe("$1,250.00");
    expect(show("Total: ${money(big)}")).toBe("Total: $250,000.00");
    expect(show("${money(neg)}")).toBe("-$84.10");
  });

  it("leaves correct specs alone", () => {
    expect(show("{money(n)}")).toBe("$1,250.00");
    expect(show("${n}")).toBe("$1250");
    expect(show("${number(n)}")).toBe("$1,250");
    expect(show("Cost $5")).toBe("Cost $5");
  });

  it("leaves cents out when asked for no decimals, in dollars or another currency", () => {
    store.set("pay", 2275.44);
    expect(show("{money(pay, 0)}")).toBe("$2,275");
    expect(show("{money(pay)}")).toBe("$2,275.44");
    expect(show("{money(pay, 'EUR', 0)}")).toBe("€2,275");
    expect(show("{money(pay, 1)}")).toBe("$2,275.4");
    expect(evaluate("money(pay, 'EUR', 0, 1)", store.scope).ok).toBe(false);
  });

  it("only drops a matching sign", () => {
    expect(show("€{money(eur, 'EUR')}")).toBe("€12.50");
    expect(show("${money(eur, 'EUR')}")).toBe("$€12.50");
  });

  it("drops it before compact with a currency too", () => {
    expect(show("${compact(big, 'USD')}")).toBe("$250K");
  });

  it("reads amounts that are already formatted", () => {
    expect(val("money(text)")).toBe("$1,250.00");
    expect(val("money(plain)")).toBe("$1,000.00");
    expect(val("money('-$84.10')")).toBe("-$84.10");
    expect(val("number('$2,400')")).toBe("2,400");
    expect(val("compact('$250,000', 'USD')")).toBe("$250K");
  });

  it("still shows a dash for what isn't an amount", () => {
    expect(show("{money(none)}")).toBe("$0.00");
    expect(show("{money('abc')}")).toBe("—");
    expect(show("{money('1,2,3')}")).toBe("—");
  });

  it("shows one sign in a stat and a table", () => {
    const r = render(`state rev=1250 rows=[{name: "Laptop", price: 1200}]
stat label="Revenue" value="\${money(rev)}"
each items=rows as=r
  text "{r.name} \${money(r.price)}"`, { width: 400 });
    const texts = r.text();
    expect(texts).toContain("$1,250.00");
    expect(texts).toContain("Laptop $1,200.00");
    expect(texts.join(" ")).not.toContain("$$");
  });
});

describe("nothing to fix", () => {
  // The sign shows once (see above), so a sign before money() is accepted as written.
  it("accepts a sign before money() in text and props, as models often write it", () => {
    expect(parse(`state a=1
text "Total \${money(a)}"
stat label="Rev" value="\${money(a)}"`, registry).diagnostics).toEqual([]);
  });
});

describe("currencies other than the dollar", () => {
  const texts = (spec: string, presets = false) => {
    const ui = render(spec, { width: 600, presets });
    expect(ui.diagnostics).toEqual([]);
    const out = ui.drawOps.filter((o) => o.op === "fillText").map((o) => String(o.args[0]));
    ui.destroy();
    return out;
  };
  const ROWS = `[{id: 1, city: "Berlin", stage: "Won", amount: 1200, goal: 2000}, {id: 2, city: "Paris", stage: "Lead", amount: 800, goal: 1000}]`;

  it("format= takes a currency's code on every element that shows money", () => {
    for (const el of [
      `table items=s\n  table-column field=city\n  table-column field=amount format=EUR`,
      `chart "Sales" kind=bar items=s x=city y=amount format=EUR`,
      `chart "Sales" kind=donut items=s x=city y=amount format=eur`,
      `chart "Sales" kind=bullet items=s x=city y=amount target=goal format=EUR`,
      `board items=s stage=stage title=city value=amount format=EUR sum=amount`,
      `tree items=s id=id label=city value=amount format=EUR`,
      `compare items=s name=city\n  compare-row "Amount" field=amount format=EUR`,
      `meter "Budget" value=1200 max=2000 format=EUR`,
    ]) {
      const shown = texts(`state s=${ROWS}\n${el}\n`).join(" ");
      expect(shown, el).toContain("€1,200");
      expect(shown, el).not.toContain("$");
    }
  });

  it("says a word that isn't a format or a currency is wrong", () => {
    const p = parse(`state s=${ROWS}\ntable items=s\n  table-column field=amount format=euros\n`, registry);
    expect(p.diagnostics[0]!.message).toBe(`format should be one of text, number, money, percent, date, compact, link, image, or a currency's code like EUR; got "euros"`);
  });

  it("reads format=money and money() in the one currency a spec shows", () => {
    const shown = texts(`state s=${ROWS}\nderive total={money(sum(s, 'amount'), 0)}\ntext "Total {total}"\ntext "First {money(s[0].amount)}"\ntable "Deals (€)" items=s\n  table-column field=city\n  table-column field=amount format=money\n`);
    expect(shown).toEqual(expect.arrayContaining(["Total €2,000", "First €1,200.00", "€1,200", "€800"]));
  });

  it("keeps dollars when a spec shows the dollar, or no currency", () => {
    expect(texts(`state s=${ROWS}\ntext "$1 is about €0.92"\ntable items=s\n  table-column field=amount format=money\n`)).toContain("$1,200");
    expect(texts(`state s=${ROWS}\ntable items=s\n  table-column field=amount format=money\n`)).toContain("$1,200");
  });

  it("dresses a column whose header names its currency", () => {
    expect(texts(`state s=${ROWS}\ntable items=s\n  table-column "City" field=city\n  table-column "Amount (₹)" field=amount\n`)).toContain("₹1,200");
  });

  it("a report follows its amounts' own currency, or currency=", () => {
    const own = texts(`report "Sales" data=s\n  sum amount\n  bar city amount\n  table city amount\nstate s=[{city: "Pune", amount: "₹1,25,000"}, {city: "Delhi", amount: "₹98,000"}]\n`, true);
    expect(own).toEqual(expect.arrayContaining(["₹223K", "₹125,000", "₹1,25,000"]));
    const told = texts(`report "Sales" data=s currency=EUR\n  sum amount\n  table city amount\nstate s=${ROWS}\n`, true);
    expect(told).toEqual(expect.arrayContaining(["€2K", "€1,200"]));
    expect([...own, ...told].join(" ")).not.toContain("$");
  });

  it("finds the one currency in a text", () => {
    expect(["€5", "Amount (GBP)", "Rs 500", "¥900", "¥900 CNY", "₩100"].map(currencyIn)).toEqual(["EUR", "GBP", "INR", "JPY", "CNY", "KRW"]);
    expect(["$5", "5", "€5 or £4", "Europe, Rsvp, INRIX"].map(currencyIn)).toEqual(["USD", undefined, undefined, undefined]);
  });

  it("gives money() a currency only where it has none", () => {
    expect(moneyIn("money(a) + ' ' + money(sum(b, 'c'), 0)", "EUR")).toBe("money(a, 'EUR') + ' ' + money(sum(b, 'c'), 'EUR', 0)");
    for (const same of ["money(a, 'USD')", "money(a, cur)", "money()", "'money(a)'", "money(a"]) expect(moneyIn(same, "EUR")).toBe(same);
  });
});
