/**
 * Tables that dress themselves, and form labels: ID numbers stay as written,
 * a "$" in a title dresses only amounts, a segmented label among fields in
 * rows shows and lines up with the fields' labels, and Show all folds back.
 */
import { describe, expect, it } from "vitest";
import { render, type Rendered } from "../src/testing";
import { dressColumns, type DressColumn } from "../src/components/table-dress";
import { toData } from "../src/data";
import type { Value } from "../src/types";

const data = (v: unknown) => toData(v) as Value[];

const texts = (ui: Rendered) => ui.drawOps.filter((o) => o.op === "fillText").map((o) => String(o.args[0]));
const col = (field: string, label = field): DressColumn => ({ field, label, format: "text", align: "left", bar: false, written: { format: false, tone: false, align: false, bar: false } });

const DEALS = JSON.stringify([
  { deal: 3100, ticket: 8800, amount: 1200, qty: 3 },
  { deal: 3101, ticket: 8801, amount: 4800, qty: 12 },
  { deal: 3102, ticket: 8802, amount: 2500, qty: 7 },
  { deal: 3103, ticket: 8803, amount: 900, qty: 1 },
  { deal: 3104, ticket: 8804, amount: 3300, qty: 5 },
]);
const TABLE = `state deals=${DEALS}
table "Deals ($)" items=deals total=true
  table-column field=deal
  table-column field=ticket
  table-column field=amount
  table-column field=qty`;

describe("ID numbers in dressed tables", () => {
  it("keeps whole numbers that run one after another as written", () => {
    const items = data(JSON.parse(DEALS));
    const [deal, ticket] = dressColumns([col("deal"), col("ticket")], items, "Deals ($)");
    expect(deal!.asWritten).toBe(true);
    expect(deal!.format).toBe("text");
    expect(ticket!.asWritten).toBe(true);
  });

  it("finds codes in any order, with a few gaps", () => {
    const items = data([3105, 3101, 3104, 3102, 3100, 3103, 3108].map((id) => ({ id2: id })));
    expect(dressColumns([col("id2")], items, "")[0]!.asWritten).toBe(true);
  });

  it("doesn't take amounts, repeats or fractions for codes", () => {
    const amounts = data([1200, 4800, 2500, 900].map((v) => ({ v })));
    expect(dressColumns([col("v")], amounts, "")[0]!.asWritten).toBeUndefined();
    const repeats = data([3, 3, 4, 5].map((v) => ({ v })));
    expect(dressColumns([col("v")], repeats, "")[0]!.asWritten).toBeUndefined();
    const hours = data([1, 2, 3, 4, 5].map((h) => ({ hours: h + 0.5 })));
    expect(dressColumns([col("hours")], hours, "")[0]!.asWritten).toBeUndefined();
  });

  for (const width of [320, 600]) {
    it(`shows them without money or separators, and leaves them out of the total, at ${width}px`, () => {
      const ui = render(TABLE, { width });
      const t = texts(ui);
      expect(t).toContain("3100");
      expect(t).toContain("8800");
      expect(t).not.toContain("$3,100");
      expect(t).not.toContain("8,800");
      expect(t).not.toContain("$3,100.00");
      // Their sums aren't totals.
      expect(t.some((s) => /15,?510/.test(s))).toBe(false);
      expect(t.some((s) => /44,?010/.test(s))).toBe(false);
      // The amount is still money and still totalled.
      expect(t.some((s) => /^\$12,700/.test(s))).toBe(true);
      ui.destroy();
    });
  }
});

describe("a $ in the title", () => {
  it("makes only amount columns money: quantities stay numbers", () => {
    const ui = render(TABLE, { width: 600 });
    const t = texts(ui);
    expect(t).toContain("12");
    expect(t).not.toContain("$12");
    expect(t).not.toContain("$12.00");
    ui.destroy();
  });

  it("still dresses a column money when its own header shows the dollar", () => {
    const [c] = dressColumns([col("qty", "Fee ($)")], data([{ qty: 3 }, { qty: 12 }, { qty: 9 }]), "");
    expect(c!.format).toBe("money");
  });

  it("dresses price and cost columns money from the title, as before", () => {
    const items = data([{ price: 12.5, hours: 3, units: 4 }, { price: 9, hours: 7, units: 2 }]);
    const [price, hours, units] = dressColumns([col("price"), col("hours"), col("units")], items, "Prices ($)");
    expect(price!.format).toBe("money");
    expect(hours!.format).toBe("number");
    expect(units!.format).toBe("number");
  });
});

describe("segmented labels among fields in rows", () => {
  const ROOM = `state first="" last="" room="Kitchen"
card
  row
    input "First name" bind=first
    input "Last name" bind=last
  segmented bind=room options="Kitchen,Bath,Bedroom" label="Room"`;

  for (const width of [320, 600]) {
    it(`shows the label when the card's fields sit in a row, at ${width}px`, () => {
      const ui = render(ROOM, { width });
      expect(texts(ui)).toContain("Room");
      ui.destroy();
    });
  }

  it("keeps a view switcher's label hidden", () => {
    const ui = render(`state q="" n="" view="Chart" rows=[{"m":"Jan","v":3},{"m":"Feb","v":5}]
card
  row
    input "Search" bind=q
    input "Name" bind=n
  segmented bind=view options="Chart,Table" label="View"
  chart kind=bar items=rows x=m y=v if={view == "Chart"}
  text "table" if={view == "Table"}`, { width: 600 });
    expect(texts(ui)).not.toContain("View");
    ui.destroy();
  });
});

describe("labels lined up in a row", () => {
  const ROW = `state floor="1" room="Kitchen"
card
  row
    select "Floor" bind=floor items=["1","2"]
    segmented bind=room options="Kitchen,Bath" label="Room"`;
  const labelY = (ui: Rendered, text: string) => Number(ui.drawOps.find((o) => o.op === "fillText" && o.args[0] === text)!.args[2]);

  for (const width of [320, 600]) {
    it(`puts a select's and a segmented control's labels on one line at ${width}px`, () => {
      const ui = render(ROW, { width });
      const select = ui.find({ type: "select" }).box!;
      const seg = ui.find({ type: "segmented" }).box!;
      if (Math.abs(select.y - seg.y) < 1 || Math.abs(select.y + select.h / 2 - (seg.y + seg.h / 2)) < 1) {
        expect(labelY(ui, "Room")).toBeCloseTo(labelY(ui, "Floor"), 5);
      }
      ui.destroy();
    });
  }
});

describe("Show all on a long table", () => {
  const rows = Array.from({ length: 14 }, (_, i) => ({ name: `Item ${i + 1}`, cost: 100 + i }));
  const SPEC = `state rows=${JSON.stringify(rows)}
table items=rows
  table-column field=name
  table-column field=cost`;
  const toggle = (ui: Rendered) => {
    const h = ui.hits.find((x) => x.box.node.type === "table" && x.detail === "rows:all");
    if (!h) throw new Error("no Show all line");
    ui.click(h.box.x + h.box.w / 2, h.box.y + h.box.h / 2);
  };

  it("offers Show fewer once it's open, which folds it again", () => {
    const ui = render(SPEC, { width: 600 });
    expect(texts(ui)).not.toContain("Item 14");
    expect(texts(ui).some((t) => t.startsWith("Show all"))).toBe(true);
    toggle(ui);
    expect(texts(ui)).toContain("Item 14");
    expect(texts(ui)).toContain("Show fewer");
    expect(JSON.stringify(ui.accessibility({ full: true }))).toContain("Show fewer");
    toggle(ui);
    expect(texts(ui)).not.toContain("Item 14");
    expect(texts(ui).some((t) => t.startsWith("Show all"))).toBe(true);
    ui.destroy();
  });
});
