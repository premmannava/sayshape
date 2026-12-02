/**
 * The contract between the engine, the map and a host-configured basemap
 * (sayshape/map-tiles). Types only: the core bundle carries none of the tile
 * code, and the engine only connects a basemap and hands it to components.
 *
 * Where tiles come from is the host app's choice, never a spec's: a spec can
 * only turn the basemap off (`map basemap=none`), the same principle as
 * imageHosts.
 */

/** Colors a basemap draws with, worked out from the theme by the map (src/components/map/visual.ts). */
export interface BasemapPalette {
  /** Where there's no land: the sea and any tile with nothing in it. */
  water: string;
  earth: string;
  park: string;
  building: string;
  buildingLine: string;
  road: string;
  highway: string;
  /** The edge drawn under major roads and highways. */
  casing: string;
  path: string;
  rail: string;
  boundary: string;
}

/** What to draw this frame, in canvas CSS pixels. */
export interface BasemapFrame {
  /** Width (and height) of the whole Web Mercator world at the current zoom. */
  worldPx: number;
  /** Where the world's top-left corner (180°W, 85.05°N) is on the canvas. */
  originX: number;
  originY: number;
  /** The map's box: draw only inside it. */
  clip: { x: number; y: number; w: number; h: number };
  palette: BasemapPalette;
}

/** A place name from the tiles, on the canvas, for the map to place among its own labels. */
export interface BasemapLabel {
  name: string;
  x: number;
  y: number;
  /** Lower draws first when names collide. */
  rank: number;
}

export interface BasemapDrawn {
  /** Tiles (or stand-ins for them) drawn: 0 means nothing showed and the map's own outlines are what's seen. */
  tiles: number;
  /** Place names in view, best first. */
  labels: BasemapLabel[];
}

export interface BasemapHost {
  /** Draw again: a tile arrived. */
  repaint(): void;
  /** Something the host app should know about (tiles failing to load). */
  warn(message: string): void;
}

/** One engine's use of a basemap. */
export interface BasemapSession {
  /** The data's credit line, which the map draws in its corner whenever tiles show. */
  readonly attribution: string;
  /**
   * Draw what's in view and ask for what's missing. Called once per map per
   * frame: a screen with several maps calls it several times, and the wants
   * add up until endFrame().
   */
  draw(g: CanvasRenderingContext2D, frame: BasemapFrame): BasemapDrawn;
  /** Whether everything in this frame's view would be drawn from tiles already here (the map can skip its own outlines). */
  covers(frame: Omit<BasemapFrame, "palette">): boolean;
  /** The engine finished painting a frame: tiles no map drew or asked for in it are let go (requests cancelled). */
  endFrame(): void;
  /** Resolves once every tile this engine asked for so far has loaded or failed, or after maxMs (default 20 s) at most. */
  settled(maxMs?: number): Promise<void>;
  destroy(): void;
}

/** A basemap a host passes as the engine's `basemap` option (made by tileBasemap in sayshape/map-tiles). */
export interface Basemap {
  /** The deepest slippy-map zoom the map may reach (tiles past the source's own deepest are drawn scaled up). */
  readonly maxZoom: number;
  /** The shallowest slippy-map zoom tiles are drawn at; nearer the world view the map draws its bundled outlines. */
  readonly minZoom: number;
  /** The data's credit line, always drawn while tiles show. */
  readonly attribution: string;
  /** Called once per engine (and per picture() copy). */
  connect(host: BasemapHost): BasemapSession;
}
