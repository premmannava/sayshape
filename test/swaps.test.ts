import { describe, expect, it } from "vitest";
import { screenPose, SWAP_MS, Swaps } from "../src/swaps";
import { render } from "../src/testing";

describe("one view taking another's place", () => {
  it("slides phone screens edge to edge, the other way for back, and ends in place", () => {
    for (const p of [0, 0.3, 0.8]) { const s = screenPose(p, 1, 360, true); expect(s.inDx - s.outDx).toBeCloseTo(360); }
    expect(screenPose(0, -1, 360, true).inDx).toBe(-360);
    for (const phone of [true, false]) { const s = screenPose(1, 1, 360, phone); expect(s.inDx).toBeCloseTo(0); expect(s.inAlpha).toBe(1); }
    // Wider screens cross-fade in turn, so their words are never on top of each other.
    for (let p = 0; p <= 1; p += 0.05) { const s = screenPose(p, 1, 900, false); expect(Math.min(s.inAlpha, s.outAlpha)).toBe(0); }
  });
  it("eases a tab in only when it changes, from the side it is on", () => {
    const s = new Swaps();
    expect(s.pose("t", { id: "a", index: 0 }, 0, true)).toBeNull();
    expect(s.pose("t", { id: "b", index: 1 }, 10, true)!.dx).toBeGreaterThan(0);
    expect(s.pose("t", { id: "b", index: 1 }, 10 + SWAP_MS, true)).toBeNull();
    expect(s.pose("t", { id: "a", index: 0 }, 500, true)!.dx).toBeLessThan(0);
    expect(s.pose("t", { id: "b", index: 1 }, 600, false)).toBeNull();
  });
  it("keeps drawing until a tab has arrived, then stops", () => {
    const ui = render(`state v=b\ntabs bind=v\n  tab "A" value=a\n    text "One"\n  tab "B" value=b\n    text "Two"\n`, { animate: true, clock: true });
    ui.clock.advance(1000);
    ui.sayshape.renderNow();
    ui.press("tabs");
    expect(ui.state.v).toBe("a");
    ui.sayshape.renderNow();
    ui.clock.advance(1000);
    ui.sayshape.renderNow();
    expect((ui.sayshape as unknown as { dirty: { paint: boolean } }).dirty.paint).toBe(false);
  });
});
