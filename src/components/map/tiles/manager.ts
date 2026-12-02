/**
 * Which tiles a map's view needs, and getting them: fetched through the
 * host's loader (one AbortController each, aborted when no map wants the
 * tile any more), decoded and styled once, kept in a least-recently-used
 * cache shared by every engine using the same basemap. While a tile loads, a
 * cached parent stands in for it, drawn larger; where nothing is cached, the
 * map's own outlines show underneath. A tile that fails stays failed for a
 * while, so a broken source isn't asked again every frame.
 */
import type { BasemapDrawn, BasemapFrame, BasemapHost, BasemapLabel, BasemapSession } from "../../../basemap";
import { decodeTile } from "./decode";
import { paintTile } from "./paint";
import { styleTile, type StyledTile } from "./style";

/** Fetches one tile's bytes. null (or empty) is a tile with nothing in it; a rejection is a failure. */
export type TileLoader = (url: string, signal?: AbortSignal) => Promise<ArrayBuffer | Uint8Array | null>;

export interface TileSourceOptions {
  /** Address for z/x/y: only whole numbers ever go into it. */
  urlFor(z: number, x: number, y: number): string;
  /** For warnings: where tiles come from, without the path or query (a key can be in the query). */
  host: string;
  /** Tiles are drawn from this tile zoom; nearer the world the map's own outlines show. */
  minZoom: number;
  /** The source's deepest zoom: deeper views draw these scaled up. */
  sourceMaxZoom: number;
  load: TileLoader;
  /** Decoded tiles kept. */
  cacheSize: number;
  /** Tiles fetched at once. */
  maxRequests: number;
  /** How long a failed tile waits before it's asked for again, in ms. */
  retryMs: number;
  now(): number;
}

/** The most tiles one view asks for: a 4K-wide map at 256 px per tile, plus room. */
export const MAX_VIEW_TILES = 96;
/** How many zoom levels up a cached parent may stand in for a tile still loading. */
export const FALLBACK_LEVELS = 6;
/** Bigger tile bodies than this are treated as failures (Protomaps tiles are well under 1 MB). */
export const MAX_TILE_BYTES = 8 * 1024 * 1024;

export interface TileId { z: number; x: number; y: number }
export const tileKey = (z: number, x: number, y: number) => `${z}/${x}/${y}`;

/** The slippy-map zoom of a view: log2 of the world's width in CSS px over 256. */
export const viewZoom = (worldPx: number) => Math.log2(worldPx / 256);

/** The tiles that cover the frame's box, at the tile zoom for this view, or null when tiles don't draw at it. */
export function visibleTiles(frame: Pick<BasemapFrame, "worldPx" | "originX" | "originY" | "clip">, minZoom: number, sourceMaxZoom: number):
  { z: number; zoom: number; size: number; tiles: TileId[] } | null {
  const zoom = viewZoom(frame.worldPx);
  if (!Number.isFinite(zoom) || Math.floor(zoom + 1e-9) < minZoom) return null;
  const z = Math.max(0, Math.min(sourceMaxZoom, Math.floor(zoom + 1e-9)));
  const n = 2 ** z, size = frame.worldPx / n;
  const { clip } = frame;
  const x0 = Math.max(0, Math.floor((clip.x - frame.originX) / size));
  const x1 = Math.min(n - 1, Math.floor((clip.x + clip.w - frame.originX - 1e-6) / size));
  const y0 = Math.max(0, Math.floor((clip.y - frame.originY) / size));
  const y1 = Math.min(n - 1, Math.floor((clip.y + clip.h - frame.originY - 1e-6) / size));
  const tiles: TileId[] = [];
  // Middle first: when the view asks for more than the cap, the edges go without.
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) tiles.push({ z, x, y });
  tiles.sort((a, b) => (a.x - cx) ** 2 + (a.y - cy) ** 2 - ((b.x - cx) ** 2 + (b.y - cy) ** 2));
  return { z, zoom, size, tiles: tiles.slice(0, MAX_VIEW_TILES) };
}

type Entry = { ready: StyledTile } | { failedAt: number };

interface Flight {
  id: TileId;
  controller: AbortController | null;
  sessions: Set<TileSession>;
  started: boolean;
}

/** Undo gzip where the source sends it as a plain body (a browser undoes Content-Encoding by itself). */
async function gunzip(bytes: Uint8Array): Promise<Uint8Array> {
  if (bytes.length < 2 || bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes;
  if (typeof DecompressionStream === "undefined") throw new Error("gzipped tile and no DecompressionStream");
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Tiles for one basemap: the cache and the requests, shared by every engine connected to it. */
export class TileStore {
  private cache = new Map<string, Entry>();
  private flights = new Map<string, Flight>();
  private running = 0;
  private waiters: Array<() => void> = [];
  private warned = false;

  constructor(readonly source: TileSourceOptions) {}

  connect(host: BasemapHost, attribution: string): BasemapSession {
    return new TileSession(this, host, attribution);
  }

  /** A cached tile, freshened in the cache; failed and missing tiles give undefined. */
  ready(key: string): StyledTile | undefined {
    const entry = this.cache.get(key);
    if (!entry || !("ready" in entry)) return undefined;
    this.cache.delete(key);
    this.cache.set(key, entry);
    return entry.ready;
  }

  /** Whether a tile has nothing to wait for (ready, or failed recently). */
  private settledFor(key: string): boolean {
    const entry = this.cache.get(key);
    if (!entry) return false;
    return "ready" in entry || this.source.now() - entry.failedAt < this.source.retryMs;
  }

  /** What a session wants this frame: start what's missing, drop what it no longer wants. */
  sync(session: TileSession, wanted: Map<string, TileId>): void {
    for (const [key, flight] of this.flights) {
      if (wanted.has(key) || !flight.sessions.has(session)) continue;
      flight.sessions.delete(session);
      if (!flight.sessions.size) this.cancel(key, flight);
    }
    for (const [key, id] of wanted) {
      if (this.settledFor(key)) continue;
      const flight = this.flights.get(key);
      if (flight) { flight.sessions.add(session); continue; }
      this.flights.set(key, { id, controller: null, sessions: new Set([session]), started: false });
    }
    this.pump();
    this.checkIdle();
  }

  forget(session: TileSession): void {
    for (const [key, flight] of this.flights) {
      flight.sessions.delete(session);
      if (!flight.sessions.size) this.cancel(key, flight);
    }
    this.checkIdle();
  }

  settled(): Promise<void> {
    if (!this.flights.size) return Promise.resolve();
    return new Promise((resolve) => this.waiters.push(resolve));
  }

  private cancel(key: string, flight: Flight): void {
    this.flights.delete(key);
    if (flight.started) {
      flight.controller?.abort();
      this.running--;
    }
    this.pump();
  }

  private checkIdle(): void {
    if (this.flights.size) return;
    const waiters = this.waiters;
    this.waiters = [];
    for (const w of waiters) w();
  }

  /** Start queued requests up to the limit, newest wants first (Map order is oldest first). */
  private pump(): void {
    if (this.running >= this.source.maxRequests) return;
    const queued = [...this.flights.entries()].filter(([, f]) => !f.started).reverse();
    for (const [key, flight] of queued) {
      if (this.running >= this.source.maxRequests) break;
      flight.started = true;
      this.running++;
      void this.fetch(key, flight);
    }
  }

  private async fetch(key: string, flight: Flight): Promise<void> {
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    flight.controller = controller;
    const { z, x, y } = flight.id;
    let entry: Entry;
    try {
      const body = await this.source.load(this.source.urlFor(z, x, y), controller?.signal);
      if (controller?.signal.aborted || this.flights.get(key) !== flight) return;
      const raw = body == null ? new Uint8Array(0) : body instanceof Uint8Array ? body : new Uint8Array(body);
      if (raw.byteLength > MAX_TILE_BYTES) throw new Error("tile too large");
      const bytes = await gunzip(raw);
      if (bytes.byteLength > MAX_TILE_BYTES) throw new Error("tile too large");
      const decoded = decodeTile(bytes);
      if (decoded.error) throw new Error(`not a vector tile (${decoded.error})`);
      entry = { ready: styleTile(decoded) };
    } catch (e) {
      if (controller?.signal.aborted || this.flights.get(key) !== flight) return;
      entry = { failedAt: this.source.now() };
      if (!this.warned) {
        this.warned = true;
        const why = e instanceof Error ? e.message : String(e);
        for (const s of flight.sessions) { s.host.warn(`map tiles from ${this.source.host} couldn't load (${why}); the map shows its built-in outlines there instead`); break; }
      }
    }
    this.flights.delete(key);
    this.running--;
    this.cache.set(key, entry);
    while (this.cache.size > this.source.cacheSize) {
      const oldest = this.cache.keys().next().value as string;
      this.cache.delete(oldest);
    }
    for (const s of flight.sessions) s.host.repaint();
    this.pump();
    this.checkIdle();
  }
}

export class TileSession implements BasemapSession {
  private destroyed = false;
  constructor(private store: TileStore, readonly host: BasemapHost, readonly attribution: string) {}

  draw(g: CanvasRenderingContext2D, frame: BasemapFrame): BasemapDrawn {
    const { minZoom, sourceMaxZoom } = this.store.source;
    const wanted = new Map<string, TileId>();
    const view = this.destroyed ? null : visibleTiles(frame, minZoom, sourceMaxZoom);
    if (!view) {
      this.store.sync(this, wanted);
      return { tiles: 0, labels: [] };
    }
    let drawn = 0;
    const labels: BasemapLabel[] = [];
    const seen = new Set<string>();
    const { clip } = frame;
    for (const id of view.tiles) {
      const key = tileKey(id.z, id.x, id.y);
      const own = { x: frame.originX + id.x * view.size, y: frame.originY + id.y * view.size, size: view.size };
      // Only the part of this tile's square that's inside the map.
      const left = Math.max(own.x, clip.x), top = Math.max(own.y, clip.y);
      const square = { x: left, y: top, w: Math.min(own.x + own.size, clip.x + clip.w) - left, h: Math.min(own.y + own.size, clip.y + clip.h) - top };
      if (square.w <= 0 || square.h <= 0) continue;
      let tile = this.store.ready(key);
      let at = own;
      if (!tile) {
        wanted.set(key, id);
        // A parent already here stands in, drawn larger and cut to this tile's square.
        for (let up = 1; up <= FALLBACK_LEVELS && id.z - up >= 0; up++) {
          const pz = id.z - up, px = Math.floor(id.x / 2 ** up), py = Math.floor(id.y / 2 ** up);
          const parent = this.store.ready(tileKey(pz, px, py));
          if (!parent) continue;
          const size = view.size * 2 ** up;
          tile = parent;
          at = { x: frame.originX + px * size, y: frame.originY + py * size, size };
          break;
        }
      }
      if (!tile) continue;
      paintTile(g, tile, at, square, view.zoom, frame.palette);
      drawn++;
      const k = at.size / tile.extent;
      for (const place of tile.places) {
        if (place.minZoom > view.zoom) continue;
        const x = at.x + place.x * k, y = at.y + place.y * k;
        if (x < square.x || x >= square.x + square.w || y < square.y || y >= square.y + square.h) continue;
        // Tiles overlap a little at their edges: one name per place.
        const id2 = `${place.name}@${Math.round(x / 8)},${Math.round(y / 8)}`;
        if (seen.has(id2)) continue;
        seen.add(id2);
        labels.push({ name: place.name, x, y, rank: place.rank });
      }
    }
    this.store.sync(this, wanted);
    labels.sort((a, b) => a.rank - b.rank);
    return { tiles: drawn, labels };
  }

  settled(): Promise<void> {
    return this.store.settled();
  }

  destroy(): void {
    this.destroyed = true;
    this.store.forget(this);
  }
}
