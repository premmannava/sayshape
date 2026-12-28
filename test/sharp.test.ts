import { describe, expect, it } from "vitest";
import { sharpPart } from "../src/sharp";

const page = { width: 375, height: 4000 };

describe("the part drawn again when a page is zoomed", () => {
  it("is nothing at the page's own size, or out of sight", () => {
    expect(sharpPart({ x: 0, y: 0, w: 375, h: 700 }, page, 3, 1)).toBeNull();
    expect(sharpPart({ x: 0, y: 5000, w: 180, h: 350 }, page, 3, 2)).toBeNull();
    expect(sharpPart({ x: 0, y: -900, w: 180, h: 350 }, page, 3, 2)).toBeNull();
  });
  it("covers what's in sight, inside the canvas, on its own pixels", () => {
    const seen = { x: 100, y: 1000.3, w: 187, h: 350 }, p = sharpPart(seen, page, 3, 2)!;
    expect(p.rect.x).toBeLessThanOrEqual(seen.x);
    expect(p.rect.y + p.rect.h).toBeGreaterThanOrEqual(seen.y + seen.h);
    expect(p.rect.x + p.rect.w).toBeLessThanOrEqual(page.width);
    expect(p.rect.y * 3).toBeCloseTo(Math.round(p.rect.y * 3));
    expect(p.scale).toBe(6);
  });
  it("stays within what a phone's canvas can hold, on big screens and at any zoom", () => {
    for (const zoom of [1.1, 2, 5]) {
      const p = sharpPart({ x: 0, y: 0, w: 1400 / zoom, h: 1000 / zoom }, { width: 1400, height: 6000 }, 3, zoom)!;
      expect(p.rect.w * p.rect.h * p.scale ** 2).toBeLessThanOrEqual(8_000_001);
    }
  });
});
