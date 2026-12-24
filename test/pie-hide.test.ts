import { describe, expect, it } from "vitest";
import type { ChartGeometry } from "../src/components/chart-kit";
import { render } from "../src/testing";

const STATE = `state picked="" kinds=[{n: "Direct", v: 50}, {n: "Partners", v: 30}, {n: "Online", v: 15}, {n: "Other", v: 5}]`;
const open = (props = "", kind = "pie", opts = {}) => {
  const ui = render(`${STATE}\nchart "Sales" kind=${kind} items=kinds x=n y=v ${props}`, { width: 600, ...opts });
  const geo = () => ui.find({ type: "chart" }).box!.data as ChartGeometry;
  const press = (name: string) => {
    const g = geo(), b = ui.find({ type: "chart" }).box!, row = g.legend.find((l) => l.label === name)!;
    ui.click(b.x + row.labelX + 4, b.y + row.y);
  };
  const shares = () => geo().pie!.slices.map((s) => Math.round(s.share * 100));
  return { ui, geo, press, shares };
};

describe("leaving slices out from a pie's legend", () => {
  for (const kind of ["pie", "donut"]) it(`shares the whole of a ${kind} among the rest, and brings a slice back`, () => {
    const { ui, geo, press, shares } = open("", kind);
    const before = geo();
    press("Direct");
    expect(shares()).toEqual([0, 60, 30, 10]);
    expect(geo().pie!.total).toBe(50);
    expect(geo().legend.map((l) => l.label)).toEqual(before.legend.map((l) => l.label)); // Its row stays, to press again.
    expect(geo().pie!.slices.map((s) => s.color)).toEqual([0, 1, 2, 3]); // Nobody's color changes.
    expect(geo().pie!.note!.text).toContain("1 hidden");
    expect(ui.state).toMatchObject({ picked: "" });
    press("Direct");
    expect(geo()).toEqual(before);
  });
  it("always leaves one slice showing", () => {
    const { press, shares } = open();
    for (const n of ["Direct", "Partners", "Online"]) press(n);
    expect(shares()).toEqual([0, 0, 0, 100]);
    press("Other");
    expect(shares()).toEqual([0, 0, 0, 100]);
  });
  it("chooses the item instead where the chart has bind=", () => {
    const { ui, press, shares } = open("bind=picked");
    press("Partners");
    expect(ui.state.picked).toBe("Partners");
    expect(shares()).toEqual([50, 30, 15, 5]);
  });
  it("is off where a host turned changing charts off", () => {
    const { geo, press, shares } = open("", "pie", { changeChartShape: false });
    expect(geo().pie!.canHide).toBeUndefined();
    press("Direct");
    expect(shares()).toEqual([50, 30, 15, 5]);
  });
  it("forgets the choice when the slices are other ones", () => {
    const { ui, press, shares } = open();
    press("Direct");
    ui.sayshape.state.set("kinds", [{ n: "A", v: 1 }, { n: "B", v: 1 }]);
    ui.sayshape.renderNow?.();
    expect(shares()).toEqual([50, 50]);
  });
  it("tells a screen reader what each row does and what was left out", () => {
    const { ui, press } = open();
    const all = () => JSON.stringify(ui.accessibility({ full: true }));
    expect(all()).toContain("Hide Direct");
    press("Direct");
    expect(all()).toContain("Show Direct");
    expect(all()).toContain("Hidden, and left out of the total: Direct.");
    expect(all()).toContain("Largest: Partners, 30 (60%)");
  });
});
