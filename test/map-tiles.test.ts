import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { coreComponents } from "../src/components";
import { mapComponents, project, worldFrame } from "../src/components/map";
import { tileBasemap, tileUrl, visibleTiles, type TileLoader } from "../src/components/map/tiles";
import { TileStore } from "../src/components/map/tiles/manager";
import { basemapPalette } from "../src/components/map/visual";
import { MAX_ZOOM, viewZoomFor, type Viewport } from "../src/components/map/viewport";
import { scaleBar } from "../src/components/map/layers";
import { createRecordingContext } from "../src/testing";
import { render } from "./teal";
import { darkTheme, extendTheme, forcedColorsTheme, lightTheme } from "../src/theme";
import type { BasemapFrame, BasemapHost, BasemapSession } from "../src/basemap";
import { decodeTile } from "../src/components/map/tiles/decode";
import { styleTile } from "../src/components/map/tiles/style";
import type { Box } from "../src/types";
import { encodeTile, sampleTile } from "./mvt-encode";
import { streetMapSpec } from "../playground/street-map/spec";
import { mapFingerprints } from "./map-baseline";
import baseline from "./fixtures/map-no-basemap.json";

const components = [...coreComponents, ...mapComponents];
const ATTRIBUTION = "© OpenStreetMap contributors";
const URL_TEMPLATE = "https://tiles.test/{z}/{x}/{y}.mvt?key=SECRET";

/** Restaurants near Mill Avenue in Tempe, Arizona: a few hundred meters apart. */
const TEMPE = `map fit=pins controls=true
  pin "Café A" lat=33.4255 lon=-111.9400
  pin "Café B" lat=33.4262 lon=-111.9372
  pin "Café C" lat=33.4231 lon=-111.9391
  pin "Café D" lat=33.4290 lon=-111.9350
`;

function recordingLoader(body: () => Uint8Array | null | Promise<Uint8Array | null> = () => sampleTile()) {
  const urls: string[] = [];
  const signals: AbortSignal[] = [];
  const load: TileLoader = async (url, signal) => {
    urls.push(url);
    if (signal) signals.push(signal);
    return body();
  };
  return { urls, signals, load };
}

const basemapWith = (load: TileLoader, extra: Partial<Parameters<typeof tileBasemap>[0]> = {}) =>
  tileBasemap({ url: URL_TEMPLATE, attribution: ATTRIBUTION, maxzoom: 15, load, ...extra });

interface MapDataView { view: Viewport; maxZoom: number; basemap: boolean; drawn: { tiles: number; labels: unknown[] } }
const mapData = (ui: ReturnType<typeof render>) => ui.find({ type: "map" }).box!.data as unknown as MapDataView;

/** The smallest distance between two pins on screen, in CSS px. */
function closestPins(ui: ReturnType<typeof render>): number {
  return closestPinsIn(ui, TEMPE);
}

function closestPinsIn(ui: ReturnType<typeof render>, spec: string): number {
  const box = ui.find({ type: "map" }).box!;
  const { view } = mapData(ui);
  const unit = (box.w / 1000) * view.zoom;
  const at = [...spec.matchAll(/lat=([\d.-]+) lon=([\d.-]+)/g)].map(([, lat, lon]) => {
    const [x, y] = project(Number(lon), Number(lat));
    return [x * unit + view.dx, y * unit + view.dy] as const;
  });
  let best = Infinity;
  for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) best = Math.min(best, Math.hypot(at[i]![0] - at[j]![0], at[i]![1] - at[j]![1]));
  return best;
}

/** Slippy-map pixel of a lat/lon at zoom z (the standard Web Mercator tile formula). */
function slippyPixel(lat: number, lon: number, z: number): [number, number] {
  const n = 256 * 2 ** z;
  const r = (lat * Math.PI) / 180;
  return [((lon + 180) / 360) * n, ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n];
}

describe("tile addresses", () => {
  it("fills in whole-number z/x/y only", () => {
    const url = tileUrl(URL_TEMPLATE);
    expect(url(14, 3000, 6500)).toBe("https://tiles.test/14/3000/6500.mvt?key=SECRET");
    expect(() => url(14, 1.5, 2)).toThrow(RangeError);
    expect(() => url(2, 4, 0)).toThrow(RangeError);
    expect(() => url(-1, 0, 0)).toThrow(RangeError);
    expect(tileUrl("/tiles/{z}/{x}/{y}.mvt")(0, 0, 0)).toBe("/tiles/0/0/0.mvt");
  });

  it("refuses addresses that can't be tile sources", () => {
    expect(() => tileUrl("https://tiles.test/{z}/{x}.mvt")).toThrow(/\{y\}/);
    expect(() => tileUrl("javascript:alert(1)//{z}/{x}/{y}")).toThrow(/http/);
    expect(() => tileUrl("data:text/plain,{z}{x}{y}")).toThrow(/http/);
    // Forms a URL parser would quietly turn into another scheme or another site.
    expect(() => tileUrl("//evil.example/{z}/{x}/{y}")).toThrow(/scheme/);
    expect(() => tileUrl("\\\\evil.example/{z}/{x}/{y}")).toThrow();
    expect(() => tileUrl(" javascript:alert(1)//{z}{x}{y}")).toThrow(/spaces/);
    expect(() => tileUrl("java\tscript:x/{z}/{x}/{y}")).toThrow(/control/);
    expect(() => tileUrl("javascript:x/{z}/{x}/{y}")).toThrow(/http/);
    expect(() => tileUrl("https://{z}.tiles.test/{x}/{y}.mvt")(1, 0, 1)).not.toThrow();
  });

  it("needs an attribution, and ships no default address or key", () => {
    expect(() => tileBasemap({ url: URL_TEMPLATE, attribution: "  " })).toThrow(/attribution/);
    expect(() => tileBasemap({ attribution: ATTRIBUTION } as never)).toThrow(/\{z\}/);
    const b = tileBasemap({ url: URL_TEMPLATE, attribution: ATTRIBUTION });
    expect(b).toMatchObject({ maxZoom: 18, minZoom: 4, attribution: ATTRIBUTION });
  });
});

describe("tiles line up with the map's projection", () => {
  it("puts a known place in the right tile pixel", () => {
    const box = { x: 30, y: 40, w: 600, h: 307 } as Box;
    const lat = 33.4255, lon = -111.94;
    for (const z of [4, 10, 14, 17]) {
      const zoom = viewZoomFor(z, box.w);
      // A view with the place near the middle.
      const [px, py] = project(lon, lat);
      const unit = (box.w / 1000) * zoom;
      const view = { zoom, dx: box.w / 2 - px * unit, dy: box.h / 2 - py * unit };
      const frame = worldFrame(box, view);
      expect(Math.log2(frame.worldPx / 256)).toBeCloseTo(z, 9);
      // Where the map draws the pin, measured from the world's corner, is the slippy pixel.
      const [sx, sy] = slippyPixel(lat, lon, z);
      const pinX = box.x + view.dx + px * unit, pinY = box.y + view.dy + py * unit;
      expect(pinX - frame.originX).toBeCloseTo(sx, 4);
      expect(pinY - frame.originY).toBeCloseTo(sy, 4);
      // And the tile asked for at that pixel is the standard one.
      const tiles = visibleTiles({ ...frame, clip: { x: pinX, y: pinY, w: 1, h: 1 } }, 0, 22)!;
      expect(tiles.tiles).toEqual([{ z, x: Math.floor(sx / 256), y: Math.floor(sy / 256) }]);
    }
  });

  it("asks for the source's deepest tiles past it (overzoom), and none below the minimum", () => {
    const clip = { x: 0, y: 0, w: 600, h: 300 };
    const deep = visibleTiles({ worldPx: 256 * 2 ** 17.5, originX: -1e7, originY: -1e7, clip }, 4, 15)!;
    expect(deep.z).toBe(15);
    expect(deep.size).toBeCloseTo(256 * 2 ** 2.5);
    expect(visibleTiles({ worldPx: 256 * 2 ** 3.9, originX: 0, originY: 0, clip }, 4, 15)).toBeNull();
    // Whole-world view at z1: four tiles, two of them in view.
    expect(visibleTiles({ worldPx: 512, originX: 0, originY: 0, clip: { x: 0, y: 0, w: 512, h: 200 } }, 0, 15)!.tiles).toHaveLength(2);
  });
});

describe("tile manager", () => {
  const host = () => {
    const repaints: number[] = [];
    const warnings: string[] = [];
    const h: BasemapHost = { repaint: () => repaints.push(1), warn: (m) => warnings.push(m) };
    return { h, repaints, warnings };
  };
  const frameAt = (z: number, tileX: number, tileY: number, w = 200, h = 200): BasemapFrame => {
    const worldPx = 256 * 2 ** z;
    // The clip sits inside tile (tileX, tileY), near its top-left.
    return { worldPx, originX: -tileX * 256 + 10, originY: -tileY * 256 + 10, clip: { x: 20, y: 20, w, h }, palette: basemapPalette(lightTheme) };
  };
  const storeWith = (load: TileLoader, extra: Partial<ConstructorParameters<typeof TileStore>[0]> = {}) => new TileStore({
    urlFor: tileUrl(URL_TEMPLATE), host: "tiles.test", minZoom: 0, sourceMaxZoom: 15, load,
    cacheSize: 256, cacheBytes: 64 * 1024 * 1024, timeoutMs: 15_000, maxRequests: 8, retryMs: 30_000, now: () => 0, ...extra,
  });
  const g = () => createRecordingContext().context;
  /** One engine frame: every map's draw, then the frame's end. */
  const frame = (session: BasemapSession, ...frames: BasemapFrame[]) => {
    const drawn = frames.map((f) => session.draw(g(), f));
    session.endFrame();
    return drawn;
  };

  it("loads what's in view, repaints, then draws it from the cache", async () => {
    const { urls, load } = recordingLoader();
    const store = storeWith(load);
    const { h, repaints } = host();
    const session = store.connect(h, ATTRIBUTION);
    expect(frame(session, frameAt(10, 200, 400))[0]!.tiles).toBe(0);
    expect(urls).toEqual(["https://tiles.test/10/200/400.mvt?key=SECRET"]);
    await session.settled();
    expect(repaints.length).toBe(1);
    const [drawn] = frame(session, frameAt(10, 200, 400));
    expect(drawn!.tiles).toBe(1);
    expect(drawn!.labels.map((l) => l.name)).toEqual(["Testville"]);
    expect(urls).toHaveLength(1);
  });

  it("aborts tiles that leave the view once the frame ends", async () => {
    const { signals, load } = recordingLoader(() => new Promise(() => {}));
    const store = storeWith(load);
    const session = store.connect(host().h, ATTRIBUTION);
    frame(session, frameAt(12, 5, 5));
    expect(signals).toHaveLength(1);
    frame(session, frameAt(12, 900, 900));
    expect(signals[0]!.aborted).toBe(true);
    expect(signals).toHaveLength(2);
    expect(signals[1]!.aborted).toBe(false);
    session.destroy();
    expect(signals[1]!.aborted).toBe(true);
    await session.settled(50);
  });

  it("serves several maps in one frame without cancelling each other", async () => {
    const { urls, signals, load } = recordingLoader(() => new Promise((resolve) => setTimeout(() => resolve(sampleTile()), 5)));
    const store = storeWith(load);
    const session = store.connect(host().h, ATTRIBUTION);
    const a = frameAt(12, 5, 5), b = frameAt(12, 900, 900);
    for (let i = 0; i < 4; i++) frame(session, a, b);
    expect(urls).toHaveLength(2);
    expect(signals.some((s) => s.aborted)).toBe(false);
    await session.settled();
    expect(frame(session, a, b).map((d) => d.tiles)).toEqual([1, 1]);
    expect(urls).toHaveLength(2);
  });

  it("keeps a tile another engine still wants", () => {
    const { signals, load } = recordingLoader(() => new Promise(() => {}));
    const store = storeWith(load);
    const a = store.connect(host().h, ATTRIBUTION), b = store.connect(host().h, ATTRIBUTION);
    frame(a, frameAt(12, 5, 5));
    frame(b, frameAt(12, 5, 5));
    expect(signals).toHaveLength(1);
    frame(a, frameAt(12, 800, 800));
    expect(signals[0]!.aborted).toBe(false);
  });

  it("limits requests at once", () => {
    const { urls, load } = recordingLoader(() => new Promise(() => {}));
    const store = storeWith(load, { maxRequests: 2 });
    frame(store.connect(host().h, ATTRIBUTION), frameAt(12, 5, 5, 600, 600));
    expect(urls).toHaveLength(2);
  });

  it("evicts the least recently used tile past the cache size", async () => {
    const { urls, load } = recordingLoader();
    const store = storeWith(load, { cacheSize: 2 });
    const session = store.connect(host().h, ATTRIBUTION);
    for (const x of [1, 2, 3, 4]) {
      frame(session, frameAt(12, x * 10, 10));
      await session.settled();
      frame(session, frameAt(12, x * 10, 10));
    }
    expect(store.has("12/10/10")).toBe(false);
    expect(store.has("12/40/10")).toBe(true);
    frame(session, frameAt(12, 10, 10));
    expect(urls.filter((u) => u.includes("/12/10/10."))).toHaveLength(2);
  });

  it("never evicts tiles on screen, even past the cache size or its bytes", async () => {
    const { urls, load } = recordingLoader();
    const store = storeWith(load, { cacheSize: 4, cacheBytes: 1 });
    const session = store.connect(host().h, ATTRIBUTION);
    // A 3 by 3 tile view: more than the cache holds.
    for (let i = 0; i < 6; i++) { frame(session, frameAt(12, 5, 5, 600, 600)); await session.settled(); }
    expect(urls).toHaveLength(9);
    expect(store.pending.cached).toBe(9);
    // Off screen they go, down to the caps.
    frame(session, frameAt(12, 900, 900, 10, 10));
    await session.settled();
    frame(session, frameAt(12, 900, 900, 10, 10));
    frame(session, frameAt(12, 900, 900, 10, 10));
    expect(store.pending.cached).toBe(1);
  });

  it("caps decoded tiles by estimated bytes", async () => {
    const { load } = recordingLoader();
    const one = styleTile(decodeTile(sampleTile())).bytes;
    const store = storeWith(load, { cacheBytes: one * 2 + 1 });
    const session = store.connect(host().h, ATTRIBUTION);
    for (const x of [1, 2, 3, 4, 5]) {
      frame(session, frameAt(12, x * 10, 10));
      await session.settled();
      frame(session, frameAt(12, x * 10, 10));
    }
    expect(store.pending.cached).toBeLessThanOrEqual(3);
    expect(store.pending.bytes).toBeLessThanOrEqual(one * 3);
  });

  it("keeps failed tiles out of the cache", async () => {
    const store = storeWith(async (url) => { if (url.includes("/12/10/")) throw new Error("HTTP 500"); return sampleTile(); }, { cacheSize: 1 });
    const session = store.connect(host().h, ATTRIBUTION);
    frame(session, frameAt(12, 20, 10));
    await session.settled();
    frame(session, frameAt(12, 10, 10));
    await session.settled();
    frame(session, frameAt(12, 20, 10));
    expect(store.has("12/20/10")).toBe(true);
    expect(store.pending.cached).toBe(1);
  });

  it("counts a request once when it's cancelled while unpacking, and keeps the newer request", async () => {
    const zipped = new Uint8Array(gzipSync(sampleTile()));
    let calls = 0;
    const store = storeWith(async () => { calls++; return zipped; }, { maxRequests: 1 });
    const session = store.connect(host().h, ATTRIBUTION);
    frame(session, frameAt(12, 5, 5));
    await new Promise((r) => setTimeout(r, 0)); // the loader has answered: unpacking now
    frame(session, frameAt(12, 900, 900)); // cancelled mid-way
    frame(session, frameAt(12, 5, 5)); // and asked for again
    await session.settled();
    await new Promise((r) => setTimeout(r, 30));
    expect(store.pending.running).toBe(0);
    expect(store.pending.flights).toBe(0);
    expect(store.has("12/5/5")).toBe(true);
    expect(calls).toBeGreaterThanOrEqual(2);
  });

  it("draws a cached parent while a tile loads", async () => {
    let hold = false;
    const { load } = recordingLoader(() => (hold ? new Promise(() => {}) : sampleTile()));
    const store = storeWith(load);
    const session = store.connect(host().h, ATTRIBUTION);
    frame(session, frameAt(9, 100, 200));
    await session.settled();
    hold = true;
    // Two levels in: tile (400, 800) at z11 has the cached z9 tile (100, 200) as its grandparent.
    const [drawn] = frame(session, frameAt(11, 400, 800));
    expect(drawn!.tiles).toBe(1);
    expect(store.has("11/400/800")).toBe(false);
  });

  it("says whether tiles cover the view", async () => {
    const { load } = recordingLoader();
    const store = storeWith(load);
    const session = store.connect(host().h, ATTRIBUTION);
    const f = frameAt(12, 5, 5);
    expect(session.covers(f)).toBe(false);
    frame(session, f);
    await session.settled();
    expect(session.covers(f)).toBe(true);
    expect(session.covers(frameAt(12, 600, 600))).toBe(false);
  });

  it("treats failures and bad tiles as missing, warns once without the key, and doesn't ask again at once", async () => {
    let calls = 0;
    const store = storeWith(async () => { calls++; throw new Error("HTTP 403"); });
    const { h, warnings } = host();
    const session = store.connect(h, ATTRIBUTION);
    frame(session, frameAt(12, 5, 5));
    await session.settled();
    expect(frame(session, frameAt(12, 5, 5))[0]!.tiles).toBe(0);
    expect(calls).toBe(1);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/tiles\.test.*HTTP 403/);
    expect(warnings[0]).not.toMatch(/SECRET/);

    const junk = storeWith(async () => new Uint8Array([0x1a, 0x7f, 0x01]));
    const s2 = junk.connect(host().h, ATTRIBUTION);
    frame(s2, frameAt(12, 5, 5));
    await s2.settled();
    expect(frame(s2, frameAt(12, 5, 5))[0]!.tiles).toBe(0);
  });

  it("asks again after the retry wait", async () => {
    let now = 0, calls = 0;
    const store = storeWith(async () => { calls++; throw new Error("offline"); }, { now: () => now, retryMs: 1000 });
    const session = store.connect(host().h, ATTRIBUTION);
    frame(session, frameAt(12, 5, 5));
    await session.settled();
    now = 2000;
    frame(session, frameAt(12, 5, 5));
    await session.settled();
    expect(calls).toBe(2);
  });

  it("gives up on a tile that never answers, and settles", async () => {
    const { h, warnings } = host();
    const store = storeWith(() => new Promise(() => {}), { timeoutMs: 30 });
    const session = store.connect(h, ATTRIBUTION);
    frame(session, frameAt(12, 5, 5));
    await session.settled();
    expect(store.pending.flights).toBe(0);
    expect(store.pending.running).toBe(0);
    expect(warnings[0]).toMatch(/no answer/);
  });

  it("waits only for its own engine's tiles, and never longer than asked", async () => {
    const store = storeWith(() => new Promise(() => {}));
    const busy = store.connect(host().h, ATTRIBUTION), idle = store.connect(host().h, ATTRIBUTION);
    frame(busy, frameAt(12, 5, 5));
    frame(idle, frameAt(12, 900, 900, 0, 0));
    const t = Date.now();
    await idle.settled();
    expect(Date.now() - t).toBeLessThan(20);
    await busy.settled(40);
    expect(Date.now() - t).toBeGreaterThanOrEqual(35);
    busy.destroy();
  });

  it("reads empty and gzipped tiles", async () => {
    const empty = storeWith(async () => null);
    const s1 = empty.connect(host().h, ATTRIBUTION);
    frame(s1, frameAt(12, 5, 5));
    await s1.settled();
    expect(frame(s1, frameAt(12, 5, 5))[0]!.tiles).toBe(1);
    if (typeof DecompressionStream !== "undefined") {
      const zipped = storeWith(async () => new Uint8Array(gzipSync(sampleTile())));
      const s2 = zipped.connect(host().h, ATTRIBUTION);
      frame(s2, frameAt(12, 5, 5));
      await s2.settled();
      expect(frame(s2, frameAt(12, 5, 5))[0]!.labels).toHaveLength(1);
    }
  });
});

describe("map with a street basemap", () => {
  it("fits nearby pins at street level and draws the tiles under them, with the credit", async () => {
    const { urls, load } = recordingLoader();
    const ui = render(TEMPE, { components, basemap: basemapWith(load) });
    expect(ui.diagnostics).toEqual([]);
    const data = mapData(ui);
    expect(data.basemap).toBe(true);
    const z = Math.log2((ui.find({ type: "map" }).box!.w * data.view.zoom) / 256);
    expect(z).toBeGreaterThan(14);
    expect(z).toBeLessThanOrEqual(16 + 1e-9);
    expect(urls.length).toBeGreaterThan(0);
    expect(urls.every((u) => /^https:\/\/tiles\.test\/15\/\d+\/\d+\.mvt\?key=SECRET$/.test(u) || /^https:\/\/tiles\.test\/1[45]\//.test(u))).toBe(true);
    await ui.sayshape.imagesLoaded();
    const palette = basemapPalette(lightTheme);
    const ops = ui.drawOps;
    const fills = ops.filter((o) => o.op === "fill").map((o) => o.fillStyle);
    expect(fills).toContain(palette.earth);
    expect(fills).toContain(palette.park);
    expect(ops.some((o) => o.op === "stroke" && o.strokeStyle === palette.highway)).toBe(true);
    expect(ops.some((o) => o.op === "fillText" && o.args[0] === ATTRIBUTION)).toBe(true);
    // The pins are drawn after (over) the tiles.
    const lastTile = ops.map((o) => o.strokeStyle).lastIndexOf(palette.highway);
    const firstPin = ops.findIndex((o) => o.op === "fillText" && o.args[0] === "Café A");
    expect(firstPin).toBeGreaterThan(lastTile);
    // Pins hundreds of meters apart are drawn well apart (the plain map stacks them).
    expect(closestPins(ui)).toBeGreaterThan(30);
    expect(closestPins(render(TEMPE, { components }))).toBeLessThan(5);
    ui.destroy();
  });

  it("zooms past the plain map's limit only with a basemap", () => {
    const plain = render(TEMPE, { components });
    expect(mapData(plain).maxZoom).toBe(MAX_ZOOM);
    expect(mapData(plain).view.zoom).toBeLessThanOrEqual(MAX_ZOOM);
    const box = plain.find({ type: "map" }).box!;
    plain.wheel(box.x + box.w / 2, box.y + box.h / 2, -600);
    expect(mapData(plain).view.zoom).toBeLessThanOrEqual(MAX_ZOOM);

    const { load } = recordingLoader();
    const streets = render(TEMPE, { components, basemap: basemapWith(load) });
    const max = mapData(streets).maxZoom;
    expect(max).toBeCloseTo(viewZoomFor(18, box.w));
    for (let i = 0; i < 12; i++) streets.wheel(box.x + box.w / 2, box.y + box.h / 2, -600);
    expect(mapData(streets).view.zoom).toBeCloseTo(max);
    streets.destroy();
  });

  it("basemap=none, a choropleth, or a world view make no requests", () => {
    const { urls, load } = recordingLoader();
    const basemap = basemapWith(load);
    const none = render(TEMPE.replace("map fit=pins", "map basemap=none fit=pins"), { components, basemap });
    expect(none.diagnostics).toEqual([]);
    expect(mapData(none).basemap).toBe(false);
    expect(mapData(none).maxZoom).toBe(MAX_ZOOM);
    const choropleth = render(`state rows=[{c:"Japan",v:3}]\nmap kind=choropleth items=rows region=c value=v`, { components, basemap });
    expect(mapData(choropleth).basemap).toBe(false);
    const world = render(`map\n  pin "Tokyo" lat=35.7 lon=139.7`, { components, basemap });
    expect(mapData(world).basemap).toBe(true);
    expect(mapData(world).drawn.tiles).toBe(0);
    expect(urls).toEqual([]);
    expect(world.drawOps.some((o) => o.op === "fillText" && o.args[0] === ATTRIBUTION)).toBe(false);
  });

  it("draws tiles in every map on a screen, without them cancelling each other", async () => {
    const { urls, signals, load } = recordingLoader(() => new Promise((resolve) => setTimeout(() => resolve(sampleTile()), 5)));
    const spec = `map fit=pins\n  pin "A" lat=33.4255 lon=-111.94\n  pin "B" lat=33.4262 lon=-111.9372\nmap fit=pins\n  pin "C" lat=40.7128 lon=-74.006\n  pin "D" lat=40.7138 lon=-74.004`;
    const ui = render(spec, { components, basemap: basemapWith(load) });
    for (let i = 0; i < 4; i++) {
      await ui.sayshape.imagesLoaded();
      ui.sayshape.invalidate("paint");
      ui.sayshape.renderNow();
    }
    const drawn = ui.findAll({ type: "map" }).map((m) => (m.box!.data as unknown as MapDataView).drawn.tiles);
    expect(drawn.every((n) => n > 0)).toBe(true);
    expect(signals.filter((s) => s.aborted)).toHaveLength(0);
    expect(new Set(urls).size).toBe(urls.length);
    ui.destroy();
  });

  it("lets imagesLoaded() finish when a tile source never answers", async () => {
    const ui = render(TEMPE, { components, basemap: basemapWith(() => new Promise(() => {}), { timeoutMs: 100 }) });
    const result = await Promise.race([ui.sayshape.imagesLoaded().then(() => "done"), new Promise((r) => setTimeout(() => r("hung"), 3000))]);
    expect(result).toBe("done");
    expect(ui.warnings.some((w) => /no answer/.test(w))).toBe(true);
    ui.destroy();
  });

  it("draws a world view exactly as without a basemap", () => {
    const { urls, load } = recordingLoader();
    const spec = `map\n  pin "Paris" lat=48.85 lon=2.35`;
    const plain = render(spec, { components });
    const withTiles = render(spec, { components, basemap: basemapWith(load) });
    expect(JSON.stringify(withTiles.drawOps)).toBe(JSON.stringify(plain.drawOps));
    expect(urls).toEqual([]);
  });

  it("skips the bundled outlines once tiles cover the view", async () => {
    const { load } = recordingLoader();
    const ui = render(TEMPE, { components, basemap: basemapWith(load) });
    const outlines = () => ui.drawOps.filter((o) => o.op === "stroke" && o.strokeStyle === lightTheme.colors.line).length;
    const before = outlines();
    expect(before).toBeGreaterThan(100);
    await ui.sayshape.imagesLoaded();
    ui.sayshape.invalidate("paint");
    ui.sayshape.renderNow();
    expect(outlines()).toBeLessThan(5);
    expect(mapData(ui).drawn.tiles).toBeGreaterThan(0);
  });

  it("a spec can't name a tile address", () => {
    const { urls, load } = recordingLoader();
    const ui = render(TEMPE.replace("map fit=pins", `map basemap="https://evil.test/{z}/{x}/{y}" fit=pins`), { components, basemap: basemapWith(load) });
    expect(ui.diagnostics.some((d) => d.message.includes("basemap"))).toBe(true);
    expect(urls.length).toBeGreaterThan(0);
    expect(urls.every((u) => u.startsWith("https://tiles.test/"))).toBe(true);
  });

  it("falls back to the outlines silently when tiles fail", async () => {
    const ui = render(TEMPE, { components, basemap: basemapWith(async () => { throw new Error("HTTP 500"); }) });
    await ui.sayshape.imagesLoaded();
    expect(mapData(ui).drawn.tiles).toBe(0);
    expect(ui.drawOps.some((o) => o.op === "fill" && o.fillStyle === lightTheme.colors.land)).toBe(true);
    expect(ui.drawOps.some((o) => o.op === "fillText" && o.args[0] === ATTRIBUTION)).toBe(false);
    expect(ui.warnings.filter((w) => w.includes("map tiles"))).toHaveLength(1);
    expect(ui.diagnostics).toEqual([]);
  });

  it("shows the whole credit inside a narrow map, on more lines rather than cut", async () => {
    const { load } = recordingLoader();
    const long = "© OpenStreetMap contributors, © Protomaps, and a very long credit line for testing";
    const ui = render(TEMPE, { components, width: 260, basemap: tileBasemap({ url: URL_TEMPLATE, attribution: long, load }) });
    await ui.sayshape.imagesLoaded();
    const box = ui.find({ type: "map" }).box!;
    const words = new Set(long.split(" "));
    const credit = ui.drawOps.filter((o) => o.op === "fillText" && String(o.args[0]).split(" ").every((w) => words.has(w)) && o.fillStyle === lightTheme.colors.muted);
    expect(credit.length).toBeGreaterThan(1);
    expect(credit.map((o) => o.args[0]).join(" ")).toBe(long);
    for (const o of credit) expect(Number(o.args[1])).toBeGreaterThanOrEqual(box.x);
  });

  it("adds nothing for screen readers", async () => {
    const { load } = recordingLoader();
    const plain = render(TEMPE, { components });
    const streets = render(TEMPE, { components, basemap: basemapWith(load) });
    await streets.sayshape.imagesLoaded();
    expect(JSON.stringify(streets.accessibility())).toBe(JSON.stringify(plain.accessibility()));
  });
});

describe("basemap colors", () => {
  it("come from the theme, in light and dark, and follow host tokens", () => {
    const light = basemapPalette(lightTheme), dark = basemapPalette(darkTheme);
    expect(light.earth).toBe(lightTheme.colors.land);
    expect(dark.earth).toBe(darkTheme.colors.land);
    expect(light.water).not.toBe(dark.water);
    const host = extendTheme(lightTheme, { colors: { land: "#F0EBE0", series2: "#2266CC" } });
    expect(basemapPalette(host).earth).toBe("#F0EBE0");
    expect(basemapPalette(host).water).not.toBe(light.water);
  });

  it("use only the person's system colors in a forced-colors mode", () => {
    const forced = forcedColorsTheme(lightTheme, (name) => ({ Canvas: "#000000", CanvasText: "#FFFFFF", Highlight: "#1AEBFF", HighlightText: "#000000", GrayText: "#3FF23F" })[name] ?? "#FFFFFF");
    const allowed = new Set(Object.values(forced.colors));
    for (const color of Object.values(basemapPalette(forced))) expect(allowed.has(color)).toBe(true);
  });

  it("draw tiles in dark mode with the dark palette", async () => {
    const { load } = recordingLoader();
    const ui = render(TEMPE, { components, theme: darkTheme, basemap: basemapWith(load) });
    await ui.sayshape.imagesLoaded();
    const p = basemapPalette(darkTheme);
    expect(ui.drawOps.some((o) => o.op === "fill" && o.fillStyle === p.park)).toBe(true);
    expect(ui.drawOps.some((o) => o.op === "fill" && o.fillStyle === basemapPalette(lightTheme).park)).toBe(false);
  });
});

describe("a basemap changes nothing for maps that don't use it", () => {
  it("draws maps without a basemap exactly as the commit before street maps did", () => {
    // Fingerprints recorded from a3b7eb0 (test/map-baseline.ts says how); pin maps re-recorded when markers became teardrop pins.
    expect(mapFingerprints(render, components)).toEqual(baseline.fingerprints);
  });

  it("ignores basemap=streets where the host has no tiles", () => {
    const spec = `state selected=""\nmap bind=selected fit=pins cluster=true controls=true\n  pin "Phoenix" lat=33.4484 lon=-112.074 tone=bad size=9`;
    const a = render(spec, { components });
    const b = render(spec.replace("controls=true", "controls=true basemap=streets"), { components });
    expect(b.diagnostics).toEqual([]);
    expect(JSON.stringify(b.drawOps)).toBe(JSON.stringify(a.drawOps));
  });

  it("an empty tile layer list still decodes and draws", async () => {
    const ui = render(TEMPE, { components, basemap: basemapWith(async () => encodeTile([])) });
    await ui.sayshape.imagesLoaded();
    expect(mapData(ui).drawn.tiles).toBeGreaterThan(0);
  });
});

describe("the playground's street map sample", () => {
  it("renders with no problems, with and without a basemap", async () => {
    const plain = render(streetMapSpec, { components });
    expect(plain.diagnostics).toEqual([]);
    const { load } = recordingLoader();
    const streets = render(streetMapSpec, { components, basemap: basemapWith(load) });
    expect(streets.diagnostics).toEqual([]);
    await streets.sayshape.imagesLoaded();
    expect(mapData(streets).drawn.tiles).toBeGreaterThan(0);
    expect(closestPinsIn(streets, streetMapSpec)).toBeGreaterThan(closestPinsIn(plain, streetMapSpec) * 20);
  });
});

describe("street level details", () => {
  it("measures the scale bar in feet and meters under a tenth of a mile, as before above it", () => {
    expect(scaleBar(1000, 90)!.label).toBe("50 mi · 80 km");
    const street = scaleBar(0.5, 90)!;
    expect(street.label).toBe("100 ft · 30 m");
    expect(street.px).toBeLessThanOrEqual(90);
    expect(scaleBar(2, 90)!.label).toBe("0.1 mi · 0.2 km");
    expect(scaleBar(1.5, 90)!.label).toBe("200 ft · 61 m");
  });

  it("names places from the tiles and doesn't treat the country as the target over streets", async () => {
    const { load } = recordingLoader();
    const ui = render(`state picked=""\n` + TEMPE.replace("map fit=pins", "map bind=picked fit=pins"), { components, basemap: basemapWith(load) });
    await ui.sayshape.imagesLoaded();
    expect(ui.drawOps.some((o) => o.op === "fillText" && o.args[0] === "Testville")).toBe(true);
    const box = ui.find({ type: "map" }).box!;
    ui.click(box.x + 20, box.y + box.h - 40);
    expect(ui.state.picked).toBe("");
  });
});
