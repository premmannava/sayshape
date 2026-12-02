/**
 * A small Mapbox Vector Tile (MVT 2.x) decoder: protobuf wire format, then
 * Tile → Layer → Feature with keys and values, and geometry commands. Our own
 * (the library has no runtime dependencies, CLAUDE.md rule 9), and only what
 * drawing a basemap needs. Spec: https://github.com/mapbox/vector-tile-spec
 *
 * It never throws: bad bytes give the layers read so far and an `error`, and
 * the tile manager treats any error as a failed tile.
 */

export type PropValue = string | number | boolean;
/** 1 point, 2 line, 3 polygon (0 unknown). */
export type GeomType = 0 | 1 | 2 | 3;

export interface VectorFeature {
  id?: number;
  type: GeomType;
  props: Record<string, PropValue>;
  /**
   * Parts in tile coordinates (0..extent, a little past it in the buffer):
   * each a flat [x0, y0, x1, y1, ...]. Points: one part per point. Lines: one
   * part per line. Polygons: one part per ring (exterior rings clockwise on
   * screen, holes the other way, so a nonzero fill cuts them out).
   */
  parts: number[][];
}

export interface VectorLayer {
  name: string;
  extent: number;
  features: VectorFeature[];
}

export interface VectorTile {
  layers: Record<string, VectorLayer>;
  /** Set when the bytes weren't a well-formed tile: what's in layers is partial. */
  error?: string;
}

class Malformed extends Error {}

/** Reads protobuf wire types from a byte array, checking every bound. */
class Reader {
  pos: number;
  constructor(readonly buf: Uint8Array, start = 0, readonly end = buf.length) { this.pos = start; }

  get more(): boolean { return this.pos < this.end; }

  varint(): number {
    let result = 0, shift = 1;
    for (let i = 0; i < 10; i++) {
      if (this.pos >= this.end) throw new Malformed("varint runs past the end");
      const b = this.buf[this.pos++]!;
      // Multiply rather than shift: past 32 bits, shifts wrap in JavaScript.
      result += (b & 0x7f) * shift;
      if (b < 0x80) return result;
      shift *= 128;
    }
    throw new Malformed("varint longer than 10 bytes");
  }

  /** A varint read exactly, for int64 values, whose negatives are ten bytes of two's complement. */
  varintBig(): bigint {
    let result = 0n, shift = 0n;
    for (let i = 0; i < 10; i++) {
      if (this.pos >= this.end) throw new Malformed("varint runs past the end");
      const b = this.buf[this.pos++]!;
      result |= BigInt(b & 0x7f) << shift;
      if (b < 0x80) return result;
      shift += 7n;
    }
    throw new Malformed("varint longer than 10 bytes");
  }

  zigzag(): number {
    const n = this.varint();
    return n % 2 === 1 ? -(n + 1) / 2 : n / 2;
  }

  bytes(): { start: number; end: number } {
    const len = this.varint();
    const start = this.pos, end = start + len;
    if (end > this.end) throw new Malformed("field runs past the end");
    this.pos = end;
    return { start, end };
  }

  string(): string {
    const { start, end } = this.bytes();
    return utf8(this.buf, start, end);
  }

  fixed32(): DataView {
    if (this.pos + 4 > this.end) throw new Malformed("fixed32 runs past the end");
    const view = new DataView(this.buf.buffer, this.buf.byteOffset + this.pos, 4);
    this.pos += 4;
    return view;
  }

  fixed64(): DataView {
    if (this.pos + 8 > this.end) throw new Malformed("fixed64 runs past the end");
    const view = new DataView(this.buf.buffer, this.buf.byteOffset + this.pos, 8);
    this.pos += 8;
    return view;
  }

  skip(wire: number): void {
    if (wire === 0) this.varint();
    else if (wire === 1) this.fixed64();
    else if (wire === 2) this.bytes();
    else if (wire === 5) this.fixed32();
    else throw new Malformed(`unsupported wire type ${wire}`);
  }
}

let decoder: TextDecoder | null = null;
function utf8(buf: Uint8Array, start: number, end: number): string {
  if (typeof TextDecoder !== "undefined") {
    decoder ??= new TextDecoder("utf-8");
    return decoder.decode(buf.subarray(start, end));
  }
  let s = "";
  for (let i = start; i < end; i++) s += String.fromCharCode(buf[i]!);
  return s;
}

/** A packed repeated varint field: the reader is just past its tag. */
function readPacked(r: Reader, wire: number, out: number[]): void {
  if (wire === 0) { out.push(r.varint()); return; }
  if (wire !== 2) throw new Malformed("repeated field with the wrong wire type");
  const { start, end } = r.bytes();
  const inner = new Reader(r.buf, start, end);
  while (inner.more) out.push(inner.varint());
}

function readValue(r: Reader): PropValue | undefined {
  const { start, end } = r.bytes();
  const v = new Reader(r.buf, start, end);
  let value: PropValue | undefined;
  while (v.more) {
    const tag = v.varint(), field = Math.floor(tag / 8), wire = tag & 7;
    if (field === 1 && wire === 2) value = v.string();
    else if (field === 2 && wire === 5) value = v.fixed32().getFloat32(0, true);
    else if (field === 3 && wire === 1) value = v.fixed64().getFloat64(0, true);
    else if (field === 4 && wire === 0) value = Number(BigInt.asIntN(64, v.varintBig()));
    else if (field === 5 && wire === 0) value = v.varint();
    else if (field === 6 && wire === 0) value = v.zigzag();
    else if (field === 7 && wire === 0) value = v.varint() !== 0;
    else v.skip(wire);
  }
  return value;
}

interface RawFeature { id?: number; type: GeomType; tags: number[]; geometry: number[] }

function readFeature(r: Reader): RawFeature {
  const { start, end } = r.bytes();
  const f = new Reader(r.buf, start, end);
  const out: RawFeature = { type: 0, tags: [], geometry: [] };
  while (f.more) {
    const tag = f.varint(), field = Math.floor(tag / 8), wire = tag & 7;
    if (field === 1 && wire === 0) out.id = f.varint();
    else if (field === 2) readPacked(f, wire, out.tags);
    else if (field === 3 && wire === 0) { const t = f.varint(); out.type = (t >= 0 && t <= 3 ? t : 0) as GeomType; }
    else if (field === 4) readPacked(f, wire, out.geometry);
    else f.skip(wire);
  }
  return out;
}

/**
 * Geometry commands into parts. MoveTo starts a part (points: one per
 * point), LineTo extends it, ClosePath closes a ring by repeating its first
 * point. Coordinates are zigzag deltas from the previous point.
 */
export function decodeGeometry(type: GeomType, commands: readonly number[]): number[][] {
  const parts: number[][] = [];
  let x = 0, y = 0, i = 0;
  let part: number[] | null = null;
  while (i < commands.length) {
    const command = commands[i++]!;
    const id = command & 7, count = Math.floor(command / 8);
    if (id === 1 || id === 2) {
      if (i + count * 2 > commands.length) throw new Malformed("geometry command runs past the end");
      for (let k = 0; k < count; k++) {
        const a = commands[i++]!, b = commands[i++]!;
        x += a % 2 === 1 ? -(a + 1) / 2 : a / 2;
        y += b % 2 === 1 ? -(b + 1) / 2 : b / 2;
        if (id === 1) {
          part = [x, y];
          parts.push(part);
        } else {
          if (!part) throw new Malformed("LineTo before MoveTo");
          part.push(x, y);
        }
      }
    } else if (id === 7) {
      if (part && part.length >= 2) part.push(part[0]!, part[1]!);
    } else {
      throw new Malformed(`unknown geometry command ${id}`);
    }
  }
  // A point feature's parts are single points; a line or ring needs two points at least.
  return type === 1 ? parts : parts.filter((p) => p.length >= 4);
}

function readLayer(r: Reader): VectorLayer {
  const { start, end } = r.bytes();
  const l = new Reader(r.buf, start, end);
  let name = "", extent = 4096;
  const keys: string[] = [];
  const values: Array<PropValue | undefined> = [];
  const raw: RawFeature[] = [];
  while (l.more) {
    const tag = l.varint(), field = Math.floor(tag / 8), wire = tag & 7;
    if (field === 1 && wire === 2) name = l.string();
    else if (field === 2 && wire === 2) raw.push(readFeature(l));
    else if (field === 3 && wire === 2) keys.push(l.string());
    else if (field === 4 && wire === 2) values.push(readValue(l));
    else if (field === 5 && wire === 0) extent = l.varint() || 4096;
    else l.skip(wire);
  }
  const features: VectorFeature[] = [];
  for (const f of raw) {
    const props: Record<string, PropValue> = Object.create(null) as Record<string, PropValue>;
    for (let i = 0; i + 1 < f.tags.length; i += 2) {
      const key = keys[f.tags[i]!], value = values[f.tags[i + 1]!];
      if (key !== undefined && value !== undefined) props[key] = value;
    }
    features.push({ ...(f.id !== undefined ? { id: f.id } : {}), type: f.type, props, parts: decodeGeometry(f.type, f.geometry) });
  }
  return { name, extent, features };
}

/** Decode a tile's bytes (already decompressed). Never throws. */
export function decodeTile(bytes: Uint8Array | ArrayBuffer): VectorTile {
  const buf = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const layers: Record<string, VectorLayer> = Object.create(null) as Record<string, VectorLayer>;
  const r = new Reader(buf);
  try {
    while (r.more) {
      const tag = r.varint(), field = Math.floor(tag / 8), wire = tag & 7;
      if (field === 3 && wire === 2) {
        const layer = readLayer(r);
        // Two layers with one name (allowed by nothing, seen in the wild): keep both's features.
        const had = layers[layer.name];
        // A loop, not push(...spread): a huge layer would overflow the call's arguments.
        if (had) for (const f of layer.features) had.features.push(f);
        else layers[layer.name] = layer;
      } else {
        r.skip(wire);
      }
    }
    return { layers };
  } catch (e) {
    return { layers, error: e instanceof Error ? e.message : String(e) };
  }
}
