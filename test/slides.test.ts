import { describe, expect, it } from "vitest";
import { coreComponents } from "../src/components";
import { DESIGN_H, DESIGN_W, MIN_FIT, TALL_W } from "../src/components/slides";
import { render } from "./teal";
import type { Box, HitRegion } from "../src/types";
import { walkBoxes } from "../src/layout";
import { darkTheme, lightTheme } from "../src/theme";
import { countTo } from "../src/components/slides/motion";
import { contrastRatio } from "../src/contrast";
import { backOf } from "../src/components/slides/slide";
import { Q3_REVIEW } from "../playground/slides-samples";

// Slides are in coreComponents: nothing else is registered.
const on = (spec: string, width = 600) => render(spec, { components: coreComponents, width });

const boxesOf = (root: Box, type: string): Box[] => {
  const out: Box[] = [];
  walkBoxes(root, (b) => { if (b.node.type === type) out.push(b); });
  return out;
};
const slideBox = (ui: ReturnType<typeof on>) => boxesOf(ui.sayshape.boxes!, "slide")[0]!;
const region = (ui: ReturnType<typeof on>, detail: string): HitRegion => {
  const r = ui.hits.find((h) => h.box.node.type === "deck" && h.detail === detail);
  if (!r) throw new Error(`no deck region ${detail}`);
  return r;
};
const clickPart = (ui: ReturnType<typeof on>, detail: string) => {
  const b = region(ui, detail).box;
  ui.click(b.x + b.w / 2, b.y + b.h / 2);
};
const errors = (ui: ReturnType<typeof on>) => ui.diagnostics.filter((d) => d.severity === "error");

const items = (n: number) => Array.from({ length: n }, (_, i) => `      list-item "Item ${i + 1}" detail="Something about it"`).join("\n");
const deckOf = (body: string) => `state page=0\ndeck bind=page\n${body}`;

describe("slides are ordinary elements", () => {
  it("are in coreComponents, the only place they are registered", () => {
    expect(coreComponents.filter((c) => c.type === "deck" || c.type === "slide").map((c) => c.type).sort()).toEqual(["deck", "slide"]);
  });

  it("draw a deck with only coreComponents, in light and dark", () => {
    for (const theme of [lightTheme, darkTheme]) {
      const ui = render(Q3_REVIEW, { components: coreComponents, width: 600, theme });
      try {
        expect(ui.diagnostics).toEqual([]);
        expect(boxesOf(ui.sayshape.boxes!, "deck")).toHaveLength(1);
        expect(boxesOf(ui.sayshape.boxes!, "slide")).toHaveLength(1);
        expect(ui.text().join(" ")).toContain("Q3 business review");
      } finally {
        ui.destroy();
      }
    }
  });

  it("parses a deck with no diagnostics", () => {
    const ui = on(Q3_REVIEW);
    expect(ui.diagnostics).toEqual([]);
    ui.destroy();
  });

  it("refuses a slide outside a deck", () => {
    const ui = on(`slide "Lonely"\n  text "Hi"`);
    expect(ui.diagnostics.some((d) => d.line === 1)).toBe(true);
    ui.destroy();
  });
});

describe("streaming a deck", () => {
  it("parses and draws every line-boundary prefix of the sample deck", () => {
    const lines = Q3_REVIEW.split("\n");
    for (let n = 1; n <= lines.length; n++) {
      const ui = on(lines.slice(0, n).join("\n"));
      expect(errors(ui), `prefix of ${n} lines`).toEqual([]);
      expect(ui.sayshape.boxes, `prefix of ${n} lines`).not.toBeNull();
      ui.destroy();
    }
  });

  it("shows a finished slide and a half-written one as two slides", () => {
    const lines = Q3_REVIEW.split("\n");
    const second = lines.findIndex((l) => l.includes('slide "Three numbers'));
    // The first slide in full, then the second's title and only part of its grid.
    const ui = on(lines.slice(0, second + 4).join("\n"));
    expect(errors(ui)).toEqual([]);
    expect(ui.accessibility({ full: true }).children.length).toBeGreaterThan(0);
    expect(ui.isShown({ text: "Q3 business review" })).toBe(true);
    ui.set("page", 1);
    expect(ui.isShown({ text: "Three numbers that sum up the quarter" })).toBe(true);
    expect(ui.isShown({ type: "stat" })).toBe(true);
    ui.destroy();
  });
});

describe("a slide's frame", () => {
  it.each([[360, 3 / 4], [479, 3 / 4], [481, 16 / 9], [600, 16 / 9], [960, 16 / 9]])("at %ipx is %f wide for its height: tall on a phone, 16:9 elsewhere", (width, shape) => {
    const ui = on(Q3_REVIEW, width);
    const b = slideBox(ui);
    expect(b.w).toBeGreaterThan(0);
    expect(b.w / b.h).toBeCloseTo(shape, 5);
    ui.destroy();
  });

  it("looks the same at every size: its children scale with its width", () => {
    const at = (width: number) => {
      const ui = on(deckOf(`  slide "Numbers"\n    stat label="Revenue" value="$4.82M"`), width);
      const s = slideBox(ui), st = boxesOf(ui.sayshape.boxes!, "stat")[0]!;
      const rel = [(st.x - s.x) / s.w, (st.y - s.y) / s.h, st.w / s.w, st.h / s.h];
      ui.destroy();
      return rel;
    };
    const small = at(560), large = at(960);
    small.forEach((v, i) => expect(v).toBeCloseTo(large[i]!, 3));
  });
});

describe("fitting content", () => {
  it("centres short content in the space under the title", () => {
    const ui = on(deckOf(`  slide "Short"\n    text "Just one line"`), 960);
    const s = slideBox(ui);
    const pad = (lightTheme.slide!.space.xl) * (s.w / DESIGN_W);
    const title = boxesOf(ui.sayshape.boxes!, "text")[0]!;
    const d = s.data as { title: { lines: string[]; lineHeight: number; top: number }; scale: number; fit: number };
    expect(d.fit).toBe(1);
    const titleBottom = s.y + (d.title.top + d.title.lines.length * d.title.lineHeight + lightTheme.slide!.space.lg) * d.scale;
    const above = title.y - titleBottom;
    const below = s.y + s.h - pad - (title.y + title.h);
    expect(above).toBeGreaterThan(10);
    expect(above).toBeCloseTo(below, 3);
    ui.destroy();
  });

  it("scales tall content down to fit, without a warning", () => {
    const ui = on(deckOf(`  slide "Tall"\n    list\n${items(6)}`), 960);
    const s = slideBox(ui);
    const d = s.data as { fit: number; clipped: boolean };
    expect(d.fit).toBeLessThan(1);
    expect(d.fit).toBeGreaterThanOrEqual(MIN_FIT);
    expect(d.clipped).toBe(false);
    const list = boxesOf(ui.sayshape.boxes!, "list")[0]!;
    expect(list.y + list.h).toBeLessThanOrEqual(s.y + s.h + 0.5);
    expect(ui.warnings).toEqual([]);
    ui.destroy();
  });

  it("cuts off content too tall for 60% and warns once to split the slide", () => {
    const ui = on(deckOf(`  slide "Far too much"\n    list\n${items(30)}\n  slide "Next"`), 600);
    const d = slideBox(ui).data as { fit: number; clipped: boolean };
    expect(d.fit).toBe(MIN_FIT);
    expect(d.clipped).toBe(true);
    clickPart(ui, "next");
    clickPart(ui, "prev");
    ui.set("other", 1);
    const split = ui.warnings.filter((w) => /Split it into two slides/.test(w));
    expect(split).toHaveLength(1);
    expect(split[0]).toContain("Far too much");
    ui.destroy();
  });
});

describe("moving between slides", () => {
  const three = deckOf(`  slide "One"\n    text "a"\n  slide "Two"\n    text "b"\n  slide "Three"\n    text "c"`);

  it("goes next and back with the arrows, and stops at the ends", () => {
    const ui = on(three);
    clickPart(ui, "prev");
    expect(ui.state.page).toBe(0);
    clickPart(ui, "next");
    expect(ui.state.page).toBe(1);
    clickPart(ui, "next");
    clickPart(ui, "next");
    expect(ui.state.page).toBe(2);
    clickPart(ui, "prev");
    expect(ui.state.page).toBe(1);
    clickPart(ui, "slide:0");
    expect(ui.state.page).toBe(0);
    ui.destroy();
  });

  it("moves with Left, Right, Home and End while it has focus, and stops at the ends", () => {
    const ui = on(three);
    ui.tab();
    expect(ui.focused?.type).toBe("deck");
    ui.key("ArrowLeft");
    expect(ui.state.page).toBe(0);
    ui.key("ArrowRight");
    expect(ui.state.page).toBe(1);
    ui.key("End");
    expect(ui.state.page).toBe(2);
    ui.key("ArrowRight");
    expect(ui.state.page).toBe(2);
    ui.key("Home");
    expect(ui.state.page).toBe(0);
    ui.destroy();
  });

  it("moves with the arrow keys after a click on the slide itself", () => {
    const ui = on(three);
    ui.click(300, 150);
    ui.key("ArrowRight");
    ui.key("ArrowRight");
    expect(ui.state.page).toBe(2);
    ui.key("ArrowLeft");
    expect(ui.state.page).toBe(1);
    ui.destroy();
  });

  it("moves with a swipe that starts on a chart, but not with a press or an up-and-down move on it", () => {
    const ui = on(`state page=0 rows=[{m: "Jul", v: 3}, {m: "Aug", v: 5}]\ndeck bind=page\n  slide "One"\n    chart kind=bar items=rows x=m y=v\n  slide "Two"\n    text "b"`);
    const c = ui.hits.find((h) => h.box.node.type === "chart")!.box, x = c.x + c.w / 2, y = c.y + c.h / 2;
    ui.click(x, y);
    expect(ui.state.page).toBe(0);
    const drag = (toX: number, toY: number) => ["pointermove", "pointerdown", "pointermove", "pointermove", "pointerup"].forEach((type, i) => {
      const f = [0, 0, 0.5, 1, 1][i]!;
      ui.canvas.dispatch(type, { clientX: x + (toX - x) * f, clientY: y + (toY - y) * f, pointerId: 1, pointerType: "mouse", button: 0 });
    });
    drag(x - 10, y + 90);
    expect(ui.state.page).toBe(0);
    drag(60, y);
    expect(ui.state.page).toBe(1);
    ui.destroy();
  });

  it("shows its control after a finger's tap, and puts it away with the next", () => {
    const ui = on(three), shown = () => ui.sayshape.viewState(ui.find({ type: "deck" }).node.id)?.controls ?? 0;
    ui.click(300, 150, { touch: true });
    expect(shown()).toBe(1);
    ui.click(300, 150, { touch: true });
    expect(shown()).toBe(0);
    ui.click(300, 150);
    expect(shown()).toBe(0);
    ui.destroy();
  });

  it("keeps an opening slide's words clear of the control over its bottom", () => {
    for (const width of [340, 460, 600]) {
      const ui = on(`state page=0\ndeck bind=page\n  slide "Q3 business review" layout=title subtitle="Results and next steps"\n  slide "Two"\n    text "b"`, width);
      const box = slideBox(ui), d = box.data as { scale: number; subtitle: { top: number; lineHeight: number; lines: string[] } };
      const words = (d.subtitle.top + d.subtitle.lineHeight * d.subtitle.lines.length) * d.scale;
      expect(words).toBeLessThanOrEqual(box.h - 34 - Math.max(4, box.h * 0.018));
      ui.destroy();
    }
  });

  it("names the current slide and where it is to screen readers", () => {
    const ui = on(three);
    ui.set("page", 1);
    const deck = JSON.stringify(ui.accessibility({ full: true }));
    expect(deck).toContain("Two");
    expect(deck).toContain("Slide 2 of 3");
    expect(deck).toContain("Previous slide");
    expect(deck).toContain("Next slide");
    ui.destroy();
  });

  it("keeps the slide in a path, like settings.page", () => {
    const ui = on(`state settings={page: 0}\ndeck bind=settings.page\n  slide "One"\n  slide "Two"`);
    clickPart(ui, "next");
    expect(ui.state.settings).toMatchObject({ page: 1 });
    expect(ui.isShown({ text: "Two" })).toBe(true);
    ui.destroy();
  });

  it("runs on= after the slide changes", () => {
    const ui = on(`state page=0 moves=0\ndeck bind=page on=inc:moves\n  slide "One"\n  slide "Two"`);
    clickPart(ui, "next");
    expect(ui.state).toMatchObject({ page: 1, moves: 1 });
    ui.destroy();
  });

  it("numbers slides in their corner unless numbers=false", () => {
    const drawn = (spec: string) => {
      const ui = on(spec);
      const texts = ui.drawOps.filter((o) => o.op === "fillText").map((o) => String(o.args[0]));
      ui.destroy();
      return texts;
    };
    expect(drawn(three)).toContain("1 / 3");
    expect(drawn(three.replace("deck bind=page", "deck bind=page numbers=false"))).not.toContain("1 / 3");
  });
});

describe("controls inside a scaled slide", () => {
  const spec = `state page=0 count=0\ndeck bind=page\n  slide "Counter"\n    button "Add one" on=inc:count`;

  it("are pressed where they're drawn", () => {
    const ui = on(spec, 520);
    const s = slideBox(ui);
    expect((s.data as { scale: number }).scale).toBe(0.5);
    const button = boxesOf(ui.sayshape.boxes!, "button")[0]!;
    // Its region is where it's drawn: inside the slide, scaled with it.
    const hit = ui.hits.find((h) => h.box.node.type === "button")!;
    expect(hit.box.x).toBeCloseTo(button.x, 3);
    expect(hit.box.x + hit.box.w).toBeLessThanOrEqual(s.x + s.w);
    ui.press({ type: "button" });
    expect(ui.state.count).toBe(1);
    // Handlers still get the button as it was laid out, at design size.
    expect(hit.local!.box.w).toBeCloseTo(hit.box.w * 2, 3);
    ui.destroy();
  });

  it("are reached with Tab and pressed with Enter", () => {
    const ui = on(spec, 360);
    for (let i = 0; i < 6 && ui.focused?.type !== "button"; i++) ui.tab();
    expect(ui.focused?.type).toBe("button");
    ui.key("Enter");
    expect(ui.state.count).toBe(1);
    ui.destroy();
  });

  it("put the screen reader's node for a control where it's drawn", () => {
    const ui = on(spec, 360);
    const s = slideBox(ui);
    const tree = ui.accessibility({ full: true });
    const find = (n: typeof tree): typeof tree | undefined => n.role === "button" && n.name === "Add one" ? n : n.children.map(find).find(Boolean);
    const node = find(tree)!;
    expect(node.rect.x).toBeGreaterThanOrEqual(s.x);
    expect(node.rect.x + node.rect.w).toBeLessThanOrEqual(s.x + s.w + 0.5);
    ui.destroy();
  });

  it("open a select's options by the select, as it's drawn", () => {
    const ui = on(`state page=0 pick="" teams=[{id: "eng", name: "Engineering"}, {id: "sales", name: "Sales"}]\ndeck bind=page\n  slide "Pick"\n    select "Team" items=teams value=id label=name bind=pick`, 360);
    ui.press({ type: "select" });
    const area = ui.popup?.area;
    const sel = boxesOf(ui.sayshape.boxes!, "select")[0]!;
    expect(area).toBeTruthy();
    expect(Math.abs(area!.x - sel.x)).toBeLessThan(2);
    expect(area!.y).toBeGreaterThanOrEqual(sel.y + sel.h - 2);
    ui.destroy();
  });

  it("lay out at the design width whatever the real width", () => {
    const ui = on(spec, 360);
    const hit = ui.hits.find((h) => h.box.node.type === "button")!;
    const laidSlide = hit.local!.transform;
    expect(laidSlide.scale).toBeCloseTo(slideBox(ui).w / TALL_W, 5);
    expect(DESIGN_H / DESIGN_W).toBeCloseTo(9 / 16, 5);
    ui.destroy();
  });
});

describe("what a slide draws besides its title", () => {
  const body = `  slide "Opening" layout=title\n  slide "Where we are" eyebrow="Q3 2026" subtitle="Prepared for the board"\n    text "a"\n  slide "What's next"\n    text "b"\n  slide "The detail" appendix=true\n    text "c"`;

  it("puts an eyebrow above the title and a subtitle under it, and starts the content lower", () => {
    const plain = on(deckOf(`  slide "Where we are"\n    text "a"`).replace("page=0", "page=0"));
    const rich = on(deckOf(`  slide "Where we are" eyebrow="Q3 2026" subtitle="Prepared for the board"\n    text "a"`));
    expect(errors(rich)).toEqual([]);
    expect(rich.text()).toEqual(expect.arrayContaining(["Q3 2026", "Where we are", "Prepared for the board"]));
    const top = (ui: ReturnType<typeof on>) => (slideBox(ui).data as { title: { top: number }; headTop: number });
    expect(top(rich).title.top).toBeGreaterThan(top(rich).headTop);
    expect(top(plain).title.top).toBe(top(plain).headTop);
    // Read with the slide: the lines have no element of their own.
    expect(JSON.stringify(rich.accessibility({ full: true }))).toContain("Prepared for the board");
    plain.destroy();
    rich.destroy();
  });

  it("numbers backup slides apart from the ones people are taken through", () => {
    const ui = on(deckOf(body));
    ui.set("page", 1);
    expect(ui.text()).toContain("2 / 3");
    ui.set("page", 3);
    expect(ui.text()).toContain("Appendix 1 / 1");
    expect(JSON.stringify(ui.accessibility({ full: true }))).toContain("Slide Appendix 1 of 1");
    ui.destroy();
  });

  it("draws the deck's footer on every slide and a progress bar when asked", () => {
    const spec = `state page=0\ndeck bind=page footer="Northwind · Confidential" progress=true\n${body}`;
    const ui = on(spec);
    expect(errors(ui)).toEqual([]);
    for (const page of [0, 1, 2]) {
      ui.set("page", page);
      expect(ui.text()).toContain("Northwind · Confidential");
      expect((slideBox(ui).data as { place: { progress: number } }).place.progress).toBeCloseTo((page + 1) / 3);
    }
    // A backup slide isn't part of the way through.
    ui.set("page", 3);
    expect((slideBox(ui).data as { place: { progress?: number } }).place.progress).toBeUndefined();
    ui.destroy();
  });

  it("lists the other slides' titles on an agenda slide, without the opening, itself or backup slides", () => {
    const ui = on(`state page=1\ndeck bind=page\n  slide "Opening" layout=title\n  slide "Agenda" layout=agenda\n  slide "Where we are"\n    text "a"\n  slide "What's next"\n    text "b"\n  slide "The detail" appendix=true\n    text "c"`);
    expect(errors(ui)).toEqual([]);
    const rows = (slideBox(ui).data as { agenda: { rows: string[] } }).agenda.rows;
    expect(rows).toEqual(["Where we are", "What's next"]);
    expect(ui.text()).toEqual(expect.arrayContaining(rows));
    ui.destroy();
  });

  it("counts the titles an agenda has no room for", () => {
    const many = Array.from({ length: 9 }, (_, i) => `  slide "Topic ${i + 1}"\n    text "x"`).join("\n");
    const ui = on(`state page=0\ndeck bind=page\n  slide "Agenda" layout=agenda\n${many}`);
    const rows = (slideBox(ui).data as { agenda: { rows: string[] } }).agenda.rows;
    expect(rows).toHaveLength(6);
    expect(rows.at(-1)).toBe("and 4 more");
    ui.destroy();
  });

  it("draws a stat larger on a slide than on the screen", () => {
    const stat = `stat label="Revenue" value="$4.8M"`;
    const screen = render(stat, { components: coreComponents, width: DESIGN_W });
    const slide = on(deckOf(`  slide "Numbers"\n    ${stat}`), DESIGN_W + 40);
    const h = (ui: ReturnType<typeof on>) => boxesOf(ui.sayshape.boxes!, "stat")[0]!.h;
    expect(h(slide)).toBeGreaterThan(h(screen) * 1.5);
    screen.destroy();
    slide.destroy();
  });

  it("shows the figure alone in a stat's pill when the words don't fit, never words cut short", () => {
    const stats = ["98.1% of opened tickets", "1.35h over the target", "0.25 below the target"].map((c, i) => `      stat label="S${i}" value="5.35h" change="${c}"`).join("\n");
    const ui = on(deckOf(`  slide "Numbers"\n    grid min=150\n${stats}\n      stat label="S3" value="9,135"`), DESIGN_W + 40);
    const drawn = ui.text().join(" | ");
    expect(drawn).toContain("▲ 98.1%");
    expect(drawn).toContain("▲ 1.35h");
    // "below" says which way it went, though it has no minus sign.
    expect(drawn).toContain("▼ 0.25");
    expect(drawn).not.toContain("…");
    ui.destroy();
  });

  it("draws without its rounded frame when the theme says so", () => {
    const spec = deckOf(`  slide "One"\n    text "a"`);
    const strokes = (ui: ReturnType<typeof on>) => ui.drawOps.filter((o) => o.op === "stroke").length;
    const round = on(spec);
    const square = render(spec, { components: coreComponents, width: 600, theme: { ...lightTheme, deck: { square: true } } });
    expect(errors(square)).toEqual([]);
    // The frame's outline is the one line a bare slide draws.
    expect(strokes(square)).toBe(strokes(round) - 1);
    round.destroy();
    square.destroy();
  });
});

describe("moving through a deck without its arrows", () => {
  const three = deckOf(`  slide "One"\n    text "a"\n    button "Skip to the end" on=set:page:2\n  slide "Two"\n    text "b"\n  slide "Three"\n    text "c"`);

  it("moves a slide on a sideways swipe over the slide, and not on a short one", () => {
    const ui = on(three);
    const b = region(ui, "swipe").box;
    const y = b.y + b.h - 30;
    const swipe = (from: number, to: number) => {
      ui.canvas.dispatch("pointermove", { clientX: from, clientY: y, pointerId: 1 }); ui.canvas.dispatch("pointerdown", { clientX: from, clientY: y, pointerId: 1 });
      ui.canvas.dispatch("pointermove", { clientX: to, clientY: y, pointerId: 1 });
      ui.canvas.dispatch("pointerup", { clientX: to, clientY: y, pointerId: 1 });
    };
    swipe(b.x + 400, b.x + 380);
    expect(ui.state.page).toBe(0);
    swipe(b.x + 400, b.x + 200);
    expect(ui.state.page).toBe(1);
    swipe(b.x + 200, b.x + 400);
    expect(ui.state.page).toBe(0);
    // Nothing before the first slide.
    swipe(b.x + 200, b.x + 400);
    expect(ui.state.page).toBe(0);
    ui.destroy();
  });

  it("still presses the arrows and what's on the slide", () => {
    const ui = on(three);
    ui.press({ text: "Skip to the end" });
    expect(ui.state.page).toBe(2);
    clickPart(ui, "prev");
    expect(ui.state.page).toBe(1);
    ui.destroy();
  });

  it("shares state between slides, so one control changes what every slide shows", () => {
    const ui = on(`state page=0 region="West" sales=[{region: "West", amt: 820}, {region: "East", amt: 610}]\ndeck bind=page\n  slide "Pick a region"\n    segmented bind=region options="West,East"\n  slide "Sales"\n    text "{region}: {first(filter(sales, 'region', region)).amt}"`);
    expect(errors(ui)).toEqual([]);
    ui.set("region", "East");
    ui.set("page", 1);
    expect(ui.text()).toContain("East: 610");
    ui.destroy();
  });
});

describe("fitting a full slide", () => {
  const cards = (n: number) => Array.from({ length: n }, (_, i) => `      card\n        text "MISSED" style=caption\n        text "Operating costs — $39.48M vs. $38.00M budget" weight=semibold\n        text "$1.48M over budget (+3.9%) in year ${i}." tone=muted`).join("\n");

  it("lays shrunk content out wider, so it still fills the slide across and a grid gets another column", () => {
    const ui = on(deckOf(`  slide "Revenue cleared its goal; three targets were missed"\n    grid min=180\n${cards(4)}`), DESIGN_W);
    const s = slideBox(ui);
    const d = s.data as { fit: number; clipped: boolean };
    expect(d.fit).toBeLessThan(1);
    expect(d.clipped).toBe(false);
    expect(ui.warnings).toEqual([]);
    const boxes = boxesOf(ui.sayshape.boxes!, "card");
    // All four on one line, the last reaching the content's right edge: no empty margins either side.
    expect(new Set(boxes.map((b) => Math.round(b.y))).size).toBe(1);
    const pad = lightTheme.slide!.space.xl * (s.w / DESIGN_W);
    expect(boxes[0]!.x).toBeCloseTo(s.x + pad, 0);
    expect(boxes[3]!.x + boxes[3]!.w).toBeCloseTo(s.x + s.w - pad, 0);
    ui.destroy();
  });

  it("never draws what doesn't fit over the slide's bottom line", () => {
    const ui = on(`state page=0\ndeck bind=page footer="Harbor Freight Co."\n  slide "Too much"\n    list\n${items(30)}`, DESIGN_W);
    const s = slideBox(ui);
    const d = s.data as { clipped: boolean; clipBottom: number };
    expect(d.clipped).toBe(true);
    const pad = lightTheme.slide!.space.xl * (s.w / DESIGN_W);
    expect(d.clipBottom).toBeCloseTo(s.h - pad, 3);
    // Nothing on the slide can be pressed below that line either.
    for (const h of ui.hits) if (h.clip && h.box.node.type !== "deck") expect(h.clip.y + h.clip.h).toBeLessThanOrEqual(s.y + d.clipBottom + 0.5);
    ui.destroy();
  });

  it("gives stats side by side one figure size and one line for their figures", () => {
    const ui = on(deckOf(`  slide "Six numbers"\n    grid min=150\n      stat label="Revenue" value="$48.65M"\n      stat label="Shipments delivered this year" value="1,284,300"\n      stat label="Average delivery time" value="3.4 days"\n      stat label="Damage claims" value="2,140"`), DESIGN_W);
    const stats = boxesOf(ui.sayshape.boxes!, "stat").map((b) => b.data as { size: number; valueTop: number });
    expect(stats).toHaveLength(4);
    expect(new Set(stats.map((d) => d.size)).size).toBe(1);
    expect(new Set(stats.map((d) => d.valueTop)).size).toBe(1);
    ui.destroy();
  });
});

describe("slides that place their own words", () => {
  const drawn = (ui: ReturnType<typeof on>) => ui.text().join(" ");
  const runs = (ui: ReturnType<typeof on>) => (slideBox(ui).data as { runs: Array<{ lines: string[]; y: number; lh: number; on: string }> }).runs;

  it.each([360, 800])("draws every step with its date, and reads them out, at %ipx", (width) => {
    const ui = on(deckOf(`  slide "Next" layout=steps points="Hire two in support | November; Open the Denver warehouse | December"`), width);
    expect(errors(ui)).toEqual([]);
    for (const word of ["Hire two", "Denver", "November", "December"]) expect(drawn(ui)).toContain(word);
    expect(JSON.stringify(ui.accessibility({ full: true }))).toContain("2. Open the Denver warehouse, December");
    ui.destroy();
  });

  it.each([360, 800])("keeps a two-line old value clear of the title in compare, at %ipx", (width) => {
    const ui = on(deckOf(`  slide "From paper forms to one screen" layout=compare before="Paper forms; How orders came in" after="One shared screen; How they come in now"`), width);
    const [title, was] = runs(ui).filter((r) => r.on === "card");
    expect(title!.lines.join(" ")).toBe("From paper forms to one screen");
    expect(was!.y - was!.lh / 2).toBeGreaterThanOrEqual(title!.y + (title!.lines.length - 0.5) * title!.lh);
    ui.destroy();
  });

  it("says what's missing from a compare or steps slide", () => {
    const ui = on(deckOf(`  slide "Faster" layout=compare before="9 h"`));
    expect(ui.warnings.join(" ")).toContain("without after=");
    ui.destroy();
    const steps = on(deckOf(`  slide "Next" layout=steps`));
    expect(steps.warnings.join(" ")).toContain("without points=");
    steps.destroy();
  });

  it("puts a split slide's chart beside its words, or under them on a phone", () => {
    const spec = `state r=[{n: "West", v: 3}, {n: "East", v: 1}]\n` + deckOf(`  slide "The West leads" layout=split\n    chart kind=bar items=r x=n y=v`);
    const wide = on(spec, 900), phone = on(spec, 360);
    const chart = (ui: typeof wide) => boxesOf(ui.sayshape.boxes!, "chart")[0]!;
    expect(chart(wide).x).toBeGreaterThan(slideBox(wide).x + slideBox(wide).w * 0.35);
    expect(chart(phone).x).toBeLessThan(slideBox(phone).x + slideBox(phone).w * 0.2);
    wide.destroy();
    phone.destroy();
  });
});

describe("a deck's mood", () => {
  const spec = (mood: string) => deckOf(`  slide "Open" layout=title\n  slide "Up" layout=number value="$4.82M" change="+18%"\n  slide "Next" layout=steps points="One | May; Two"\n  slide "List"\n    list\n      list-item "First"`).replace("deck bind=page", `deck bind=page${mood}`);
  const backs = (mood: string) => {
    const ui = on(spec(mood), 700);
    expect(errors(ui)).toEqual([]);
    const out = [0, 1, 2, 3].map((page) => { ui.set("page", page); return backOf.get(slideBox(ui).node)!; });
    ui.destroy();
    return out;
  };

  it("reaches the slides inside, and leaves them plain without one", () => {
    const plain = backs("");
    expect(plain.slice(1)).toEqual([lightTheme.colors.raised, lightTheme.colors.raised, lightTheme.colors.raised]);
    for (const mood of ["elegant", "calm", "playful"]) backs(` mood=${mood}`).slice(1).forEach((back) => expect(back).not.toBe(lightTheme.colors.raised));
    // Bold keeps lists and points plain, and puts the number on color.
    expect(backs(" mood=bold")[1]).not.toBe(lightTheme.colors.raised);
    expect(backs(" mood=bold")[3]).toBe(lightTheme.colors.raised);
    // Dark throughout: white reads on every slide.
    backs(" mood=elegant").forEach((back) => expect(contrastRatio("#FFFFFF", back)).toBeGreaterThan(7));
  });
});

describe("a slide coming in", () => {
  const spec = deckOf(`  slide "One"\n  slide "Next" layout=steps points="First thing; Second thing; Third thing"`);
  const moving = (extra = "", reduced = false) => render(spec.replace("deck bind=page", `deck bind=page${extra}`), { components: coreComponents, width: 700, animate: true, clock: true, reducedMotion: reduced });
  const says = (ui: ReturnType<typeof on>) => ui.text().join(" ");

  it("brings points in by turns, is at rest within a second, and doesn't play twice", () => {
    const ui = moving();
    ui.clock.advance(1500);
    ui.set("page", 1);
    ui.clock.advance(150);
    expect(says(ui)).toContain("Next");
    expect(says(ui)).not.toContain("Third thing");
    ui.clock.advance(1000);
    expect(says(ui)).toContain("Third thing");
    ui.set("page", 0);
    ui.clock.advance(1000);
    ui.set("page", 1);
    expect(says(ui)).toContain("Third thing");
    ui.destroy();
  });

  it("shows everything at once with motion=none or reduced motion", () => {
    for (const ui of [moving(" motion=none"), moving("", true)]) {
      ui.clock.advance(1500);
      ui.set("page", 1);
      expect(says(ui)).toContain("Third thing");
      ui.destroy();
    }
  });

  it("counts a figure up as it's written, and leaves years and mixed figures alone", () => {
    expect(countTo("$4.82M", 0.5)).toBe("$2.41M");
    expect(countTo("1,248,300", 0.5)).toBe("624,150");
    expect(countTo("+18%", 0)).toBe("+0%");
    expect(countTo("$4.82M", 1)).toBe("$4.82M");
    for (const same of ["2026", "3 h 12 min", "24/7", "Done"]) expect(countTo(same, 0.3)).toBe(same);
  });
});
