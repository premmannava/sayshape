// Problems found by a chatbot test over a sales database: years and IDs drawn
// as 2,012 and 18,529, and stat cards left empty by a broken expression the
// host never sent back to the model because it was only a warning.
import { describe, expect, it } from "vitest";
import { needsFix, parse } from "../src/parser";
import { Registry } from "../src/registry";
import { coreComponents } from "../src/components";
import { holdsNameNumbers } from "../src/components/chart-kit";
import { render } from "../src/testing";

const reg = new Registry(coreComponents);

describe("years and IDs keep their digits", () => {
  it("knows which field names hold years and IDs", () => {
    for (const f of ["year", "Year", "fiscal_year", "orderYear", "fy", "id", "ID", "customerid", "customer_id", "orderId", "salesOrderID", "itemid"]) {
      expect(holdsNameNumbers(f), f).toBe(true);
    }
    for (const f of ["revenue", "orders", "years", "paid", "amount_paid", "bid", "mid", "cost_per_year", "valid", "", undefined]) {
      expect(holdsNameNumbers(f), String(f)).toBe(false);
    }
  });

  it("draws them as written in table cells, and other numbers with commas", () => {
    const ui = render("table items=q\n  table-column field=year\n  table-column field=customerid\n  table-column field=orders", { width: 600 });
    ui.sayshape.state.set("q", [{ year: 2012, customerid: 18529, orders: 3915 }]);
    ui.sayshape.renderNow();
    expect(ui.text()).toEqual(expect.arrayContaining(["2012", "18529", "3,915"]));
    expect(ui.text()).not.toContain("2,012");
  });

  it("draws them as written on a chart's categories", () => {
    const ui = render("chart kind=bar items=q x=year y=revenue", { width: 600 });
    ui.sayshape.state.set("q", [{ year: 2012, revenue: 3 }, { year: 2013, revenue: 5 }]);
    ui.sayshape.renderNow();
    expect(ui.text()).toEqual(expect.arrayContaining(["2012", "2013"]));
    expect(ui.text()).not.toContain("2,012");
  });

  it("keeps commas on a category that is an amount", () => {
    const ui = render("chart kind=bar items=q x=size y=n", { width: 600 });
    ui.sayshape.state.set("q", [{ size: 1500, n: 3 }, { size: 2500, n: 5 }]);
    ui.sayshape.renderNow();
    expect(ui.text()).toEqual(expect.arrayContaining(["1,500", "2,500"]));
  });
});

describe("needsFix", () => {
  const diags = (spec: string, knownNames: string[] = []) => parse(spec, reg, { knownNames }).diagnostics;

  it("flags the broken expression that left a stat card empty, though it is only a warning", () => {
    const d = diags(`stat label="2012 revenue" value={compact(first(q39, 'revenue'), 'USD')}`, ["q39"]);
    expect(d.map((x) => x.severity)).toEqual(["warning"]);
    expect(d.filter(needsFix)).toHaveLength(1);
  });

  it("flags errors and names nothing defines", () => {
    expect(diags(`chart-of-things "x"`).every(needsFix)).toBe(true);
    expect(diags(`text "{missing}"`).filter(needsFix)).not.toHaveLength(0);
  });

  it("lets through warnings that change nothing on screen", () => {
    expect(diags(`button "Go" colour=red`).filter(needsFix)).toEqual([]);
    expect(diags(`divider "x"`).filter(needsFix)).toEqual([]);
  });
});
