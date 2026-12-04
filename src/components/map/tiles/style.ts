/**
 * Turns a decoded tile into what the painter draws: geometry sorted into a
 * few classes (land, parks, water, buildings, roads by size, boundaries) and
 * the place names. Done once per tile when it arrives, so painting a frame
 * never looks at feature properties.
 *
 * Reads the Protomaps Basemap schema (https://docs.protomaps.com/basemaps/layers)
 * defensively: unknown layers are skipped, unknown road kinds draw as minor
 * roads, and missing properties fall back to plain defaults.
 */
import type { PropValue, VectorFeature, VectorTile } from "./decode";

export const FILL_CLASSES = ["earth", "park", "water", "building"] as const;
export const LINE_CLASSES = ["waterway", "path", "rail", "minor", "medium", "major", "highway", "region", "country"] as const;
export type FillClass = (typeof FILL_CLASSES)[number];
export type LineClass = (typeof LINE_CLASSES)[number];

/** One class's geometry in one tile: coordinates of every part, end to end, and where each part starts. */
export interface Bucket {
  coords: Int16Array | Float32Array;
  /** Start of each part in coords, plus the end as the last entry. */
  starts: Uint32Array;
  /** Built on first draw where Path2D exists, in tile coordinates. */
  path?: Path2D;
}

export interface TilePlace {
  name: string;
  /** Tile coordinates. */
  x: number;
  y: number;
  /** The zoom from which it's named. */
  minZoom: number;
  /** Lower is more important. */
  rank: number;
}

export interface StyledTile {
  extent: number;
  fills: Partial<Record<FillClass, Bucket>>;
  lines: Partial<Record<LineClass, Bucket>>;
  places: TilePlace[];
  /** Rough memory size, for the cache. */
  bytes: number;
}

const PARK_KINDS = new Set([
  "park", "forest", "wood", "nature_reserve", "national_park", "protected_area", "garden", "grass", "grassland",
  "golf_course", "cemetery", "playground", "pitch", "recreation_ground", "meadow", "village_green", "dog_park",
  "allotments", "scrub", "zoo", "farmland", "orchard", "vineyard", "heath",
]);
/** Landcover is broad (forest, farmland, urban area): only the green kinds draw, as parks. */
const GREEN_COVER = new Set(["forest", "wood", "grassland", "scrub"]);

const str = (v: PropValue | undefined): string => (typeof v === "string" ? v : "");
const num = (v: PropValue | undefined, fallback: number): number => (typeof v === "number" && Number.isFinite(v) ? v : fallback);

/** Which road class a Protomaps road kind draws as; anything unknown is a minor road. */
export function roadClass(kind: string, detail = ""): LineClass | null {
  switch (kind) {
    case "highway": return "highway";
    case "major_road": return "major";
    case "medium_road": return "medium";
    case "path": return "path";
    case "rail": return "rail";
    case "ferry": case "aerialway": return null;
    default: return detail === "rail" ? "rail" : "minor";
  }
}

/** Which class a feature of a layer draws as, or null for nothing. */
export function classify(layer: string, f: VectorFeature): FillClass | LineClass | null {
  const kind = str(f.props.kind);
  const polygon = f.type === 3, line = f.type === 2;
  switch (layer) {
    case "earth": return polygon ? "earth" : null;
    case "landuse": return polygon && PARK_KINDS.has(kind) ? "park" : null;
    case "landcover": return polygon && GREEN_COVER.has(kind) ? "park" : null;
    case "water": return polygon ? "water" : line ? "waterway" : null;
    case "buildings": case "building": return polygon ? "building" : null;
    case "roads": return line ? roadClass(kind, str(f.props.kind_detail)) : null;
    case "boundaries": {
      if (!line) return null;
      const level = num(f.props.admin_level, kind === "country" ? 2 : 4);
      return kind === "country" || level <= 2 ? "country" : "region";
    }
    default: return null;
  }
}

function bucketOf(parts: number[][]): Bucket {
  let total = 0, wide = false;
  for (const p of parts) {
    total += p.length;
    for (const v of p) if (v < -32768 || v > 32767) wide = true;
  }
  const coords = wide ? new Float32Array(total) : new Int16Array(total);
  const starts = new Uint32Array(parts.length + 1);
  let at = 0;
  parts.forEach((p, i) => {
    starts[i] = at;
    coords.set(p, at);
    at += p.length;
  });
  starts[parts.length] = at;
  return { coords, starts };
}

/** Sort a decoded tile's features into draw classes. */
export function styleTile(tile: VectorTile): StyledTile {
  const groups = new Map<FillClass | LineClass, number[][]>();
  const places: TilePlace[] = [];
  const extent = 4096;
  for (const [name, layer] of Object.entries(tile.layers)) {
    if (name === "places" || name === "place") {
      for (const f of layer.features) {
        const label = str(f.props.name);
        const at = f.parts[0];
        if (f.type !== 1 || !label || !at) continue;
        const minZoom = num(f.props.min_zoom, 12);
        places.push({ name: label, x: at[0]! * (4096 / layer.extent), y: at[1]! * (4096 / layer.extent), minZoom, rank: minZoom * 100 - num(f.props.population_rank, 0) });
      }
      continue;
    }
    // Every class is kept in one coordinate space, 4096 wide, whatever a layer's own extent.
    const k = 4096 / layer.extent;
    for (const f of layer.features) {
      const cls = classify(name, f);
      if (!cls) continue;
      let list = groups.get(cls);
      if (!list) groups.set(cls, (list = []));
      for (const part of f.parts) list.push(k === 1 ? part : part.map((v) => v * k));
    }
  }
  const fills: StyledTile["fills"] = {};
  const lines: StyledTile["lines"] = {};
  let bytes = 256;
  for (const [cls, parts] of groups) {
    const bucket = bucketOf(parts);
    // The typed arrays, plus about twice as much again for the Path2D built from them on first draw.
    bytes += bucket.coords.byteLength * 3 + bucket.starts.byteLength;
    if ((FILL_CLASSES as readonly string[]).includes(cls)) fills[cls as FillClass] = bucket;
    else lines[cls as LineClass] = bucket;
  }
  places.sort((a, b) => a.rank - b.rank);
  bytes += places.length * 64;
  return { extent, fills, lines, places, bytes };
}
