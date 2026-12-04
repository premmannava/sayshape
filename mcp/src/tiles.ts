/**
 * Street tiles for maps, fetched by the server so the Protomaps key stays here
 * (SAYSHAPE_PROTOMAPS_KEY, like a model key) and never reaches the view: the
 * view asks for a tile with the fetch_tile tool, which only it may call, and
 * draws the bytes with sayshape/map-tiles. Only whole numbers in range ever go
 * into the address, which always points at TILE_ORIGIN.
 */

export const TILE_ORIGIN = "https://api.protomaps.com/tiles/v4";
/** The Protomaps API's deepest zoom: closer views draw these tiles scaled up. */
export const TILE_MAX_ZOOM = 15;
/** Protomaps tiles are well under this; anything bigger is refused rather than sent through the chat app. */
export const MAX_TILE_BYTES = 2_000_000;
export const TILE_TIMEOUT_MS = 10_000;
export const TILE_ATTRIBUTION = "© OpenStreetMap contributors · Protomaps";

export interface StreetTiles {
  key: string;
  /** For tests: never the network. */
  fetch?: typeof fetch;
}

export class TileError extends Error {}

/** z from 0 to TILE_MAX_ZOOM, x and y inside that zoom's 2^z × 2^z grid. */
export function tileInRange(z: number, x: number, y: number): boolean {
  const n = 2 ** z;
  return [z, x, y].every(Number.isInteger) && z >= 0 && z <= TILE_MAX_ZOOM && x >= 0 && y >= 0 && x < n && y < n;
}

/** A tile's bytes, or null for an empty one (204, 404). Errors never carry the address, which holds the key. */
export async function fetchStreetTile(src: StreetTiles, z: number, x: number, y: number): Promise<Uint8Array | null> {
  if (!tileInRange(z, x, y)) throw new TileError(`No tile ${z}/${x}/${y}: z is 0 to ${TILE_MAX_ZOOM}, and x and y are below 2^z.`);
  const url = `${TILE_ORIGIN}/${z}/${x}/${y}.mvt?key=${encodeURIComponent(src.key)}`;
  let res: Response;
  try {
    res = await (src.fetch ?? fetch)(url, { signal: AbortSignal.timeout(TILE_TIMEOUT_MS), redirect: "error" });
  } catch (e) {
    throw new TileError(e instanceof Error && e.name === "TimeoutError" ? "The tile server took too long." : "Couldn't reach the tile server.");
  }
  if (res.status === 204 || res.status === 404) return null;
  if (!res.ok) throw new TileError(`The tile server answered ${res.status}.`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.byteLength > MAX_TILE_BYTES) throw new TileError(`The tile is over ${MAX_TILE_BYTES} bytes.`);
  return bytes;
}
