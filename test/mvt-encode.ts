/**
 * A tiny Mapbox Vector Tile encoder for tests: builds tiles to feed the
 * decoder and the basemap without a network or a fixture file. Supports what
 * the tests need (every value type, points, lines, polygons with holes).
 */

export type EncodeValue = string | number | boolean | { float: number } | { sint: number } | { uint: number } | { int: number };

export interface EncodeFeature {
  id?: number;
  type: 1 | 2 | 3;
  props?: Record<string, EncodeValue>;
  /** Parts as [x, y] pairs; polygon rings are closed by ClosePath (don't repeat the first point). */
  parts: Array<Array<[number, number]>>;
}

export interface EncodeLayer {
  name: string;
  extent?: number;
  features: EncodeFeature[];
}

class Writer {
  bytes: number[] = [];
  varint(n: number): this {
    let v = n;
    while (v >= 0x80) {
      this.bytes.push((v % 128) | 0x80);
      v = Math.floor(v / 128);
    }
    this.bytes.push(v);
    return this;
  }
  varintBig(n: bigint): this {
    let v = n;
    while (v >= 0x80n) {
      this.bytes.push(Number(v & 0x7fn) | 0x80);
      v >>= 7n;
    }
    this.bytes.push(Number(v));
    return this;
  }
  tag(field: number, wire: number): this { return this.varint(field * 8 + wire); }
  raw(bytes: number[] | Uint8Array): this { for (const b of bytes) this.bytes.push(b); return this; }
  lengthDelimited(field: number, bytes: number[] | Uint8Array): this { return this.tag(field, 2).varint(bytes.length).raw(bytes); }
  string(field: number, s: string): this { return this.lengthDelimited(field, [...new TextEncoder().encode(s)]); }
  packed(field: number, values: number[]): this {
    const inner = new Writer();
    for (const v of values) inner.varint(v);
    return this.lengthDelimited(field, inner.bytes);
  }
}

const zigzag = (n: number) => (n < 0 ? -2 * n - 1 : 2 * n);
const command = (id: number, count: number) => (count << 3) | id;

export function encodeGeometry(type: 1 | 2 | 3, parts: Array<Array<[number, number]>>): number[] {
  const out: number[] = [];
  let cx = 0, cy = 0;
  const delta = ([x, y]: [number, number]) => {
    out.push(zigzag(x - cx), zigzag(y - cy));
    cx = x;
    cy = y;
  };
  if (type === 1) {
    out.push(command(1, parts.length));
    for (const p of parts) delta(p[0]!);
    return out;
  }
  for (const part of parts) {
    out.push(command(1, 1));
    delta(part[0]!);
    out.push(command(2, part.length - 1));
    for (const p of part.slice(1)) delta(p);
    if (type === 3) out.push(command(7, 1));
  }
  return out;
}

function encodeValue(v: EncodeValue): number[] {
  const w = new Writer();
  if (typeof v === "string") w.string(1, v);
  else if (typeof v === "boolean") w.tag(7, 0).varint(v ? 1 : 0);
  else if (typeof v === "number") {
    if (Number.isInteger(v) && v >= 0) w.tag(5, 0).varint(v);
    else {
      const b = new Uint8Array(8);
      new DataView(b.buffer).setFloat64(0, v, true);
      w.tag(3, 1).raw(b);
    }
  } else if ("float" in v) {
    const b = new Uint8Array(4);
    new DataView(b.buffer).setFloat32(0, v.float, true);
    w.tag(2, 5).raw(b);
  } else if ("sint" in v) w.tag(6, 0).varint(zigzag(v.sint));
  else if ("int" in v) w.tag(4, 0).varintBig(BigInt.asUintN(64, BigInt(v.int)));
  else w.tag(4, 0).varint(v.uint);
  return w.bytes;
}

export function encodeTile(layers: EncodeLayer[]): Uint8Array {
  const tile = new Writer();
  for (const layer of layers) {
    const keys: string[] = [];
    const values: EncodeValue[] = [];
    const valueKey = (v: EncodeValue) => JSON.stringify(v) + typeof v;
    const l = new Writer();
    l.tag(15, 0).varint(2);
    l.string(1, layer.name);
    for (const f of layer.features) {
      const tags: number[] = [];
      for (const [k, v] of Object.entries(f.props ?? {})) {
        let ki = keys.indexOf(k);
        if (ki < 0) { ki = keys.length; keys.push(k); }
        let vi = values.findIndex((x) => valueKey(x) === valueKey(v));
        if (vi < 0) { vi = values.length; values.push(v); }
        tags.push(ki, vi);
      }
      const fw = new Writer();
      if (f.id !== undefined) fw.tag(1, 0).varint(f.id);
      if (tags.length) fw.packed(2, tags);
      fw.tag(3, 0).varint(f.type);
      fw.packed(4, encodeGeometry(f.type, f.parts));
      l.lengthDelimited(2, fw.bytes);
    }
    for (const k of keys) l.string(3, k);
    for (const v of values) l.lengthDelimited(4, encodeValue(v));
    l.tag(5, 0).varint(layer.extent ?? 4096);
    tile.lengthDelimited(3, l.bytes);
  }
  return new Uint8Array(tile.bytes);
}

/** A small street-map tile in the Protomaps layers: land, a park, a lake, roads of every kind, a building, a boundary, a town. */
export function sampleTile(): Uint8Array {
  const square = (x: number, y: number, s: number): Array<[number, number]> => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
  return encodeTile([
    { name: "earth", features: [{ type: 3, props: { kind: "earth" }, parts: [square(-64, -64, 4224)] }] },
    { name: "landuse", features: [
      { type: 3, props: { kind: "park" }, parts: [square(100, 100, 600)] },
      { type: 3, props: { kind: "industrial" }, parts: [square(900, 100, 300)] },
    ] },
    { name: "water", features: [
      { type: 3, props: { kind: "lake" }, parts: [square(2000, 2000, 800)] },
      { type: 2, props: { kind: "river" }, parts: [[[0, 3500], [4096, 3600]]] },
    ] },
    { name: "roads", features: [
      { type: 2, props: { kind: "highway" }, parts: [[[0, 1000], [4096, 1000]]] },
      { type: 2, props: { kind: "major_road" }, parts: [[[1000, 0], [1000, 4096]]] },
      { type: 2, props: { kind: "medium_road" }, parts: [[[0, 2000], [4096, 2050]]] },
      { type: 2, props: { kind: "minor_road", kind_detail: "residential" }, parts: [[[0, 2500], [4096, 2500]]] },
      { type: 2, props: { kind: "path" }, parts: [[[3000, 0], [3000, 4096]]] },
      { type: 2, props: { kind: "something_new" }, parts: [[[0, 3000], [4096, 3000]]] },
    ] },
    { name: "buildings", features: [{ type: 3, props: { kind: "building", height: 12.5 }, parts: [square(1200, 1200, 80)] }] },
    { name: "boundaries", features: [{ type: 2, props: { kind: "region", admin_level: 4 }, parts: [[[0, 0], [4096, 4096]]] }] },
    { name: "places", features: [{ type: 1, props: { kind: "locality", name: "Testville", min_zoom: 8, population_rank: 9 }, parts: [[[2048, 2048]]] }] },
  ]);
}
