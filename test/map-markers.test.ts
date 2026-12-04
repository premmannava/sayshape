import { describe, expect, it } from "vitest";
import { coreComponents } from "../src/components";
import { mapComponents } from "../src/components/map";
import { marker, markerRect } from "../src/components/map/marker";
import { constrain, panBy, zoomAt } from "../src/components/map/viewport";
import { lightTheme, sizesOf } from "../src/theme";
import { render } from "../src/testing";
import { streetMapSpec } from "../playground/street-map/spec";

const components = [...coreComponents, ...mapComponents];
const WORLD_SHAPE = 512 / 1000;
const pinsAt = (fit: string) => `state picked=""\nmap bind=picked fit=${fit}\n  pin "Mill Ave Tacos" lat=33.4255 lon=-111.94\n  pin "Lakeside Grill" lat=33.431 lon=-111.9405`;

describe("a map's height", () => {
  it("keeps the world's shape when it shows the world", () => {
    const ui = render(pinsAt("world"), { components, width: 360 });
    const box = ui.find({ type: "map" }).box!;
    expect(box.h).toBeCloseTo(box.w * WORLD_SHAPE, 5);
  });

  it("is made taller on a narrow canvas when framed on its pins, never past nine tenths of its width", () => {
    for (const width of [240, 360, 420]) {
      const ui = render(pinsAt("pins"), { components, width });
      const box = ui.find({ type: "map" }).box!;
      expect(box.h).toBeCloseTo(Math.min(box.w * 0.9, sizesOf(lightTheme).mapMin), 5);
      expect(box.h).toBeGreaterThan(box.w * WORLD_SHAPE);
    }
  });

  it("keeps the world's shape on a wide canvas, where it is already tall enough", () => {
    const ui = render(pinsAt("pins"), { components, width: 1000 });
    const box = ui.find({ type: "map" }).box!;
    expect(box.h).toBeCloseTo(box.w * WORLD_SHAPE, 5);
  });
});

describe("a view in a box taller than the world", () => {
  // 300 wide shows the world 150 tall at zoom 1; the box is 270 tall.
  const w = 300, h = 270, worldH = 150;

  it("can't zoom out past the world filling the box's height", () => {
    expect(constrain({ zoom: 1, dx: 0, dy: 0 }, w, h, 128, worldH).zoom).toBeCloseTo(h / worldH, 10);
    expect(zoomAt({ zoom: 4, dx: -300, dy: -200 }, 0.01, 150, 135, w, h, 128, worldH).zoom).toBeCloseTo(h / worldH, 10);
  });

  it("never pans past the world's edges", () => {
    const view = panBy({ zoom: 4, dx: -300, dy: -200 }, -10_000, -10_000, w, h, 128, worldH);
    expect(view.dx).toBe(w - w * 4);
    expect(view.dy).toBe(h - worldH * 4);
    expect(panBy(view, 10_000, 10_000, w, h, 128, worldH)).toMatchObject({ dx: 0, dy: 0 });
  });

  it("is what it was before for a box in the world's own shape", () => {
    expect(constrain({ zoom: 0.5, dx: 9, dy: 9 }, 600, 300)).toEqual({ zoom: 1, dx: 0, dy: 0 });
    expect(constrain({ zoom: 2, dx: -900, dy: -900 }, 600, 300)).toEqual({ zoom: 2, dx: -600, dy: -300 });
  });
});

describe("marker pins", () => {
  it("stand on their place: the point at the place, the head above it", () => {
    const m = marker(5);
    expect(m.r).toBe(8);
    expect(m.lift).toBeGreaterThan(m.r);
    const rect = markerRect(100, 100, m);
    expect(rect.y + rect.h).toBe(100);
    expect(rect.y).toBeCloseTo(100 - m.lift - m.r, 10);
  });

  it("are picked by pressing the head, not only the exact place", () => {
    const ui = render(pinsAt("pins"), { components, width: 600 });
    const box = ui.find({ type: "map" }).box!;
    const data = box.data as { pins: Array<{ label: string }>; groups: Array<{ items: Array<{ label: string; size: number }>; x: number; y: number }> };
    const group = data.groups.find((g) => g.items[0]!.label === "Lakeside Grill")!;
    const m = marker(group.items[0]!.size);
    ui.click(box.x + group.x, box.y + group.y - m.lift);
    expect(ui.state.picked).toBe("Lakeside Grill");
  });

  it("draw their labels where no two overlap, at phone and desktop widths", () => {
    for (const width of [340, 700]) {
      const ui = render(streetMapSpec, { components, width });
      const names = new Set(["Mill Ave Tacos", "Fifth Street Noodles", "Lakeside Grill", "University Pizza", "Ash Avenue Café", "Farmer Street Kitchen"]);
      const drawn = ui.drawOps.filter((o) => o.op === "fillText" && names.has(String(o.args[0])));
      expect(drawn.length).toBeGreaterThan(0);
      // Each label is about 12 px tall: two on the same line must not share any width.
      const rects = drawn.map((o) => ({ x: Number(o.args[1]), y: Number(o.args[2]), w: String(o.args[0]).length * 6 }));
      for (let i = 0; i < rects.length; i++) {
        for (let j = i + 1; j < rects.length; j++) {
          const a = rects[i]!, b = rects[j]!;
          const apart = Math.abs(a.y - b.y) >= 14 || a.x + a.w <= b.x || b.x + b.w <= a.x;
          expect(apart).toBe(true);
        }
      }
    }
  });
});
