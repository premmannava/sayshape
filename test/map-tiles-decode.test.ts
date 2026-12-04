import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { decodeGeometry, decodeTile } from "../src/components/map/tiles/decode";
import { classify, roadClass, styleTile } from "../src/components/map/tiles/style";
import { encodeGeometry, encodeTile, sampleTile } from "./mvt-encode";

describe("MVT decoder", () => {
  it("reads points, lines and polygons with their coordinates", () => {
    const tile = decodeTile(encodeTile([{
      name: "shapes",
      features: [
        { id: 7, type: 1, parts: [[[10, 20]], [[30, 40]]] },
        { type: 2, parts: [[[0, 0], [100, 50], [200, -10]]] },
        // An outer ring clockwise on screen and a hole the other way.
        { type: 3, parts: [[[0, 0], [100, 0], [100, 100], [0, 100]], [[25, 25], [25, 75], [75, 75], [75, 25]]] },
      ],
    }]));
    expect(tile.error).toBeUndefined();
    const [point, line, polygon] = tile.layers.shapes!.features;
    expect(point).toMatchObject({ id: 7, type: 1, parts: [[10, 20], [30, 40]] });
    expect(line).toMatchObject({ type: 2, parts: [[0, 0, 100, 50, 200, -10]] });
    // ClosePath repeats each ring's first point.
    expect(polygon!.parts).toEqual([[0, 0, 100, 0, 100, 100, 0, 100, 0, 0], [25, 25, 25, 75, 75, 75, 75, 25, 25, 25]]);
    expect(tile.layers.shapes!.extent).toBe(4096);
  });

  it("reads every value type and maps keys to values per feature", () => {
    const tile = decodeTile(encodeTile([{
      name: "values", extent: 512,
      features: [
        { type: 1, parts: [[[1, 1]]], props: { name: "Mill Ave", rank: 42, ratio: 0.25, f: { float: 1.5 }, s: { sint: -12 }, u: { uint: 2 ** 40 }, i: { int: -5 }, big: { int: 2 ** 40 }, open: true, closed: false } },
        { type: 1, parts: [[[2, 2]]], props: { name: "Rural Rd", rank: 42 } },
      ],
    }]));
    const layer = tile.layers.values!;
    expect(layer.extent).toBe(512);
    expect({ ...layer.features[0]!.props }).toEqual({ name: "Mill Ave", rank: 42, ratio: 0.25, f: 1.5, s: -12, u: 2 ** 40, i: -5, big: 2 ** 40, open: true, closed: false });
    expect({ ...layer.features[1]!.props }).toEqual({ name: "Rural Rd", rank: 42 });
  });

  it("reads several layers, by name", () => {
    const tile = decodeTile(sampleTile());
    expect(Object.keys(tile.layers).sort()).toEqual(["boundaries", "buildings", "earth", "landuse", "places", "roads", "water"]);
    expect(tile.layers.roads!.features).toHaveLength(6);
  });

  it("decodes geometry commands, including repeated MoveTo for points", () => {
    expect(decodeGeometry(1, encodeGeometry(1, [[[5, 5]], [[3, 9]], [[3, 9]]]))).toEqual([[5, 5], [3, 9], [3, 9]]);
    expect(decodeGeometry(2, encodeGeometry(2, [[[0, 0], [10, 0]], [[20, 20], [30, 30], [40, 20]]]))).toEqual([[0, 0, 10, 0], [20, 20, 30, 30, 40, 20]]);
  });

  it("an empty buffer is an empty tile, not an error", () => {
    expect(decodeTile(new Uint8Array(0))).toEqual({ layers: {} });
  });

  it("never throws on malformed bytes: it reports an error and keeps what it read", () => {
    const good = sampleTile();
    // Cut short in the middle of the last layer.
    const cut = decodeTile(good.slice(0, good.length - 7));
    expect(cut.error).toBeTruthy();
    expect(Object.keys(cut.layers).length).toBeGreaterThan(0);
    // A field with an unsupported wire type (groups).
    expect(decodeTile(new Uint8Array([0x1b])).error).toMatch(/wire type/);
    // A varint that never ends.
    expect(decodeTile(new Uint8Array(12).fill(0xff)).error).toBeTruthy();
    // A length longer than the buffer.
    expect(decodeTile(new Uint8Array([0x1a, 0x7f, 0x01])).error).toMatch(/past the end/);
    // LineTo before any MoveTo.
    const bad = encodeTile([{ name: "x", features: [{ type: 2, parts: [[[0, 0], [1, 1]]] }] }]);
    const lineFirst = [...bad];
    const at = lineFirst.indexOf(9); // MoveTo(1) command byte
    lineFirst[at] = 10; // LineTo(1)
    expect(() => decodeTile(new Uint8Array(lineFirst))).not.toThrow();
  });

  it("never throws on arbitrary bytes", () => {
    fc.assert(fc.property(fc.uint8Array({ maxLength: 400 }), (bytes) => {
      const tile = decodeTile(bytes);
      expect(typeof tile.layers).toBe("object");
    }), { numRuns: 500 });
    // Random damage to a real tile.
    const good = sampleTile();
    fc.assert(fc.property(fc.integer({ min: 0, max: good.length - 1 }), fc.integer({ min: 0, max: 255 }), (i, b) => {
      const copy = good.slice();
      copy[i] = b;
      expect(() => decodeTile(copy)).not.toThrow();
    }), { numRuns: 500 });
  });
});

describe("tile styling", () => {
  it("sorts Protomaps layers into draw classes", () => {
    const styled = styleTile(decodeTile(sampleTile()));
    expect(Object.keys(styled.fills).sort()).toEqual(["building", "earth", "park", "water"]);
    expect(Object.keys(styled.lines).sort()).toEqual(["highway", "major", "medium", "minor", "path", "region", "waterway"]);
    // The unknown road kind joined the minor roads: two parts.
    expect(styled.lines.minor!.starts.length - 1).toBe(2);
    // Industrial land isn't drawn as a park.
    expect(styled.fills.park!.starts.length - 1).toBe(1);
    expect(styled.places).toEqual([expect.objectContaining({ name: "Testville", x: 2048, y: 2048, minZoom: 8 })]);
  });

  it("reads features defensively", () => {
    expect(roadClass("minor_road")).toBe("minor");
    expect(roadClass("other")).toBe("minor");
    expect(roadClass("")).toBe("minor");
    expect(roadClass("ferry")).toBeNull();
    expect(classify("roads", { type: 3, props: { kind: "highway" }, parts: [] })).toBeNull();
    expect(classify("mystery", { type: 3, props: {}, parts: [] })).toBeNull();
    expect(classify("boundaries", { type: 2, props: {}, parts: [] })).toBe("region");
    expect(classify("boundaries", { type: 2, props: { kind: "country" }, parts: [] })).toBe("country");
  });

  it("scales layers with another extent into the same space", () => {
    const styled = styleTile(decodeTile(encodeTile([{ name: "earth", extent: 512, features: [{ type: 3, parts: [[[0, 0], [512, 0], [512, 512], [0, 512]]] }] }])));
    expect(Math.max(...styled.fills.earth!.coords)).toBe(4096);
  });
});
