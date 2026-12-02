/**
 * sayshape/map-tiles: a street basemap for the map, from vector tiles (MVT)
 * the host app chooses. Opt-in and separate, so the core and the map's own
 * entry point don't carry it:
 *
 *   import { tileBasemap } from "sayshape/map-tiles";
 *   new SayShape(canvas, {
 *     components: [...coreComponents, ...mapComponents],
 *     basemap: tileBasemap({
 *       url: "https://tiles.example.com/{z}/{x}/{y}.mvt?key=…",
 *       maxzoom: 15,
 *       attribution: "© OpenStreetMap contributors",
 *     }),
 *   });
 *
 * The library ships no address and no key: the host passes both. A spec can
 * only turn the basemap off (`map basemap=none`), never say where tiles come
 * from, and only whole-number z, x and y ever go into the address.
 */
import type { Basemap } from "../../../basemap";
import { TileStore, type TileLoader } from "./manager";

export { decodeTile, decodeGeometry, type VectorTile, type VectorLayer, type VectorFeature, type PropValue, type GeomType } from "./decode";
export { styleTile, classify, roadClass, type StyledTile } from "./style";
export { visibleTiles, viewZoom, tileKey, MAX_VIEW_TILES, MAX_TILE_BYTES, type TileLoader } from "./manager";

export interface TileBasemapOptions {
  /**
   * The tiles' address, with {z}, {x} and {y} where the numbers go: absolute
   * (https://…) or on the page's own site (/tiles/{z}/{x}/{y}.mvt, e.g. a proxy
   * that holds the key). Tiles are Mapbox Vector Tiles in the Protomaps
   * Basemap layers (earth, water, landuse, roads, buildings, boundaries, places).
   */
  url: string;
  /** The credit the data needs, drawn in the map's corner whenever tiles show, e.g. "© OpenStreetMap contributors". */
  attribution: string;
  /** The source's deepest zoom (Protomaps' API: 15). Closer views draw these tiles scaled up. Default 15. */
  maxzoom?: number;
  /** Tiles are drawn from this zoom in; nearer the whole world the map keeps its bundled outlines, with no requests. Default 4. */
  minzoom?: number;
  /** The deepest the map may zoom with this basemap, as a slippy-map zoom. Default 18 (street level). */
  maxViewZoom?: number;
  /**
   * Fetches a tile: resolve to its bytes, or null for a tile with nothing in
   * it; reject when it failed. Default: fetch() without credentials, with 204
   * and 404 read as empty tiles. Pass your own for tests, signing or a cache.
   */
  load?: TileLoader;
  /** Decoded tiles kept in memory. Default 256; tiles the maps on screen are drawing are kept even past it. */
  cacheSize?: number;
  /** Estimated memory for decoded tiles, in bytes. Default 64 MB; tiles on screen are kept even past it. */
  cacheBytes?: number;
  /** How long one tile may take, in ms, before it counts as failed (the map's outlines show there). Default 15000. */
  timeoutMs?: number;
  /** Tile requests at once. Default 8. */
  maxRequests?: number;
}

/** fetch() for tiles: no cookies; an empty answer (204) or a tile that isn't there (404) is an empty tile. */
export const fetchTile: TileLoader = async (url, signal) => {
  if (typeof fetch === "undefined") throw new Error("no fetch in this environment");
  const res = await fetch(url, { signal, credentials: "omit" });
  if (res.status === 204 || res.status === 404) return null;
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.arrayBuffer();
};

const intIn = (v: unknown, lo: number, hi: number, fallback: number) =>
  typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi ? v : fallback;

/** The page's own address, to resolve an address on the page's own site against. */
function pageBase(): string {
  return typeof location !== "undefined" && /^https?:$/.test(location.protocol) ? location.href : "http://localhost/";
}

/**
 * Check a tile address and return a function that fills it in. Throws for an
 * address that can't be one: it must be absolute http(s) (`https://…`), or a
 * path on the page's own site (`/tiles/{z}/{x}/{y}.mvt`). Addresses with
 * spaces or control characters, and protocol-relative ones (`//host/…`), are
 * refused: write the scheme.
 */
export function tileUrl(template: string): (z: number, x: number, y: number) => string {
  if (typeof template !== "string" || !["{z}", "{x}", "{y}"].every((p) => template.includes(p))) {
    throw new TypeError("tileBasemap: url needs {z}, {x} and {y}, e.g. https://tiles.example.com/{z}/{x}/{y}.mvt");
  }
  // URL parsing quietly drops leading spaces and tabs inside a scheme ("java\tscript:"): refuse them outright.
  if (/[\u0000-\u0020\u007f]/.test(template)) throw new TypeError("tileBasemap: url can't contain spaces or control characters");
  if (/^[\\/]{2}/.test(template) || template.startsWith("\\")) throw new TypeError("tileBasemap: write the scheme (https://…), not a protocol-relative url");
  const sample = template.split("{z}").join("0").split("{x}").join("0").split("{y}").join("0");
  let parsed: URL;
  try {
    parsed = new URL(sample, pageBase());
  } catch {
    throw new TypeError("tileBasemap: url isn't a valid address");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new TypeError(`tileBasemap: url must be http(s) or on the page's own site, not ${parsed.protocol}`);
  const absolute = /^[a-z][a-z0-9+.-]*:/i.test(template);
  if (!absolute && parsed.origin !== new URL(pageBase()).origin) throw new TypeError("tileBasemap: a relative url must stay on the page's own site");
  return (z, x, y) => {
    const n = 2 ** z;
    if (![z, x, y].every(Number.isInteger) || z < 0 || z > 30 || x < 0 || y < 0 || x >= n || y >= n) throw new RangeError(`no tile ${z}/${x}/${y}`);
    return template.split("{z}").join(String(z)).split("{x}").join(String(x)).split("{y}").join(String(y));
  };
}

/** The host an address points at, for messages: never its path or query, where a key can be. */
function hostOf(template: string): string {
  try {
    return new URL(template.replace(/[{}]/g, ""), pageBase()).host || "this site";
  } catch {
    return "the tile source";
  }
}

/** A street basemap from vector tiles, for the engine's `basemap` option. */
export function tileBasemap(options: TileBasemapOptions): Basemap {
  const urlFor = tileUrl(options.url);
  const attribution = typeof options.attribution === "string" ? options.attribution.trim() : "";
  if (!attribution) throw new TypeError("tileBasemap: attribution is required (the tile data's licence asks for it on screen), e.g. \"© OpenStreetMap contributors\"");
  const sourceMaxZoom = intIn(options.maxzoom, 0, 22, 15);
  const minZoom = Math.min(sourceMaxZoom, intIn(options.minzoom, 0, 22, 4));
  const maxViewZoom = typeof options.maxViewZoom === "number" && options.maxViewZoom >= 1 && options.maxViewZoom <= 22 ? options.maxViewZoom : 18;
  const store = new TileStore({
    urlFor,
    host: hostOf(options.url),
    minZoom,
    sourceMaxZoom,
    load: options.load ?? fetchTile,
    cacheSize: intIn(options.cacheSize, 1, 4096, 256),
    cacheBytes: intIn(options.cacheBytes, 1024 * 1024, 2 ** 31, 64 * 1024 * 1024),
    timeoutMs: intIn(options.timeoutMs, 100, 600_000, 15_000),
    maxRequests: intIn(options.maxRequests, 1, 64, 8),
    retryMs: 30_000,
    now: () => Date.now(),
  });
  return {
    maxZoom: maxViewZoom,
    minZoom,
    attribution,
    connect: (host) => store.connect(host, attribution),
  };
}
