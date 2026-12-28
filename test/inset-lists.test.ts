import { describe, expect, it } from "vitest";
import { extendTheme, lightTheme, sizesOf, systemDarkTheme, systemLightTheme, type Theme } from "../src/theme";
import { render, type DrawOp } from "../src/testing";

const LIST = `list
  list-item "Wi-Fi" trailing="Home"
  list-item "Bluetooth" trailing="On"
  list-item "Battery" detail="Health 92%"
`;

/** What a spec draws with a theme, and the list's box. */
function draw(spec: string, theme: Theme) {
  const ui = render(spec, { theme, animate: false });
  const ops = ui.drawOps;
  const list = ui.findAll("list")[0]?.box ?? null;
  const items = ui.findAll("list-item").map((f) => f.box!);
  const checks = ui.findAll("check").map((f) => f.box!);
  ui.destroy();
  return { ops, list: list!, items, checks };
}

const raisedFills = (ops: DrawOp[], t: Theme) => ops.filter((o) => o.op === "fill" && o.fillStyle === t.colors.raised);
const shadowed = (ops: DrawOp[]) => ops.filter((o) => o.op === "fill" && o.shadow);
const separators = (ops: DrawOp[], t: Theme) => ops.filter((o) => o.op === "fillRect" && o.fillStyle === t.colors.line && o.args[3] === 1);
const outlines = (ops: DrawOp[], t: Theme) => ops.filter((o) => o.op === "stroke" && o.strokeStyle === t.colors.line);

/** The system theme without the inset trait: every other system token, lists drawn as the default themes draw them. */
const withoutInset = (t: Theme): Theme => ({ ...t, shapes: { ...t.shapes, lists: undefined } });

describe("lists in the default themes draw as before", () => {
  it("lightTheme: one plain raised panel, separators at 0.7, one outline", () => {
    const { ops } = draw(LIST, lightTheme);
    expect(raisedFills(ops, lightTheme)).toHaveLength(1);
    expect(shadowed(ops)).toHaveLength(0);
    const seps = separators(ops, lightTheme);
    expect(seps).toHaveLength(2);
    for (const s of seps) expect(s.globalAlpha).toBeCloseTo(0.7);
    expect(outlines(ops, lightTheme)).toHaveLength(1);
  });

  it("lightTheme: a separator starts where the row below it has its text, as before", () => {
    const spec = `list\n  list-item "Notifications" icon=bell\n  list-item "Battery"\n  list-item "Privacy" icon=lock\n`;
    const { ops, list } = draw(spec, lightTheme);
    const { listPadX, listIcon, listIconGap } = sizesOf(lightTheme);
    expect(separators(ops, lightTheme).map((s) => s.args[0])).toEqual([list.x + listPadX, list.x + listPadX + listIcon + listIconGap]);
  });

  it("the system theme with lists left out draws its list the same way, and the trait is what changes it", () => {
    const plain = withoutInset(systemLightTheme);
    const a = draw(LIST, plain), b = draw(LIST, systemLightTheme);
    expect(shadowed(a.ops)).toHaveLength(0);
    expect(raisedFills(a.ops, plain)).toHaveLength(1);
    expect(shadowed(b.ops).length).toBeGreaterThan(0);
  });
});

describe("inset lists (shapes.lists inset)", () => {
  for (const theme of [systemLightTheme, systemDarkTheme]) {
    it(`${theme.name}: the rows sit on one raised card with a soft shadow`, () => {
      const { ops } = draw(LIST, theme);
      const fills = raisedFills(ops, theme);
      // The card's close shadow and faint wide one: two fills of the one path, both shadowed.
      expect(fills).toHaveLength(2);
      for (const f of fills) expect(f.shadow?.color).toBe(theme.colors.shadow);
      // No line round it: the shadow and its color tell it from the page.
      expect(outlines(ops, theme)).toHaveLength(0);
    });
  }

  it("draws n-1 full-strength separators, inset to where each row's text starts", () => {
    const spec = `list
  list-item "Notifications" icon=bell
  list-item "Privacy" icon=lock
  list-item "Battery"
  list-item "General" icon=settings
`;
    const { ops, list } = draw(spec, systemLightTheme);
    const seps = separators(ops, systemLightTheme);
    expect(seps).toHaveLength(3);
    // Icons sit on tiles 8 px larger than they are.
    const { listPadX, listIconGap } = sizesOf(systemLightTheme), listIcon = sizesOf(systemLightTheme).listIcon + 8;
    const xs = seps.map((s) => s.args[0] as number);
    // Each row's own separator, under it: past the icon under the first two, at the text's padding under the third.
    expect(xs[0]).toBe(list.x + listPadX + listIcon + listIconGap);
    expect(xs[1]).toBe(list.x + listPadX + listIcon + listIconGap);
    expect(xs[2]).toBe(list.x + listPadX);
    for (const s of seps) {
      expect(s.args[0] as number).toBeGreaterThan(list.x);
      // To the right edge, not past it.
      expect((s.args[0] as number) + (s.args[2] as number)).toBe(list.x + list.w);
      expect(s.globalAlpha).toBe(1);
    }
    // None under the last row.
    const last = list.y + list.h - 1;
    for (const s of seps) expect(s.args[1] as number).toBeLessThan(last - 20);
  });

  it("makes every row at least 44 tall, even when the theme's padding is short", () => {
    const tight = extendTheme(systemLightTheme, { sizes: { listPadY: 4 } });
    const spec = `${LIST}  check "Low Power Mode"\n`;
    const { items, checks, list } = draw(spec, tight);
    for (const b of items) expect(b.h).toBeGreaterThanOrEqual(44);
    // Rows that aren't list-items too: the check sits in the middle of its 44.
    const check = checks[0]!;
    const rowTop = items[items.length - 1]!.y + items[items.length - 1]!.h;
    expect(list.y + list.h - rowTop).toBe(44);
    expect(check.y - rowTop).toBeCloseTo(rowTop + 44 - (check.y + check.h), 5);
    // Without the trait the same padding makes shorter rows.
    expect(draw(spec, withoutInset(tight)).items[0]!.h).toBeLessThan(44);
  });

  it("with surfaces lines keeps a hairline outline, with no fill or shadow, and keeps the 44 rows", () => {
    const lines = extendTheme(systemLightTheme, { surfaces: "lines", sizes: { listPadY: 4 } });
    expect(lines.shapes?.lists).toBe("inset");
    const { ops, items } = draw(LIST, lines);
    expect(raisedFills(ops, lines)).toHaveLength(0);
    expect(shadowed(ops)).toHaveLength(0);
    expect(outlines(ops, lines)).toHaveLength(1);
    for (const b of items) expect(b.h).toBeGreaterThanOrEqual(44);
  });

  it("inside a card stays flat: no second card, no outline, only the inset separators", () => {
    const inCard = `card\n${LIST.split("\n").map((l) => (l ? `  ${l}` : l)).join("\n")}`;
    const textCard = `card\n  text "Wi-Fi"\n`;
    const a = draw(inCard, systemLightTheme), b = draw(textCard, systemLightTheme);
    expect(shadowed(a.ops)).toHaveLength(shadowed(b.ops).length);
    expect(raisedFills(a.ops, systemLightTheme).filter((f) => f.shadow)).toHaveLength(raisedFills(b.ops, systemLightTheme).filter((f) => f.shadow).length);
    expect(outlines(a.ops, systemLightTheme)).toHaveLength(outlines(b.ops, systemLightTheme).length);
    expect(separators(a.ops, systemLightTheme)).toHaveLength(2);
    for (const s of separators(a.ops, systemLightTheme)) expect(s.args[0] as number).toBeGreaterThan(a.list.x);
  });
});
