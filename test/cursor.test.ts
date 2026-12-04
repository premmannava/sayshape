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
});
