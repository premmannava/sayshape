/**
 * segmented over a value that is none of its options (a typo, a value set elsewhere, a missing
 * state): nothing is drawn or announced as chosen, an arrow key starts from the first option, and
 * Tab still reaches the control.
 */
import { describe, expect, it } from "vitest";
import { render as renderDefault } from "../src/testing";
import { lightTheme, systemLightTheme } from "../src/theme";

type UI = ReturnType<typeof renderDefault>;

const UNMATCHED = `state view="Quarter"\nsegmented bind=view label="Period" options="Week,Month,Year"`;
const MATCHED = `state view="Month"\nsegmented bind=view label="Period" options="Week,Month,Year"`;

/** The options a segmented control tells screen readers are checked. */
function checked(ui: UI): string[] {
  type A = ReturnType<UI["accessibility"]>;
  const find = (n: A): A | undefined => (n.role === "radiogroup" ? n : n.children.map(find).find(Boolean));
  const group = find(ui.accessibility({ full: true }));
  return group?.children.filter((c) => c.checked).map((c) => c.name ?? "") ?? [];
}

/** The chosen tile is filled in the theme's raised color; nothing else in these specs is. */
const tiles = (ui: UI, raised: string) => ui.drawOps.filter((o) => o.op === "fill" && o.fillStyle === raised).length;

describe("segmented over a value that is none of its options", () => {
  it("announces nothing as checked", () => {
    expect(checked(renderDefault(UNMATCHED, { width: 400 }))).toEqual([]);
    expect(checked(renderDefault(`segmented bind=view label="Period" options="Week,Month"`, { width: 400 }))).toEqual([]);
    expect(checked(renderDefault(MATCHED, { width: 400 }))).toEqual(["Month"]);
  });

  for (const theme of [systemLightTheme, lightTheme]) {
    it(`draws no chosen tile (${theme === lightTheme ? "Teal" : "system"})`, () => {
      const raised = theme.colors.raised;
      expect(tiles(renderDefault(MATCHED, { width: 400, theme }), raised)).toBeGreaterThan(0);
      expect(tiles(renderDefault(UNMATCHED, { width: 400, theme }), raised)).toBe(0);
    });
  }

  it("draws every label as not chosen (Teal: muted, none in ink)", () => {
    const ui = renderDefault(UNMATCHED, { width: 400, theme: lightTheme });
    const labels = ui.drawOps.filter((o) => o.op === "fillText" && ["Week", "Month", "Year"].includes(String(o.args[0])));
    expect(labels).toHaveLength(3);
    expect(labels.every((o) => o.fillStyle === lightTheme.colors.muted)).toBe(true);
  });

  it("is reached with Tab, and an arrow key then picks the first option", () => {
    for (const k of ["ArrowRight", "ArrowLeft"]) {
      const ui = renderDefault(UNMATCHED, { width: 400 });
      ui.tab();
      expect(ui.focused?.type).toBe("segmented");
      ui.key(k);
      expect(ui.state.view).toBe("Week");
      expect(checked(ui)).toEqual(["Week"]);
      ui.key("ArrowRight");
      expect(ui.state.view).toBe("Month");
    }
  });

  it("still moves from the chosen option when there is one", () => {
    const ui = renderDefault(MATCHED, { width: 400 });
    ui.tab();
    ui.key("ArrowRight");
    expect(ui.state.view).toBe("Year");
    ui.key("ArrowLeft");
    ui.key("ArrowLeft");
    ui.key("ArrowLeft");
    expect(ui.state.view).toBe("Week");
  });
});
