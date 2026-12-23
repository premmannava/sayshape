/** Links and pictures in table cells: format=link, format=image, href= and dressing them unasked. */
import { describe, expect, it } from "vitest";
import type { TableGeometry } from "../src/components/table";
import { render } from "../src/testing";

const ROWS = `state s=[{name: "Tent", url: "https://www.example.com/shop/tent/", pic: "https://img.example/tent.png"}, {name: "Stove", url: "javascript:alert(1)", pic: ""}, {name: "Lamp", url: "https://b.example/;emit:gone{x}", pic: "https://other.example/lamp"}]\n`;
const draw = (cols: string, props = "", width = 600) => render(`${ROWS}table items=s ${props}\n${cols}`, { width });
const geo = (ui: ReturnType<typeof draw>) => ui.find("table").box!.data as TableGeometry;
const texts = (ui: ReturnType<typeof draw>, ci: number) => geo(ui).rows.map((r) => r.cells[ci]!.full);
/** The addresses handed to the host from here on. */
const opens = (ui: ReturnType<typeof draw>) => {
  const list: string[] = [];
  ui.sayshape.on("open", ({ url }) => list.push(url));
  return list;
};
const press = (ui: ReturnType<typeof draw>, detail: string) => {
  const h = ui.hits.find((x) => x.detail === detail)!;
  ui.click(h.box.x + h.box.w / 2, h.box.y + h.box.h / 2);
};

describe("links in a table", () => {
  it("href= opens another field's address from the cell's own text", () => {
    const ui = draw(`  table-column "Item" field=name href=url\n`);
    expect(ui.diagnostics).toEqual([]);
    expect(texts(ui, 0)).toEqual(["Tent", "Stove", "Lamp"]);
    const opened = opens(ui);
    press(ui, "link:0:0");
    expect(opened).toEqual(["https://www.example.com/shop/tent/"]);
  });

  it("never makes a link of an address that isn't https", () => {
    const ui = draw(`  table-column "Item" field=name href=url\n`);
    expect(ui.hits.map((h) => h.detail)).not.toContain("link:1:0");
  });

  it("hands an address over whole: data can't add actions to it", () => {
    const ui = draw(`  table-column "Item" field=name href=url\n`);
    const opened = opens(ui);
    press(ui, "link:2:0");
    expect(ui.emitted).toEqual([]);
    expect(opened).toEqual(["https://b.example/;emit:gone{x}"]);
  });

  it("format=link shows a short address", () => {
    expect(texts(draw(`  table-column "Page" field=url format=link\n`), 0)[0]).toBe("example.com/shop/tent");
  });

  it("opens the link, not the row, and still selects the row beside it", () => {
    const ui = render(`${ROWS}state picked=""\ntable items=s key=name bind=picked\n  table-column "Item" field=name href=url\n  table-column "Again" field=name\n`, { width: 600 });
    press(ui, "link:0:0");
    expect(ui.state.picked).toBe("");
    const row = ui.hits.find((h) => String(h.detail).startsWith("row:") || String(h.detail).startsWith("key:") || (h.box.node.type === "table" && h.box.w > 500 && !String(h.detail).startsWith("sort:")))!;
    ui.click(row.box.x + row.box.w - 30, row.box.y + row.box.h / 2);
    expect(ui.state.picked).toBe("Tent");
  });

  it("can be reached with Tab and read as a link", () => {
    const ui = draw(`  table-column "Item" field=name href=url\n`);
    for (let i = 0; i < 6 && ui.sayshape.focus?.detail !== "link:0:0"; i++) ui.tab();
    const opened = opens(ui);
    ui.key("Enter");
    expect(opened).toHaveLength(1);
    expect(JSON.stringify(ui.accessibility({ full: true }))).toMatch(/"role":"link","name":"Tent"|"name":"Tent"[^}]*"role":"link"/);
    expect(ui.copyText().match(/Tent/g)).toHaveLength(1);
  });
});

describe("pictures in a table", () => {
  it("draws a small picture, and a dash where there's none", () => {
    const ui = draw(`  table-column "Photo" field=pic format=image\n  table-column "Item" field=name\n`);
    expect(ui.diagnostics).toEqual([]);
    const [tent, stove] = geo(ui).rows;
    expect(tent!.cells[0]!.image).toBe("https://img.example/tent.png");
    expect(stove!.cells[0]!.full).toBe("—");
    // Its row is tall enough for it, and the column no wider than it needs.
    expect(tent!.h).toBeGreaterThan(stove!.h);
    expect(geo(ui).columns[0]!.w).toBeLessThan(120);
    expect(ui.text().join(" ")).not.toContain("https://");
  });
});

describe("dressing addresses", () => {
  const bare = (rows: string, cols: string, props = "") => render(`state s=${rows}\ntable items=s ${props}\n${cols}`, { width: 600 });

  it("makes links and pictures of columns that hold nothing else, without being asked", () => {
    const ui = bare(`[{site: "https://a.example/x", logo: "https://a.example/l", shot: "https://a.example/s.PNG?w=2"}]`, `  table-column field=site\n  table-column field=logo\n  table-column field=shot\n`);
    const [c] = geo(ui).rows;
    expect(c!.cells[0]).toMatchObject({ full: "a.example/x", link: "https://a.example/x" });
    expect(c!.cells[1]!.image).toBe("https://a.example/l");
    expect(c!.cells[2]!.image).toBe("https://a.example/s.PNG?w=2");
  });

  it("leaves mixed columns, written formats and dress=false alone", () => {
    const col = `  table-column field=site\n`;
    expect(geo(bare(`[{site: "https://a.example"}, {site: "none"}]`, col)).rows[0]!.cells[0]!.link).toBeUndefined();
    expect(geo(bare(`[{site: "https://a.example"}]`, `  table-column field=site format=text\n`)).rows[0]!.cells[0]!.full).toBe("https://a.example");
    expect(geo(bare(`[{site: "https://a.example"}]`, col, "dress=false")).rows[0]!.cells[0]!.full).toBe("https://a.example");
  });
});
