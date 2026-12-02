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
  /** Decoded tiles kept (more while the maps on screen need them). */
  cacheSize: number;
  /** Estimated bytes of decoded tiles kept (the same exception). */
  cacheBytes: number;
  /** How long one tile may take before it counts as failed, in ms. */
  timeoutMs: number;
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
  { z: number; zoom: number; size: number; tiles: TileId[]; capped: boolean } | null {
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
  return { z, zoom, size, tiles: tiles.slice(0, MAX_VIEW_TILES), capped: tiles.length > MAX_VIEW_TILES };
}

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

/** Failed tiles remembered at most (they wait retryMs before being asked for again); older ones are forgotten first. */
const MAX_FAILED = 4096;

/**
 * Tiles for one basemap: the cache and the requests, shared by every engine
 * connected to it. Ready tiles are kept least recently used first, capped by
 * count and estimated bytes, except that a tile any map drew or asked for in
 * its last frame is never evicted (so a view bigger than the cache doesn't
 * fetch the same tiles again and again). Failed tiles are kept apart and
 * don't take cache room.
 */
export class TileStore {
  private cache = new Map<string, StyledTile>();
  private bytes = 0;
  private failed = new Map<string, number>();
  private flights = new Map<string, Flight>();
  private sessions = new Set<TileSession>();
  private running = 0;
  private waiters: Array<{ session: TileSession; resolve: () => void }> = [];
  private warned = false;

  constructor(readonly source: TileSourceOptions) {}

  connect(host: BasemapHost, attribution: string): BasemapSession {
    const session = new TileSession(this, host, attribution);
    this.sessions.add(session);
    return session;
  }

  /** A cached tile, freshened in the cache; failed and missing tiles give undefined. */
  ready(key: string): StyledTile | undefined {
    const tile = this.cache.get(key);
    if (!tile) return undefined;
    this.cache.delete(key);
    this.cache.set(key, tile);
    return tile;
  }

  /** Whether the cache holds a tile, without freshening it. */
  has(key: string): boolean { return this.cache.has(key); }

  /** Requests in flight (started or queued), and those running now: for tests. */
  get pending(): { flights: number; running: number; cached: number; bytes: number } {
    return { flights: this.flights.size, running: this.running, cached: this.cache.size, bytes: this.bytes };
  }

  private failedRecently(key: string): boolean {
    const at = this.failed.get(key);
    if (at === undefined) return false;
    if (this.source.now() - at < this.source.retryMs) return true;
    this.failed.delete(key);
    return false;
  }

  /** A session wants a tile this frame: start it if it's neither here, failed lately, nor already coming. */
  want(session: TileSession, key: string, id: TileId): void {
    if (this.cache.has(key) || this.failedRecently(key)) return;
    const flight = this.flights.get(key);
    if (flight) { flight.sessions.add(session); return; }
    this.flights.set(key, { id, controller: null, sessions: new Set([session]), started: false });
    this.pump();
  }

  /** After a session's frame: let go of the requests it didn't want in it. */
  release(session: TileSession, keep: ReadonlyMap<string, TileId>): void {
    for (const [key, flight] of [...this.flights]) {
      if (keep.has(key) || !flight.sessions.has(session)) continue;
      flight.sessions.delete(session);
      if (!flight.sessions.size) this.cancel(key, flight);
    }
    this.evict();
    this.checkWaiters();
  }

  forget(session: TileSession): void {
    this.sessions.delete(session);
    for (const [key, flight] of [...this.flights]) {
      flight.sessions.delete(session);
      if (!flight.sessions.size) this.cancel(key, flight);
    }
    this.checkWaiters();
    for (const w of this.waiters.filter((w) => w.session === session)) w.resolve();
    this.waiters = this.waiters.filter((w) => w.session !== session);
  }

  /** Resolves when none of this session's tiles are still coming. */
  settledFor(session: TileSession): Promise<void> {
    if (![...this.flights.values()].some((f) => f.sessions.has(session))) return Promise.resolve();
    return new Promise((resolve) => this.waiters.push({ session, resolve }));
  }

  private checkWaiters(): void {
    if (!this.waiters.length) return;
    const busy = new Set<TileSession>();
    for (const f of this.flights.values()) for (const s of f.sessions) busy.add(s);
    const still: typeof this.waiters = [];
    for (const w of this.waiters) {
      if (busy.has(w.session)) still.push(w);
      else w.resolve();
    }
    this.waiters = still;
  }

  private cancel(key: string, flight: Flight): void {
    // The one place besides a finished fetch that ends a flight: whichever comes first counts it.
    if (this.flights.get(key) !== flight) return;
    this.flights.delete(key);
    if (flight.started) {
      flight.controller?.abort();
      this.running--;
    }
    this.pump();
  }

  /** Drop least recently used tiles over the caps, never one a map drew or asked for in its last frame. */
  private evict(): void {
    const { cacheSize, cacheBytes } = this.source;
    if (this.cache.size <= cacheSize && this.bytes <= cacheBytes) return;
    const held = new Set<string>();
    for (const s of this.sessions) s.holdInto(held);
    for (const [key, tile] of [...this.cache]) {
      if (this.cache.size <= cacheSize && this.bytes <= cacheBytes) break;
      if (held.has(key)) continue;
      this.cache.delete(key);
      this.bytes -= tile.bytes;
    }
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
    // Still the request for this tile: not cancelled (cancel() has then counted it) and not replaced.
    const current = () => this.flights.get(key) === flight;
    const { z, x, y } = flight.id;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let result: { tile: StyledTile } | { error: unknown };
    try {
      // A loader that never answers (or ignores the signal) must not hold the tile, or a picture, forever.
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => { controller?.abort(); reject(new Error(`no answer in ${Math.round(this.source.timeoutMs / 1000)} s`)); }, this.source.timeoutMs);
      });
      const body = await Promise.race([this.source.load(this.source.urlFor(z, x, y), controller?.signal), timeout]);
      if (!current()) return;
      const raw = body == null ? new Uint8Array(0) : body instanceof Uint8Array ? body : new Uint8Array(body);
      if (raw.byteLength > MAX_TILE_BYTES) throw new Error("tile too large");
      const bytes = await Promise.race([gunzip(raw), timeout]);
      if (!current()) return;
      if (bytes.byteLength > MAX_TILE_BYTES) throw new Error("tile too large");
      const decoded = decodeTile(bytes);
      if (decoded.error) throw new Error(`not a vector tile (${decoded.error})`);
      result = { tile: styleTile(decoded) };
    } catch (error) {
      if (!current()) return;
      result = { error };
    } finally {
      clearTimeout(timer);
    }
    this.flights.delete(key);
    this.running--;
    if ("tile" in result) {
      this.failed.delete(key);
      this.cache.set(key, result.tile);
      this.bytes += result.tile.bytes;
      this.evict();
    } else {
      this.failed.set(key, this.source.now());
      if (this.failed.size > MAX_FAILED) this.failed.delete(this.failed.keys().next().value as string);
      if (!this.warned) {
        this.warned = true;
        const e = result.error;
        const why = e instanceof Error ? e.message : String(e);
        for (const s of flight.sessions) { s.host.warn(`map tiles from ${this.source.host} couldn't load (${why}); the map shows its built-in outlines there instead`); break; }
      }
    }
    for (const s of flight.sessions) s.host.repaint();
    this.pump();
    this.checkWaiters();
  }
}

/** How long settled() waits at most, so a picture is never held up for good. */
export const SETTLE_MAX_MS = 20_000;

export class TileSession implements BasemapSession {
  private destroyed = false;
  /** This frame so far: tiles asked for, and tiles drawn (or drawn in their place). */
  private wanted = new Map<string, TileId>();
  private used = new Set<string>();
  /** The last finished frame's, kept from eviction until the next frame ends. */
  private lastHeld = new Set<string>();

  constructor(private store: TileStore, readonly host: BasemapHost, readonly attribution: string) {}

  /** Add the tiles this session needs kept to `into`. */
  holdInto(into: Set<string>): void {
    for (const k of this.lastHeld) into.add(k);
    for (const k of this.used) into.add(k);
    for (const k of this.wanted.keys()) into.add(k);
  }

  /** The tile to draw for `id`: its own, or the nearest cached ancestor, with where to draw it. */
  private source(id: TileId, size: number, frame: Pick<BasemapFrame, "originX" | "originY">): { key: string; tile: StyledTile; at: { x: number; y: number; size: number } } | null {
    const key = tileKey(id.z, id.x, id.y);
    const own = this.store.ready(key);
    if (own) return { key, tile: own, at: { x: frame.originX + id.x * size, y: frame.originY + id.y * size, size } };
    for (let up = 1; up <= FALLBACK_LEVELS && id.z - up >= 0; up++) {
      const pz = id.z - up, px = Math.floor(id.x / 2 ** up), py = Math.floor(id.y / 2 ** up);
      const pkey = tileKey(pz, px, py);
      const parent = this.store.ready(pkey);
      if (!parent) continue;
      const big = size * 2 ** up;
      return { key: pkey, tile: parent, at: { x: frame.originX + px * big, y: frame.originY + py * big, size: big } };
    }
    return null;
  }

  covers(frame: Omit<BasemapFrame, "palette">): boolean {
    const { minZoom, sourceMaxZoom } = this.store.source;
    const view = this.destroyed ? null : visibleTiles(frame, minZoom, sourceMaxZoom);
    if (!view || !view.tiles.length || view.capped) return false;
    return view.tiles.every((id) => this.source(id, view.size, frame) !== null);
  }

  draw(g: CanvasRenderingContext2D, frame: BasemapFrame): BasemapDrawn {
    const { minZoom, sourceMaxZoom } = this.store.source;
    const view = this.destroyed ? null : visibleTiles(frame, minZoom, sourceMaxZoom);
    if (!view) return { tiles: 0, labels: [] };
    let drawn = 0;
    const labels: BasemapLabel[] = [];
    const seen = new Set<string>();
    const { clip } = frame;
    for (const id of view.tiles) {
      const key = tileKey(id.z, id.x, id.y);
      const left = Math.max(frame.originX + id.x * view.size, clip.x), top = Math.max(frame.originY + id.y * view.size, clip.y);
      // Only the part of this tile's square that's inside the map.
      const square = {
        x: left, y: top,
        w: Math.min(frame.originX + (id.x + 1) * view.size, clip.x + clip.w) - left,
        h: Math.min(frame.originY + (id.y + 1) * view.size, clip.y + clip.h) - top,
      };
      if (square.w <= 0 || square.h <= 0) continue;
      const found = this.source(id, view.size, frame);
      if (!found || found.key !== key) {
        this.wanted.set(key, id);
        this.store.want(this, key, id);
      }
      if (!found) continue;
      this.used.add(found.key);
      const { tile, at } = found;
      paintTile(g, tile, at, square, view.zoom, frame.palette);
      drawn++;
      const k = at.size / tile.extent;
      for (const place of tile.places) {
        if (place.minZoom > view.zoom) continue;
        const x = at.x + place.x * k, y = at.y + place.y * k;
        if (x < square.x || x >= square.x + square.w || y < square.y || y >= square.y + square.h) continue;
        // Tiles overlap a little at their edges: one name per place.
        const near = `${place.name}@${Math.round(x / 8)},${Math.round(y / 8)}`;
        if (seen.has(near)) continue;
        seen.add(near);
        labels.push({ name: place.name, x, y, rank: place.rank });
      }
    }
    labels.sort((a, b) => a.rank - b.rank);
    return { tiles: drawn, labels };
  }

  endFrame(): void {
    if (this.destroyed) return;
    const wanted = this.wanted;
    const held = new Set<string>(this.used);
    for (const k of wanted.keys()) held.add(k);
    this.wanted = new Map();
    this.used = new Set();
    this.lastHeld = held;
    this.store.release(this, wanted);
  }

  settled(maxMs = SETTLE_MAX_MS): Promise<void> {
    const done = this.store.settledFor(this);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const cap = new Promise<void>((resolve) => { timer = setTimeout(resolve, maxMs); });
    return Promise.race([done, cap]).finally(() => clearTimeout(timer));
  }

  destroy(): void {
    this.destroyed = true;
    this.wanted = new Map();
    this.used = new Set();
    this.lastHeld = new Set();
    this.store.forget(this);
  }
}
