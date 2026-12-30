import { describe, expect, it } from "vitest";
import { assembleGuide } from "../src/capabilities";
import { coreComponents } from "../src/components";
import { INFOGRAPHIC_EXAMPLES, infographicSyntax } from "../src/components/infographic/guide";
import { cutsFor, pictureFor, PICTURE_NAMES } from "../src/components/infographic/pictures";
import { countries, countryFor } from "../src/components/infographic/world";
import { KINDS } from "../src/components/infographic/parts";
import { parse } from "../src/parser";
import { Registry } from "../src/registry";
import { render } from "../src/testing";

const registry = new Registry(coreComponents);

const SALES = `state sales=[{month: "Jan", item: "Tents", amount: 4200}, {month: "Feb", item: "Boots; high", amount: 6100}, {month: "Feb", item: "Tents", amount: 2500}]\n`;
const words = (ui: ReturnType<typeof render>) => ui.drawOps.filter((o) => o.op === "fillText").map((o) => String(o.args[0]));
const draw = (spec: string, width = 640) => render(spec, { width, components: coreComponents });

describe("infographic figures from data", () => {
  it("reads rows, formats their amounts and keeps text with a ; whole", () => {
    const ui = draw(`${SALES}infographic "Sales"\n  part "What sold" kind=bars rows={group(sales, 'item', 'amount')} fields="item | amount" format=money\n`);
    expect(ui.diagnostics).toEqual([]);
    expect(words(ui)).toEqual(expect.arrayContaining(["Tents", "$6,700", "Boots; high", "$6,100"]));
  });
  it("takes the name and the total when fields= is left out", () => {
    expect(words(draw(`${SALES}infographic "Sales"\n  part "By month" kind=bars rows={group(sales, 'month', 'amount')} format=money\n`))).toEqual(expect.arrayContaining(["Feb", "$8,600"]));
  });
  it("writes whole money without cents in a figure", () => {
    expect(words(draw(`${SALES}infographic "Sales"\n  part "in all" kind=number value="{money(sum(sales, 'amount'))}"\n`))).toContain("$12,800");
  });
  it("writes months as people do, and never cuts an amount off or breaks a word", () => {
    const rows = (year: number) => `state all=[{m: "2026-01", n: 4275}, {m: "2026-02", n: 1540.5}, {m: "${year}-03", n: 840.5}, {m: "${year}-04", n: 640}]\ninfographic "Sales"\n  part "By month" kind=split rows=all fields="m | n" format=money\n`;
    expect(words(draw(rows(2026))).join(" ")).toMatch(/Jan \$4,275 .*Mar \$841/);
    expect(words(draw(rows(2027))).join(" ")).toContain("Jan 2026");
    expect(words(draw(`infographic "France"\n  part "Events" kind=steps items="Estates-General | a; Two | b; Three | c"\n`))).toContain("Estates-General");
  });
  it("puts the smallest shares together as Other, so the whole stays true", () => {
    const rows = [50, 40, 30, 20, 10, 5].map((n, i) => `{name: "P${i}", n: ${n}}`).join(", ");
    const said = words(draw(`state all=[${rows}]\ninfographic "Shares"\n  part "Parts" kind=split rows=all fields="name | n"\n`, 375)).join(" ");
    expect(said).toContain("Other 15");
    expect(said).not.toContain("P4");
  });
  it("says what's wrong with a field, a list or no rows, and never throws", () => {
    const why = (rows: string) => draw(`${SALES}infographic "Sales"\n  part "By month" kind=bars ${rows}\n`).warnings.join(" ");
    expect(why('rows=sales fields="month | total"')).toContain("no field total");
    expect(why("rows={count(sales)}")).toContain("needs a list");
    expect(why("rows={filter(sales, 'month', 'May')}")).toContain("no items");
  });
});

describe("study sheets", () => {
  it.each([640, 375])("draws words, questions and their answers at %i", (width) => {
    const ui = draw(`infographic "Cells"\n  part "Words" kind=terms items="Osmosis | Water moving through a membrane"\n  part "Test yourself" kind=quiz items="What powers a cell? | Mitochondria; What holds DNA? | The nucleus"\n`, width);
    expect(ui.diagnostics).toEqual([]);
    expect(words(ui)).toEqual(expect.arrayContaining(["Osmosis", "What holds DNA?", "Answers", "Mitochondria", "The nucleus"]));
  });
  it("leaves the answers out when there are none", () => {
    expect(words(draw(`infographic "Cells"\n  part "Test yourself" kind=quiz items="What powers a cell?"\n`))).not.toContain("Answers");
  });
});

describe("infographic", () => {
  it("parses every example in its guide with nothing to fix", () => {
    for (const spec of INFOGRAPHIC_EXAMPLES) expect(parse(spec + "\n", registry).diagnostics).toEqual([]);
  });
  it("teaches every kind and picture", () => {
    const guide = infographicSyntax();
    for (const kind of KINDS) expect(guide).toMatch(new RegExp(`- ${kind}:`));
    for (const name of PICTURE_NAMES) expect(guide).toContain(name);
  });
  it("cuts each picture so the pieces cover their shares", () => {
    for (const name of PICTURE_NAMES) {
      const [half, end] = cutsFor(name, [0.5, 0.5]);
      expect(half, name).toBeGreaterThan(20);
      expect(half, name).toBeLessThan(80);
      expect(end).toBe(100);
    }
    // A circle's half is its middle; a small share at the top of a round shape reaches further down than its number.
    expect(cutsFor("coin", [0.5, 0.5])[0]).toBeCloseTo(50, 0);
    expect(cutsFor("coin", [0.1, 0.9])[0]).toBeGreaterThan(15);
  });
  it("reads near names as pictures, then icons, and nothing for an unknown one", () => {
    expect(pictureFor("home")).toBe("house");
    expect(pictureFor("coins")).toBe("coin");
    expect(pictureFor("wallet")).toEqual({ icon: "wallet" });
    expect(pictureFor("")).toBeNull();
  });
  it("is taught only where designs are on, with its own short guide", () => {
    const on = assembleGuide(registry, ["infographic"], { design: true });
    expect(JSON.stringify(on)).toContain("INFOGRAPHIC: one tall picture");
    expect(JSON.stringify(on)).not.toContain("DESIGN: one line draws");
    expect(JSON.stringify(assembleGuide(registry, ["infographic"], {}))).not.toContain("INFOGRAPHIC: one tall picture");
  });
  it("knows countries by the names people write, and nothing that isn't one", () => {
    const names = (list: string[]) => list.map((n) => countryFor(n)?.name);
    expect(names(["USA", "UK", "UAE", "Türkiye", "Czech Republic", "South Korea", "Ivory Coast", "DRC", "Phoenix, US"])).toEqual(["United States", "United Kingdom", "United Arab Emirates", "Turkey", "Czechia", "South Korea", "Côte d'Ivoire", "DR Congo", "United States"]);
    expect(names(["Atlantis", "California", ""])).toEqual([undefined, undefined, undefined]);
  });
  it("reads every country on the map, tiny ones as a point", () => {
    expect(countries().length).toBeGreaterThan(200);
    for (const c of countries()) {
      expect(c.at.every(Number.isFinite), c.name).toBe(true);
      for (const r of c.rings) expect(r.length, c.name).toBeGreaterThan(5);
      if (c.rings.length) expect(c.at[0] >= c.box[0] && c.at[0] <= c.box[2] && c.at[1] >= c.box[1] && c.at[1] <= c.box[3], c.name).toBe(true);
    }
    expect(countryFor("Singapore")).toBeDefined();
  });
});
