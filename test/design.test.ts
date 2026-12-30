import { describe, expect, it } from "vitest";
import { coreComponents } from "../src/components";
import { walkBoxes } from "../src/layout";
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
