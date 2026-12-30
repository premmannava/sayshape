import { describe, expect, it } from "vitest";
import { coreComponents } from "../src/components";
import { DESIGN_EXAMPLES, designSyntax } from "../src/components/design/guide";
import { assembleGuide, languageMap } from "../src/capabilities";
import { walkBoxes } from "../src/layout";
import { languageGuide } from "../src/prompt";
import { Registry } from "../src/registry";
import type { Box } from "../src/types";
import { render } from "./teal";

const on = (spec: string, width = 900) => render(spec, { components: coreComponents, width });
const designs = (ui: ReturnType<typeof on>): Box[] => {
  const out: Box[] = [];
  walkBoxes(ui.sayshape.boxes!, (b) => { if (b.node.type === "design") out.push(b); });
  return out;
};
const POST = `subtitle="Next-day delivery now covers all of Colorado" brand="Northwind" details="northwind.com/denver; Open daily"`;
interface Laid { w: number; h: number; runs: Array<{ y: number; lh: number; lines: string[] }> }

describe("a social post's shapes", () => {
  it.each([["square", 1], ["portrait", 4 / 5], ["story", 9 / 16], ["wide", 1200 / 628]] as const)("%s is its shape in every layout, with every word on it", (ratio, shape) => {
    for (const layout of ["cover", "split", "clean"]) {
      const ui = on(`design "We just opened in Denver" size=social-post ratio=${ratio} layout=${layout} ${POST}`);
      expect(ui.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
      expect(ui.warnings).toEqual([]);
      const box = designs(ui)[0]!, d = box.data as unknown as Laid;
      expect(box.w / box.h).toBeCloseTo(shape, 2);
      const said = ui.text().join(" ");
      for (const word of ["Denver", "Colorado", "Northwind", "northwind.com/denver", "Open daily"]) expect(said, `${ratio} ${layout}`).toContain(word);
      // Nothing runs off, and a story keeps clear of the app's own buttons.
      const [top, bottom] = ratio === "story" ? [180, 1600 - 270] : [0, d.h];
      for (const r of d.runs) {
        expect(r.y - r.lh / 2).toBeGreaterThanOrEqual(top);
        expect(r.y + r.lh * (r.lines.length - 0.5)).toBeLessThanOrEqual(bottom);
      }
      ui.destroy();
    }
  });

  it("is square unless told otherwise, and says when another size is given a ratio", () => {
    const post = on(`design "Hello" size=social-post`);
    expect(designs(post)[0]!.w).toBeCloseTo(designs(post)[0]!.h, 3);
    post.destroy();
    const poster = on(`design "Hello" size=poster ratio=story`);
    expect(poster.warnings.join(" ")).toContain("only size=social-post takes");
    poster.destroy();
  });

  it.each(["square", "portrait", "story", "wide"])("keeps a long title clear of the company's name above it: %s", (ratio) => {
    const ui = on(`design "Annual Conference on Commercial Property Underwriting" size=social-post ratio=${ratio} subtitle="Three days of talks and workshops for underwriters, brokers and data teams" brand="Contoso" details="March 9 to 11; Phoenix Convention Center"`);
    const runs = (designs(ui)[0]!.data as unknown as Laid).runs;
    const brand = runs.find((r) => r.lines[0] === "Contoso")!, title = runs.find((r) => r.lines[0]!.startsWith("Annual"))!;
    expect(title.y - title.lh / 2).toBeGreaterThanOrEqual(brand.y + brand.lh / 2);
    expect(title.lines.join(" ")).toBe("Annual Conference on Commercial Property Underwriting");
    ui.destroy();
  });
});

interface Full extends Laid { runs: Array<{ x: number; y: number; lh: number; size: number; font: string; lines: string[]; right?: boolean; center?: boolean }> }
const laid = (ui: ReturnType<typeof on>): Full => designs(ui)[0]!.data as unknown as Full;
/** Every line stays on the page, and no two runs that share a column overlap. */
function tidy(d: Full, said = ""): void {
  for (const r of d.runs) {
    expect(r.y - r.lh / 2, `${said}: ${r.lines[0]}`).toBeGreaterThanOrEqual(0);
    expect(r.y + r.lh * (r.lines.length - 0.5), `${said}: ${r.lines[0]}`).toBeLessThanOrEqual(d.h);
  }
  d.runs.forEach((a, i) => d.runs.slice(i + 1).forEach((b) => {
    if (a.x !== b.x || !!a.right !== !!b.right || !!a.center !== !!b.center) return;
    const [up, low] = a.y < b.y ? [a, b] : [b, a];
    expect(low.y - low.lh / 2, `${said}: "${up.lines.at(-1)}" over "${low.lines[0]}"`).toBeGreaterThanOrEqual(up.y + up.lh * (up.lines.length - 0.5) - 1);
  }));
}

describe("invitations, menus, certificates and tickets", () => {
  const SHORT: Record<string, string> = {
    invitation: `design "Maya & Daniel" size=invitation intro="Together with their families" subtitle="invite you to their wedding" details="June 12; 4 pm; Desert Garden"`,
    menu: `design "Dosa Corner" size=menu subtitle="Every Saturday" brand="Uptown" items="Dosas:; Masala dosa | $9 | Potato and onion; Drinks:; Chai | $3" details="8 am to 1 pm; Farmers Market"`,
    certificate: `design "Priya Raman" size=certificate intro="Certificate of completion" subtitle="for the design course" brand="Northwind Academy" details="December 18, 2026; Elena Ortiz"`,
    ticket: `design "Winter Night Market" size=ticket intro="Admit one" subtitle="Food and music" brand="Northwind" details="January 16; 5 pm; Heritage Square"`,
  };
  const LONG: Record<string, string> = Object.fromEntries(Object.keys(SHORT).map((size) => [size, `design "The Twenty-Fifth Annual International Conference on Commercial Property Underwriting" size=${size} intro="With great pleasure, the organizing committee and all of its members" subtitle="Three full days of talks, workshops and dinners for underwriters, brokers, data teams and everyone who works with them" brand="Contoso Insurance and Reinsurance Services" details="Tuesday, March 9 to Thursday, March 11, 2027; Doors open at half past eight; Phoenix Convention Center, 100 North Third Street"${size === "menu" ? ` items="${Array.from({ length: 12 }, (_, i) => `A long dish name number ${i + 1} | $${i + 10} | With a note about what is in it and how it is made`).join("; ")}"` : ""}`]));

  it.each(Object.keys(SHORT))("%s holds short and long words in every layout and mood", (size) => {
    for (const [kind, spec] of [["short", SHORT[size]!], ["long", LONG[size]!]] as const)
      for (const layout of ["split", "clean", "cover"]) for (const look of ["", " mood=bold", " mood=elegant", " mood=playful type=condensed"]) {
        const ui = on(`${spec} layout=${layout}${look}`);
        expect(ui.diagnostics).toEqual([]);
        expect(ui.warnings).toEqual([]);
        tidy(laid(ui), `${size} ${kind} ${layout}${look}`);
        ui.destroy();
      }
  });

  it("shows every menu item with its price, headings included, and takes a note before the price", () => {
    const ui = on(`design "Cafe" size=menu items="Hot:; Tea | $3; Soup | With bread | $8; Ask about today's cake"`);
    const d = laid(ui), all = d.runs.flatMap((r) => r.lines);
    for (const word of ["Hot", "Tea", "$3", "Soup", "$8", "With bread", "Ask about today's cake"]) expect(all).toContain(word);
    expect(d.runs.filter((r) => r.right).map((r) => r.lines[0])).toEqual(["$3", "$8"]);
    ui.destroy();
  });

  it("says when a menu has more than fits, and when another size is given items", () => {
    const many = on(`design "Cafe" size=menu items="${Array.from({ length: 80 }, (_, i) => `Dish ${i} | $${i} | A note`).join("; ")}"`);
    expect(many.warnings.join(" ")).toContain("more items than fit");
    tidy(laid(many));
    many.destroy();
    const card = on(`design "Cafe" size=poster items="Tea | $3"`);
    expect(card.warnings.join(" ")).toContain("only size=menu shows");
    card.destroy();
  });

  it("never leaves an & at the end of a line", () => {
    const ui = on(SHORT.invitation!);
    expect(laid(ui).runs.find((r) => r.lines[0]!.startsWith("Maya"))!.lines.some((l) => l.endsWith("&"))).toBe(false);
    ui.destroy();
  });
});

describe("the typeface of a design's large words", () => {
  const title = (spec: string) => { const ui = on(spec), f = laid(ui).runs.find((r) => r.lines.join(" ") === "Hello")!.font; ui.destroy(); return f; };
  it("follows the mood, and type= has the last word", () => {
    expect(title(`design "Hello" size=poster mood=elegant`)).toContain("DM Serif Display");
    expect(title(`design "Hello" size=poster mood=bold`)).toContain("Anton");
    expect(title(`design "Hello" size=poster mood=playful`)).toContain("Fredoka");
    expect(title(`design "Hello" size=poster mood=bold type=serif`)).toContain("DM Serif Display");
    expect(title(`design "Hello" size=invitation type=modern`)).not.toContain("DM Serif Display");
    for (const spec of [`design "Hello" size=poster`, `design "Hello" size=poster mood=calm`]) expect(title(spec)).not.toMatch(/Serif|Anton|Fredoka/);
  });
  it("keeps the line above the title clear of it", () => {
    for (const size of ["poster", "social-post", "business-card"]) for (const layout of ["cover", "split", "clean"]) {
      const ui = on(`design "We just opened in Denver" size=${size} layout=${layout} type=condensed intro="Grand opening" subtitle="Next-day delivery" brand="Northwind" details="northwind.com"`);
      tidy(laid(ui), `${size} ${layout}`);
      expect(ui.text().join(" ")).toContain("Grand opening");
      ui.destroy();
    }
  });
});

describe("how a model learns to write a design", () => {
  const core = new Registry([...coreComponents]), def = core.get("design")!;
  it("explains every prop and every choice the element has, and its examples draw with nothing to fix", () => {
    const text = designSyntax();
    for (const [name, prop] of Object.entries(def.props)) {
      expect(text, name).toContain(`${name}=`);
      for (const v of prop.values ?? []) expect(text, `${name}=${v}`).toMatch(new RegExp(`\\b${v}\\b`));
    }
    for (const spec of DESIGN_EXAMPLES) {
      const ui = on(spec);
      expect(ui.diagnostics).toEqual([]);
      expect(ui.warnings).toEqual([]);
      ui.destroy();
    }
  });
  it("is one line in the map, and only where the app offers designs", () => {
    expect(languageMap(core)).not.toMatch(/^- design:/m);
    const map = languageMap(core, { design: true });
    expect(map).toMatch(/^- design: .*poster.*menu/m);
    expect(map.length - languageMap(core).length).toBeLessThan(210);
    expect(assembleGuide(core, ["design"]).problems[0]!.message).toContain("doesn't draw finished designs");
  });
  it("asked for alone, by either name, is only the design guide", () => {
    for (const asked of ["design", "designs", "Design"]) {
      const g = assembleGuide(core, [asked], { design: true });
      expect(g.problems).toEqual([]);
      expect(g.sections.map((s) => s.name)).toEqual(["intro", "design"]);
      expect(g.text.length).toBeLessThan(3600);
    }
  });
  it("comes along with other capabilities, and brings a QR code by name", () => {
    const g = assembleGuide(core, ["design", "forms"], { design: true });
    expect(g.exposed).toEqual(expect.arrayContaining(["design", "qr", "input"]));
    expect(g.text).toContain("DESIGN: one line draws");
    const qr = assembleGuide(core, ["qr"], { design: true });
    expect(qr.elements).toEqual(["qr"]);
    expect(qr.text).toContain("qr \"");
  });
  it("adds nothing to a guide that doesn't ask", () => {
    expect(languageGuide(core)).not.toContain("DESIGN");
    expect(assembleGuide(core, ["forms"], { design: true }).text).toBe(assembleGuide(core, ["forms"]).text);
  });
});
