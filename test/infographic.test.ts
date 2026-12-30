import { describe, expect, it } from "vitest";
import { assembleGuide } from "../src/capabilities";
import { coreComponents } from "../src/components";
import { INFOGRAPHIC_EXAMPLES, infographicSyntax } from "../src/components/infographic/guide";
import { cutsFor, pictureFor, PICTURE_NAMES } from "../src/components/infographic/pictures";
import { countries, countryFor } from "../src/components/infographic/world";
import { KINDS } from "../src/components/infographic/parts";
import { parse } from "../src/parser";
import { Registry } from "../src/registry";

const registry = new Registry(coreComponents);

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
