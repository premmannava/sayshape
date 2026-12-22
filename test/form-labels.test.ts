/**
 * Labels people can see in forms: a segmented control's label= shows above
 * it among other form fields (and only there), and a stepper beside a date
 * picker in a row puts its label above too, so both labels and both controls
 * share a line.
 */
import { describe, expect, it } from "vitest";
import { render, type Rendered } from "../src/testing";

const drawn = (ui: Rendered) => ui.drawOps.filter((o) => o.op === "fillText").map((o) => String(o.args[0]));
const optionHit = (ui: Rendered, option: string) => {
  const hit = ui.hits.find((h) => h.detail === option);
  if (!hit) throw new Error(`no hit for ${option}`);
  return hit.box;
};

const FORM = `state name="" speed="Standard"
card
  input "Name" bind=name
  segmented bind=speed options="Standard,Express" label="Delivery"
  button "Order" on=notify:ok`;

describe("segmented labels in forms", () => {
  for (const width of [320, 600]) {
    it(`shows label= above the control among form fields, at ${width}px`, () => {
      const ui = render(FORM, { width });
      expect(drawn(ui)).toContain("Delivery");
      const box = ui.find({ type: "segmented" }).box!;
      const top = (box.data as { top: number }).top;
      expect(top).toBeGreaterThan(0);
      // The options sit under the label, and still press the right one.
      const hit = optionHit(ui, "Express");
      expect(hit.y + hit.h / 2).toBeGreaterThan(box.y + top);
      ui.click(hit.x + hit.w / 2, hit.y + hit.h / 2);
      expect(ui.state.speed).toBe("Express");
      ui.destroy();
    });
  }

  it("keeps the same name for screen readers, and arrows still choose", () => {
    const ui = render(FORM, { width: 600 });
    expect(JSON.stringify(ui.accessibility())).toContain("Delivery");
    for (let i = 0; i < 5 && ui.focused?.type !== "segmented"; i++) ui.tab();
    expect(ui.focused?.type).toBe("segmented");
    ui.key("ArrowRight");
    expect(ui.state.speed).toBe("Express");
    ui.destroy();
  });

  it("leaves it to screen readers with no form fields beside it", () => {
    const ui = render(`state period="Week"\ncard\n  segmented bind=period options="Week,Month" label="Period"\n  text "Hello"`, { width: 600 });
    expect(drawn(ui)).not.toContain("Period");
    expect((ui.find({ type: "segmented" }).box!.data as { top: number }).top).toBe(0);
    expect(JSON.stringify(ui.accessibility())).toContain("Period");
    ui.destroy();
  });

  it("doesn't show it for a view switcher, even among fields", () => {
    const ui = render(`state view="Chart" q="" rows=[{"m":"Jan","v":3},{"m":"Feb","v":5}]
card
  input "Search" bind=q
  segmented bind=view options="Chart,Table" label="View"
  chart kind=bar items=rows x=m y=v if={view == "Chart"}
  table items=rows if={view == "Table"}
    table-column field=m
    table-column field=v`, { width: 600 });
    expect(drawn(ui)).not.toContain("View");
    ui.destroy();
  });

  it("does show it when the choice only brings in another field", () => {
    const ui = render(`state name="" speed="Standard" address=""
card
  input "Name" bind=name
  segmented bind=speed options="Standard,Express" label="Delivery"
  input "Address" bind=address if={speed == "Express"}`, { width: 600 });
    expect(drawn(ui)).toContain("Delivery");
    ui.destroy();
  });

  it("doesn't repeat what the text just above says", () => {
    const ui = render(`state name="" speed="Standard"
card
  input "Name" bind=name
  text "Choose a delivery speed"
  segmented bind=speed options="Standard,Express" label="Delivery"`, { width: 600 });
    expect(drawn(ui).filter((t) => t === "Delivery")).toHaveLength(0);
    ui.destroy();
  });

  it("only counts fields in the same parent", () => {
    const ui = render(`state name="" period="Week"
card
  input "Name" bind=name
  row
    segmented bind=period options="Week,Month" label="Period"
    button "Go" on=notify:go`, { width: 600 });
    expect(drawn(ui)).not.toContain("Period");
    ui.destroy();
  });
});

describe("a stepper beside a date picker", () => {
  const ROW = `state day="2026-11-20" guests=2
card
  row
    date-picker "Check-in" bind=day
    stepper "Guests" bind=guests min=1 max=9`;

  for (const width of [320, 600]) {
    it(`lines up the labels and the controls at ${width}px`, () => {
      const ui = render(ROW, { width });
      const date = ui.find({ type: "date-picker" }).box!;
      const step = ui.find({ type: "stepper" }).box!;
      const same = Math.abs(date.y - step.y) < 0.5;
      if (same) {
        // Same line: same top, same height, so labels and controls share their lines.
        expect(step.h).toBeCloseTo(date.h, 5);
        const labelY = (ui: Rendered, text: string) => ui.drawOps.find((o) => o.op === "fillText" && o.args[0] === text)!.args[2];
        expect(labelY(ui, "Guests")).toBeCloseTo(Number(labelY(ui, "Check-in")), 5);
        expect((step.data as { controlY: number }).controlY).toBe(date.h - 44);
      }
      // Its buttons still press.
      ui.press({ type: "stepper" });
      ui.destroy();
    });
  }

  it("lines up a stepper with no label too", () => {
    const ui = render(`state day="2026-11-20" guests=2\nrow\n  date-picker "Check-in" bind=day\n  stepper bind=guests`, { width: 600 });
    const date = ui.find({ type: "date-picker" }).box!;
    const step = ui.find({ type: "stepper" }).box!;
    expect(step.y).toBeCloseTo(date.y, 5);
    expect(step.h).toBeCloseTo(date.h, 5);
    ui.destroy();
  });

  it("keeps its label beside the buttons anywhere else", () => {
    const ui = render(`state guests=2\nrow\n  stepper "Guests" bind=guests\n  button "Book" on=notify:b`, { width: 600 });
    const d = ui.find({ type: "stepper" }).box!.data as { stacked: boolean; field?: boolean };
    expect(d.field).toBeUndefined();
    expect(d.stacked).toBe(false);
    ui.destroy();
  });
});
