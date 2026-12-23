/** Pressing a chart's items with bind=: state, toggling, the look, the keyboard and screen readers. */
import { describe, expect, it } from "vitest";
import type { ChartGeometry } from "../src/components/chart-kit";
import { coreComponents } from "../src/components";
import { parse } from "../src/parser";
import { Registry } from "../src/registry";
import { render } from "../src/testing";

const DATA = `state picked="" s=[{r: "West", y: 2024, n: 5}, {r: "East", y: 2025, n: 9}, {r: "North", y: 2026, n: 2}]\n`;
const draw = (props: string, extra = "", width = 600) => render(`${DATA}chart "Sales" items=s x=r y=n bind=picked ${props}\n${extra}`, { width });
type Ui = ReturnType<typeof draw>;
const geo = (ui: Ui) => ui.find("chart").box!.data as ChartGeometry;
/** Press the middle of an item's column, row or legend line. */
const pressItem = (ui: Ui, i: number) => {
  const box = ui.find("chart").box!, r = geo(ui).marks!.rects[i]!;
  ui.click(box.x + r.x + r.w / 2, box.y + r.y + r.h / 2);
};

describe("chart bind=", () => {
  it.each(["bar", "hbar", "line", "area", "stacked", "pie", "donut"])("kind=%s holds the pressed item's x value, and clears it on a second press", (kind) => {
    const ui = draw(`kind=${kind} on=emit:chose:{picked}`);
    expect(ui.diagnostics).toEqual([]);
    pressItem(ui, 1);
    expect(ui.state.picked).toBe("East");
    expect(geo(ui).marks!.selected).toBe(1);
    pressItem(ui, 2);
    expect(ui.state.picked).toBe("North");
    pressItem(ui, 2);
    expect(ui.state.picked).toBe("");
    expect(geo(ui).marks!.selected).toBe(-1);
    expect(ui.emitted.map((e) => e.value)).toEqual(["East", "North", ""]);
  });

  it("filters the rest of the screen", () => {
    const ui = draw("kind=donut", `derive shown={picked ? filter(s, 'r', picked) : s}\ntext "Total {sum(shown, 'n')}"\n`);
    expect(ui.text()).toContain("Total 16");
    pressItem(ui, 1);
    expect(ui.text()).toContain("Total 9");
  });

  it("keeps numbers as numbers, so filter() finds them", () => {
    const ui = render(`${DATA}chart kind=line items=s x=y y=n bind=picked\n`, { width: 600 });
    pressItem(ui, 1);
    expect(ui.state.picked).toBe(2025);
  });

  it("fades the other bars, and takes a press anywhere in a short bar's column", () => {
    const ui = draw("kind=bar", `  chart-rule "Goal" y=8\n`);
    const d = geo(ui), box = ui.find("chart").box!;
    ui.click(box.x + d.slots[2]!.cx, box.y + d.plot.y + 4);
    expect(ui.state.picked).toBe("North");
    expect(geo(ui).highlight).toEqual([2]);
  });

  it("doesn't choose a pie's Other, which stands for several items", () => {
    const many = Array.from({ length: 9 }, (_, i) => `{r: "R${i}", n: ${10 - i}}`).join(", ");
    const ui = render(`state picked="" s=[${many}]\nchart kind=pie items=s x=r y=n bind=picked\n`, { width: 600 });
    const at = geo(ui).pie!.slices.findIndex((x) => x.other);
    expect(at).toBeGreaterThan(0);
    pressItem(ui, at);
    expect(ui.state.picked).toBe("");
  });

  it("is one Tab stop: arrows move, Enter chooses, and the tip follows", () => {
    const ui = draw("kind=bar");
    const stops = () => ui.hits.filter((h) => typeof h.detail === "string" && h.detail.startsWith("mark:") && h.focusable !== false);
    expect(stops()).toHaveLength(1);
    ui.tab();
    while (!String(ui.sayshape.focus?.detail).startsWith("mark:")) ui.tab();
    ui.key("ArrowRight");
    expect(ui.sayshape.focus?.detail).toBe("mark:1");
    expect(ui.text().some((t) => t.includes("9"))).toBe(true);
    ui.key("Enter");
    expect(ui.state.picked).toBe("East");
    ui.key("End");
    ui.key(" ");
    expect(ui.state.picked).toBe("North");
    expect(stops().map((h) => h.detail)).toEqual(["mark:2"]);
  });

  it("is a list to choose from for screen readers, and copied once", () => {
    const ui = draw("kind=bar");
    expect(ui.copyText()).toBe(render(`${DATA}chart "Sales" kind=bar items=s x=r y=n\n`, { width: 600 }).copyText());
    pressItem(ui, 1);
    const tree = JSON.stringify(ui.accessibility({ full: true }));
    expect(tree).toContain("Sales: choose one");
    expect(tree).toContain("East: 9");
  });

  it("without bind= a chart takes no presses or Tab stops, as before", () => {
    const ui = render(`${DATA}chart kind=bar items=s x=r y=n\n`, { width: 600 });
    expect(geo(ui).marks).toBeUndefined();
    expect(ui.hits.some((h) => String(h.detail).startsWith("mark:"))).toBe(false);
  });

  it("says where bind= and on= don't work", () => {
    const msgs = (props: string) => parse(`${DATA}chart items=s x=r y=n ${props}\n`, new Registry([...coreComponents])).diagnostics.map((d) => d.message);
    expect(msgs("kind=funnel bind=picked")[0]).toMatch(/^bind= lets people press an item on kind=bar/);
    expect(msgs("kind=bar on=emit:x")[0]).toMatch(/needs bind=/);
  });
});
