/** Pressing a chart's bar, point or slice puts its item's x value in bind= and runs on=. */
import { describe, expect, it } from "vitest";
import type { ChartGeometry } from "../src/components/chart";
import { render, type Rendered } from "../src/testing";

const SPEC = (kind: string, extra = "bind=picked on=emit:open") => `state picked="" rows=[{k: "North", v: 10}, {k: "South", v: 20}, {k: "East", v: 30}]
chart "Sales" kind=${kind} items=rows x=k y=v ${extra}
`;
const chart = (ui: Rendered) => ui.findAll("chart")[0]!.box!;
const geo = (ui: Rendered) => chart(ui).data as ChartGeometry;

describe("pressing chart marks", () => {
  it("a bar sets bind= to its x value and runs on=, with the hand over it", () => {
    const ui = render(SPEC("bar"), { width: 400 });
    const b = geo(ui).slots[1]!.bars![0]!;
    const x = chart(ui).x + b.x + b.w / 2, y = chart(ui).y + b.y + b.h / 2;
    ui.hover(x, y);
    expect(ui.canvas.style.cursor).toBe("pointer");
    ui.click(x, y);
    expect(ui.state.picked).toBe("South");
    expect(ui.emitted.map((e) => e.name)).toEqual(["open"]);
  });

  it("a pie slice and a line point are pressed too", () => {
    const pie = render(SPEC("pie"), { width: 400 });
    const p = geo(pie).pie!, s = p.slices[2]!, a = (s.start + s.end) / 2 - Math.PI / 2, r = (p.inner + p.r) / 2;
    pie.click(chart(pie).x + p.cx + Math.cos(a) * r, chart(pie).y + p.cy + Math.sin(a) * r);
    expect(pie.state.picked).toBe("East");
    const line = render(SPEC("line"), { width: 400 });
    const pt = geo(line).slots[0]!.point!;
    line.click(chart(line).x + pt.x, chart(line).y + pt.y);
    expect(line.state.picked).toBe("North");
  });

  it("without on= or bind= a chart is not pressable and takes no Tab stop", () => {
    const ui = render(SPEC("bar", ""), { width: 400 });
    const b = geo(ui).slots[1]!.bars![0]!;
    const x = chart(ui).x + b.x + b.w / 2, y = chart(ui).y + b.y + b.h / 2;
    ui.hover(x, y);
    expect(ui.canvas.style.cursor).toBe("default");
    ui.click(x, y);
    expect(ui.state.picked).toBe("");
    ui.tab();
    expect(ui.focused).toBeNull();
  });

  it("one Tab stop; the arrow keys move between items, Enter presses, each named for screen readers", () => {
    const ui = render(SPEC("bar"), { width: 400 });
    ui.tab();
    expect(ui.focused?.type).toBe("chart");
    ui.key("ArrowRight");
    ui.key("ArrowRight");
    ui.key("Enter");
    expect(ui.state.picked).toBe("East");
    expect(ui.mirror.focused).toContain("item:2");
    expect(JSON.stringify(ui.accessibility())).toContain("South, 20");
    ui.tab();
    expect(ui.focused).toBeNull();
  });
});
