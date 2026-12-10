import { describe, expect, it } from "vitest";
import { render } from "../src/testing";

describe("cursors", () => {
  it("inspect mode shows a hand, not a crosshair, and the arrow again when it ends", () => {
    const ui = render(`text "Hi"\n`);
    const canvas = ui.sayshape.canvas as unknown as { style: { cursor?: string } };
    ui.sayshape.inspector.setInspecting(true);
    expect(canvas.style.cursor).toBe("pointer");
    ui.sayshape.inspector.setInspecting(false);
    expect(canvas.style.cursor).toBe("default");
    ui.destroy();
  });

  it("shows a hand over anything that can be pressed, and the arrow again off it", () => {
    const ui = render(`state n=0\ncolumn\n  text "Cart"\n  button "Place order" on=emit:order\n  tile "Likes" on=inc:n\n`);
    const canvas = ui.sayshape.canvas as unknown as { style: { cursor?: string } };
    for (const q of [{ text: "Place order" }, { type: "tile" }] as const) {
      const b = ui.find(q).box!;
      ui.hover(b.x + b.w / 2, b.y + b.h / 2);
      expect(canvas.style.cursor, JSON.stringify(q)).toBe("pointer");
      ui.hover(b.x + b.w / 2, ui.sayshape.metrics.height - 1);
      expect(canvas.style.cursor).toBe("default");
    }
    ui.destroy();
  });
});
