import { describe, expect, it } from "vitest";
import { render } from "../src/testing";
import { parse } from "../src/parser";
import { Registry } from "../src/registry";
import { coreComponents } from "../src/components";
import { layoutTree } from "../src/layout";
import { lightTheme } from "../src/theme";
import { MonoMeasurer } from "../src/text";
import { Store } from "../src/state";

const reg = new Registry(coreComponents);

function lay(src: string, width = 600) {
  const r = parse(src, reg, { rootProps: { pad: "20", gap: "14" } });
  expect(r.diagnostics).toEqual([]);
  const store = new Store();
  return layoutTree(r.root, width, reg, lightTheme, new MonoMeasurer(), store.scope).children[0]!;
}
const cards = (n: number) => Array.from({ length: n }, (_, i) => `  card\n    text "C${i}"`).join("\n");
/** Items per visual row, by y. */
const rowsOf = (kids: { y: number }[]) => {
  const counts = new Map<number, number>();
  for (const k of kids) counts.set(k.y, (counts.get(k.y) ?? 0) + 1);
  return [...counts.values()];
};

describe("grid balance and cols", () => {
  it("wraps four items two and two where three fit", () => {
    const g = lay(`grid min=140 gap=10\n${cards(4)}`, 500);
    expect(rowsOf(g.children)).toEqual([2, 2]);
  });
  it("spreads 7 as 3, 2, 2 and keeps 5 as 3, 2", () => {
    expect(rowsOf(lay(`grid min=140 gap=10\n${cards(7)}`, 500).children)).toEqual([3, 2, 2]);
    expect(rowsOf(lay(`grid min=140 gap=10\n${cards(5)}`, 500).children)).toEqual([3, 2]);
  });
  it("never adds rows: single column stays single, full rows stay full", () => {
    expect(rowsOf(lay(`grid min=200 gap=10\n${cards(3)}`, 375).children)).toEqual([1, 1, 1]);
    expect(rowsOf(lay(`grid min=140 gap=10\n${cards(6)}`, 500).children)).toEqual([3, 3]);
  });
  it("treats cols as a maximum that min still limits", () => {
    expect(rowsOf(lay(`grid cols=2 gap=10\n${cards(5)}`, 700).children)).toEqual([2, 2, 1]);
    expect(rowsOf(lay(`grid cols=4 min=200 gap=10\n${cards(4)}`, 700).children)).toEqual([2, 2]);
    // The default min (150) fits two columns in 375 (335 inside the padding), and only one in 320.
    expect(rowsOf(lay(`grid cols=2 gap=10\n${cards(4)}`, 375).children)).toEqual([2, 2]);
    expect(rowsOf(lay(`grid cols=2 gap=10\n${cards(4)}`, 320).children)).toEqual([1, 1, 1, 1]);
  });
});

describe("row fit and justify", () => {
  const btns = `  button "One"\n  button "Two"\n  badge "New"`;
  it("keeps today's layout by default", () => {
    const r = lay(`row gap=10\n${btns}`);
    expect(r.children[0]!.x).toBe(20);
  });
  it("hugs children with fit", () => {
    const r = lay(`row gap=10 fit=true\n  stat label="A" value=1\n${btns}`);
    const [stat, one, two] = r.children;
    expect(one!.w).toBeLessThan(120);
    expect(two!.x).toBeCloseTo(one!.x + one!.w + 10);
    expect(stat!.w).toBeGreaterThan(one!.w);
  });
  it("places hugging children with justify", () => {
    const start = lay(`row gap=10 justify=start\n${btns}`).children;
    const end = lay(`row gap=10 justify=end\n${btns}`).children;
    const between = lay(`row gap=10 justify=between\n${btns}`).children;
    expect(start[0]!.x).toBe(20);
    expect(end[2]!.x + end[2]!.w).toBeCloseTo(580);
    expect(between[0]!.x).toBe(20);
    expect(between[2]!.x + between[2]!.w).toBeCloseTo(580);
    expect(between[1]!.x).toBeGreaterThan(start[1]!.x);
  });
  it("still wraps children that don't fit", () => {
    const r = lay(`row gap=10 fit=true\n${btns}`, 140);
    expect(new Set(r.children.map((c) => c.y)).size).toBeGreaterThan(1);
  });
});

describe("through render() from sayshape/testing", () => {
  const cardBoxes = (spec: string, width: number) => {
    const ui = render(spec, { width });
    const out = ui.findAll({ type: "card" }).map((f) => f.box!);
    ui.destroy();
    return out;
  };
  it("lands four cards where three fit as two rows of two", () => {
    const b = cardBoxes(`grid min=140 gap=10\n${cards(4)}`, 500);
    expect(rowsOf(b)).toEqual([2, 2]);
  });
  it("caps columns with cols=2 for five cards", () => {
    const b = cardBoxes(`grid cols=2 gap=10\n${cards(5)}`, 700);
    expect(rowsOf(b)).toEqual([2, 2, 1]);
  });
  it("puts a justify=end row's last button on the row's right edge", () => {
    const ui = render(`row fit=true justify=end gap=10\n  button "One"\n  button "Two"\n`, { width: 600 });
    const [, two] = ui.findAll({ type: "button" }).map((f) => f.box!);
    const row = ui.find({ type: "row" }).box!;
    expect(two!.x + two!.w).toBeCloseTo(row.x + row.w);
    ui.destroy();
  });
});

describe("row justify=start keeps short text and controls at their own width", () => {
  const kids = (spec: string, width: number) => {
    const ui = render(spec, { width });
    return { ui, boxes: ui.find("row").box!.children };
  };
  const together = (boxes: { x: number; w: number }[], gap = 10) => {
    for (let i = 1; i < boxes.length; i++) expect(boxes[i]!.x - (boxes[i - 1]!.x + boxes[i - 1]!.w)).toBeCloseTo(gap, 0);
  };

  for (const width of [600, 320]) {
    it(`keeps a price, its old price and a badge together at ${width} px`, () => {
      const { ui, boxes } = kids(`row justify=start\n  text "$89" style=title\n  text "$120" tone=muted\n  badge "Save 25%" tone=good\n`, width);
      together(boxes);
      expect(boxes[0]!.x).toBe(20);
      // Each text still reads on one line at its own width.
      for (const t of ui.findAll("text")) expect((t.box!.data as { lines: string[] }).lines).toHaveLength(1);
    });

    it(`keeps a stepper beside its button, and stars beside their count, at ${width} px`, () => {
      together(kids(`state q=1\nrow justify=start\n  stepper bind=q min=1\n  button "Add to cart"\n`, width).boxes);
      together(kids(`row justify=start\n  rating value=4\n  text "(128 reviews)" tone=muted\n`, width).boxes);
    });
  }

  it("keeps a labelled stepper's label beside it, close, with no room to spare", () => {
    const { boxes } = kids(`state q=1\nrow justify=start\n  stepper "Qty" bind=q min=1\n  button "Add to cart"\n`, 600);
    expect((boxes[0]!.data as { stacked: boolean }).stacked).toBe(false);
    together(boxes);
    // The buttons (136 px) and the 12 px before them, then "Qty" (3 letters at 15 px × 0.55) and a pixel spare.
    expect(boxes[0]!.w - 136 - 12 - 3 * 15 * 0.55).toBeLessThanOrEqual(2);
  });

  for (const context of [undefined, "chat"] as const) {
    it(`keeps a short label beside its stepper when a row gives it just enough room${context ? " in a chat" : ""}`, () => {
      const ui = render(`state q=1\nrow justify=start\n  stepper "Qty" bind=q min=1\n  button "Add"\n`, { width: 320, ...(context ? { context } : {}) });
      const [stepper, button] = ui.find("row").box!.children;
      expect((stepper!.data as { stacked: boolean; lines: string[] })).toMatchObject({ stacked: false, lines: ["Qty"] });
      expect(button!.y).toBe(stepper!.y);
    });
  }

  it("lets long text take the rest and wrap beside what's next to it", () => {
    const { boxes } = kids(`row justify=start\n  text "${"A long sentence about the product. ".repeat(4)}"\n  badge "New"\n`, 320);
    expect(boxes[1]!.y).toBe(boxes[0]!.y + (boxes[0]!.h - boxes[1]!.h) / 2);
    expect(boxes[0]!.w + boxes[1]!.w + 10).toBeCloseTo(280, 0);
  });

  it("leaves rows without justify as they were", () => {
    const plain = kids(`row\n  text "$89" style=title\n  text "$120" tone=muted\n  badge "Save 25%" tone=good\n`, 600).boxes;
    expect(plain[2]!.x + plain[2]!.w).toBe(580);
    const between = kids(`row justify=between\n  text "$89" style=title\n  badge "Save 25%" tone=good\n`, 600).boxes;
    expect(between[1]!.x + between[1]!.w).toBe(580);
  });
});

describe("row justify puts text, links and controls where it says", () => {
  const kids = (spec: string, width = 600) => {
    const ui = render(spec, { width });
    expect(ui.diagnostics ?? []).toEqual([]);
    return ui.findAll("row")[0]!.box!.children;
  };
  const right = (b: { x: number; w: number }) => b.x + b.w;
  const lines = (b: { data?: unknown }) => (b.data as { lines: string[] }).lines.length;

  for (const width of [600, 320]) {
    it(`between: a price, a link or a column of figures ends at the right edge at ${width} px`, () => {
      for (const last of ['  text "$12"', '  link "See all" on=emit:all', '  column\n    text "$12"\n    text "each" style=caption', '  row justify=end\n    link "Docs" on=emit:d\n    button "Go"']) {
        const [name, end] = kids(`row justify=between\n  text "Corn soup"\n${last}\n`, width);
        expect(right(end!)).toBeCloseTo(width - 20, 0);
        expect(end!.w).toBeLessThan((width - 40) / 2);
        // The name gets the room the price leaves.
        expect(name!.w + 10 + end!.w).toBeCloseTo(width - 40, 0);
      }
    });
  }

  it("between: a value wider than half still ends at the edge on one line when both fit", () => {
    const [, value] = kids(`row justify=between\n  text "Address"\n  text "Fourteen Harbour Street, Old Port"\n`, 400);
    expect(lines(value!)).toBe(1);
    expect(right(value!)).toBeCloseTo(380, 0);
  });

  it("between: with three texts, the first two keep their places", () => {
    const b = kids(`row justify=between\n  text "Tea"\n  text "x2"\n  text "$8"\n`);
    expect(b[1]!.x).toBeCloseTo(20 + (540 / 3 + 10), 0);
    expect(right(b[2]!)).toBeCloseTo(580, 0);
  });

  it("between: leaves a last child that fills its share, and text too long for one line, as they were", () => {
    const field = kids(`state q=""\nrow justify=between\n  text "Search"\n  input "Name" bind=q\n`);
    expect(field[0]!.w).toBeCloseTo(275, 0);
    const long = kids(`row justify=between\n  text "${"many words ".repeat(20)}"\n  text "${"more words ".repeat(20)}"\n`);
    expect(long[0]!.w).toBeCloseTo(long[1]!.w, 0);
  });

  it("center: keeps children together in the middle", () => {
    for (const body of ['  button "Start"\n  button "Tour"', '  text "One"\n  link "Two" on=emit:two', '  segmented bind=v options="Monthly,Yearly"', '  column\n    text "$12"\n  icon name=star']) {
      const b = kids(`state v="Monthly"\nrow justify=center\n${body}\n`);
      expect(b[0]!.x - 20).toBeCloseTo(580 - right(b.at(-1)!), 0);
      expect(b[0]!.x).toBeGreaterThan(100);
      if (b[1]) expect(b[1].x - right(b[0]!)).toBeCloseTo(10, 0);
    }
  });

  it("end: text and links go to the right edge", () => {
    const b = kids(`row justify=end\n  text "Total"\n  text "$45"\n`);
    expect(right(b[1]!)).toBeCloseTo(580, 0);
    expect(b[1]!.x - right(b[0]!)).toBeCloseTo(10, 0);
  });
});

describe("row split", () => {
  const kids = (spec: string, width = 600) => render(spec, { width }).find("row").box!.children;

  it("gives each child its part of the width, top-aligned", () => {
    const [a, b] = kids(`row split=1:2 gap=20\n  text "Side"\n  text "${"Main words ".repeat(40)}"\n`, 640);
    expect(b!.w).toBeCloseTo(a!.w * 2, 0);
    expect(a!.w + 20 + b!.w).toBeCloseTo(600, 0);
    expect(a!.y).toBe(b!.y);
  });

  it("stacks where a part would be too narrow, unless wrap=false", () => {
    const [a, b] = kids(`row split=1:3\n  text "Side"\n  text "Main"\n`, 360);
    expect(a!.w).toBe(320);
    expect(b!.y).toBeGreaterThan(a!.y);
    const kept = kids(`row split=1:3 wrap=false\n  text "Side"\n  text "Main"\n`, 360);
    expect(kept[1]!.y).toBe(kept[0]!.y);
  });

  it("counts a missing part as 1, and warns about a split it can't read, ignoring it", () => {
    const three = kids(`row split=1:2 gap=0\n  text "a"\n  text "b"\n  text "c"\n`, 840);
    expect(three.map((k) => Math.round(k.w))).toEqual([200, 400, 200]);
    for (const bad of ["30%", "1:200", "2", "a:b"]) {
      const r = parse(`row split=${bad}\n  text "a"\n  text "b"\n`, reg);
      expect(r.diagnostics).toHaveLength(1);
      expect(r.diagnostics[0]!.message).toContain("split");
    }
  });
});
