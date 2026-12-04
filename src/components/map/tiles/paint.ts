/**
 * Draws one styled tile with Canvas 2D, inside its own square (and the map's
 * box), in the order a street map reads: land, parks, water, buildings,
 * roads (with an edge under the big ones), boundaries. Line widths are CSS
 * pixels worked out from the zoom, so streets thicken as you get closer.
 * Colors come from the palette the map works out from the theme.
 */
import type { BasemapPalette } from "../../../basemap";
import type { Bucket, FillClass, LineClass, StyledTile } from "./style";

type Stops = ReadonlyArray<readonly [number, number]>;

/** A width at zoom z from [zoom, px] stops: straight between them, held past the ends. */
export function widthAt(stops: Stops, z: number): number {
  const first = stops[0]!, last = stops[stops.length - 1]!;
  if (z <= first[0]) return first[1];
  if (z >= last[0]) return last[1];
  for (let i = 1; i < stops.length; i++) {
    const [z1, w1] = stops[i]!;
    const [z0, w0] = stops[i - 1]!;
    if (z <= z1) return w0 + ((w1 - w0) * (z - z0)) / (z1 - z0);
  }
  return last[1];
}

interface LineStyle {
  /** Not drawn below this zoom. */
  from: number;
  width: Stops;
  color: keyof BasemapPalette;
  /** An edge this many px wider, in the casing color, drawn first. */
  casing?: number;
  dash?: readonly number[];
}

/** Road and line styles, smallest first: that's also the draw order, so bigger roads cross on top. */
export const LINE_STYLES: Readonly<Record<LineClass, LineStyle>> = {
  waterway: { from: 9, width: [[9, 0.5], [13, 1.2], [17, 4]], color: "water" },
  // Footpaths are solid and fine: dashed ones everywhere read as noise behind the pins.
  path: { from: 15, width: [[15, 0.5], [17, 1.4]], color: "path" },
  rail: { from: 12, width: [[12, 0.5], [17, 1.5]], color: "rail", dash: [4, 3] },
  minor: { from: 12, width: [[12, 0.4], [14, 1.2], [15, 2.4], [17, 7], [18, 12]], color: "road" },
  medium: { from: 10, width: [[10, 0.5], [13, 1.4], [15, 3.5], [17, 9], [18, 15]], color: "road" },
  major: { from: 8, width: [[8, 0.5], [11, 1.2], [14, 3], [16, 7], [18, 18]], color: "road", casing: 1.5 },
  highway: { from: 5, width: [[5, 0.6], [9, 1.2], [13, 3], [16, 8], [18, 20]], color: "highway", casing: 1.5 },
  region: { from: 4, width: [[4, 0.6], [10, 1]], color: "boundary", dash: [4, 3] },
  country: { from: 0, width: [[2, 0.8], [10, 1.6]], color: "boundary" },
};
const LINE_ORDER = Object.keys(LINE_STYLES) as LineClass[];
const FILL_COLORS: Readonly<Record<FillClass, keyof BasemapPalette>> = { earth: "earth", park: "park", water: "water", building: "building" };
/** Buildings appear from this zoom as a quiet fill, and get an outline two levels on, once they're big enough to need one. */
export const BUILDING_ZOOM = 15;

function trace(g: CanvasRenderingContext2D | Path2D, b: Bucket, close: boolean): void {
  const { coords, starts } = b;
  for (let p = 0; p + 1 < starts.length; p++) {
    const s = starts[p]!, e = starts[p + 1]!;
    if (e - s < 2) continue;
    g.moveTo(coords[s]!, coords[s + 1]!);
    for (let i = s + 2; i + 1 < e; i += 2) g.lineTo(coords[i]!, coords[i + 1]!);
    if (close) g.closePath();
  }
}

/** Fill or stroke a bucket: with a cached Path2D where there is one, else straight path calls. */
function draw(g: CanvasRenderingContext2D, b: Bucket, fill: boolean): void {
  if (typeof Path2D !== "undefined") {
    if (!b.path) {
      const path = new Path2D();
      if (typeof path.moveTo === "function") trace(path, b, fill);
      b.path = path;
    }
    if (fill) g.fill(b.path); else g.stroke(b.path);
    return;
  }
  g.beginPath();
  trace(g, b, fill);
  if (fill) g.fill(); else g.stroke();
}

export interface TilePlacement {
  /** Where the tile's top-left corner is on the canvas, and how wide it's drawn, in CSS px. */
  x: number;
  y: number;
  size: number;
}

/**
 * Draw a tile at `at`, only inside `clip` (the part of the canvas this tile
 * stands for: its own square, or a child's when a parent stands in for it).
 */
export function paintTile(
  g: CanvasRenderingContext2D, tile: StyledTile, at: TilePlacement,
  clip: { x: number; y: number; w: number; h: number }, zoom: number, palette: BasemapPalette,
): void {
  const k = at.size / tile.extent;
  if (!(k > 0) || !Number.isFinite(k)) return;
  g.save();
  g.beginPath();
  g.rect(clip.x, clip.y, clip.w, clip.h);
  g.clip();
  g.fillStyle = palette.water;
  g.fillRect(clip.x, clip.y, clip.w, clip.h);
  g.translate(at.x, at.y);
  g.scale(k, k);
  g.lineJoin = "round";
  g.lineCap = "round";
  for (const cls of ["earth", "park", "water"] as const) {
    const b = tile.fills[cls];
    if (!b) continue;
    g.fillStyle = palette[FILL_COLORS[cls]];
    draw(g, b, true);
  }
  const building = tile.fills.building;
  if (building && zoom >= BUILDING_ZOOM) {
    g.fillStyle = palette.building;
    draw(g, building, true);
    if (zoom >= BUILDING_ZOOM + 2) {
      g.strokeStyle = palette.buildingLine;
      g.lineWidth = 0.6 / k;
      draw(g, building, false);
    }
  }
  // Edges first, all of them, so a road's edge never covers another road's fill where they meet.
  for (const cls of LINE_ORDER) {
    const style = LINE_STYLES[cls], b = tile.lines[cls];
    if (!b || !style.casing || zoom < style.from) continue;
    g.strokeStyle = palette.casing;
    g.lineWidth = (widthAt(style.width, zoom) + style.casing) / k;
    draw(g, b, false);
  }
  for (const cls of LINE_ORDER) {
    const style = LINE_STYLES[cls], b = tile.lines[cls];
    if (!b || zoom < style.from) continue;
    g.strokeStyle = palette[style.color];
    g.lineWidth = widthAt(style.width, zoom) / k;
    if (style.dash) g.setLineDash(style.dash.map((d) => d / k));
    draw(g, b, false);
    if (style.dash) g.setLineDash([]);
  }
  g.restore();
}
