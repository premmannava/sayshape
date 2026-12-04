/**
 * Canvas-only geographic data visualization. No external services, mapping
 * libraries or geographic navigation/routing dependencies. Natural Earth
 * 1:50m country outlines (simplified, Web Mercator) are embedded in this
 * opt-in entry. A host can add a street basemap (sayshape/map-tiles, the
 * engine's basemap option): it is drawn through ctx.basemap, so none of the
 * tile code is in this entry.
 */
import type { ComponentDef, PressContext } from "../../component";
import type { Box, SayShapeNode } from "../../types";
import type { BasemapDrawn, BasemapSession } from "../../basemap";
import world from "./world.json";
import { clusterPoints, type Cluster } from "./clustering";
import { bubbleRadius, bubbleValues, formatMapValue, fraction, mixedColor, regionValues, type BubbleValues, type RegionValues } from "./analytics";
import { drawBubbleLegend, drawChoroplethLegend } from "./legend";
import { overlappingGroups, spiderfy, type SpiderPoint } from "./overlap";
import { layoutBubbleLabels, type LabelCircle } from "./labels";
import { marker, markerRect, traceMarker } from "./marker";
import { stateBoundaryPaths } from "./states";
import { lakes, placeLabels, placeNames, rivers, scaleBar, type Rect } from "./layers";
import { mapVisual, choroplethColor, basemapPalette } from "./visual";
import { isList } from "../../data";
import { sizesOf, type Theme } from "../../theme";
import { traceThemedRect } from "../../corners";
import { wrapText } from "../../text";
import { constrain, fitPins, MAX_ZOOM, PLAIN_FIT, panBy, streetFit, viewZoomFor, worldView, zoomAt, type FitRange, type Viewport } from "./viewport";

interface WorldData { w: number; h: number; k: number; t: [number, number]; c: Array<[string, string]> }
const WORLD = world as unknown as WorldData;

let paths: Array<{ name: string; path: Path2D }> | null = null;
function countryPaths() {
  if (!paths) paths = WORLD.c.map(([name, d]) => ({ name, path: new Path2D(d) }));
  return paths;
}

/** Cached graticule lines share the country and state world projection. */
let gridPath: Path2D | null = null;
function graticule(): Path2D {
  if (gridPath) return gridPath;
  const path = new Path2D();
  for (let lon = -150; lon <= 180; lon += 30) {
    for (let lat = -75; lat <= 75; lat += 5) {
      const [x, y] = project(lon, lat);
      if (lat === -75) path.moveTo(x, y);
      else path.lineTo(x, y);
    }
  }
  for (let lat = -60; lat <= 60; lat += 30) {
    for (let lon = -180; lon <= 180; lon += 5) {
      const [x, y] = project(lon, lat);
      if (lon === -180) path.moveTo(x, y);
      else path.lineTo(x, y);
    }
  }
  gridPath = path;
  return path;
}

/** Country names available for matching data values. */
export const COUNTRY_NAMES: readonly string[] = WORLD.c.map((c) => c[0]);

/**
 * Web Mercator, shared with the pre-projected country and state outlines.
 * Meridians stay straight, so regional maps look like everyday web maps.
 */
export function project(lon: number, lat: number): [number, number] {
  const f = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180;
  const x = (lon * Math.PI) / 180;
  const y = Math.log(Math.tan(Math.PI / 4 + f / 2));
  return [WORLD.t[0] + WORLD.k * x, WORLD.t[1] - WORLD.k * y];
}

let probe: CanvasRenderingContext2D | null = null;
function countryAt(mx: number, my: number): string | null {
  if (!probe && typeof document === "undefined") return null;
  if (!probe) probe = document.createElement("canvas").getContext("2d");
  if (!probe) return null;
  for (const c of countryPaths()) if (probe.isPointInPath(c.path, mx, my)) return c.name;
  return null;
}

const list = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);
const PIN_TONES = ["ink", "accent", "good", "warn", "bad", "muted"] as const;
type PinTone = (typeof PIN_TONES)[number];

interface MapPinPoint {
  id: number;
  node: SayShapeNode;
  label: string;
  detail: string;
  x: number;
  y: number;
  tone: PinTone;
  size: number;
  /** Raw data value when this is a proportional bubble rather than a regular pin. */
  value?: number;
}
type MapKind = "markers" | "choropleth" | "bubble";
interface MapDrag {
  startX: number;
  startY: number;
  base: Viewport;
  detail: unknown;
  moved: boolean;
}
interface MapRuntime {
  view: Viewport;
  fitMode: "world" | "pins";
  fitKey: string;
  drag: MapDrag | null;
  /** Expanded location indices are kept only until the dataset or camera changes. */
  spider: { indices: number[]; fingerprint: string } | null;
}
interface MapData {
  scale: number;
  /** How tall the world is at zoom 1: the box's height, or less where a pin map is made taller. */
  worldH: number;
  pins: MapPinPoint[];
  groups: Cluster<MapPinPoint>[];
  view: Viewport;
  runtime: MapRuntime;
  fit: "world" | "pins";
  controls: boolean;
  route: boolean;
  kind: MapKind;
  regions?: RegionValues;
  bubbles?: BubbleValues;
  legend: boolean;
  legendTitle: string;
  fingerprint: string;
  overlaps: number[][];
  spiderPoints: SpiderPoint[];
  /** A street basemap draws under this map (the host configured one, the spec didn't say none, not a choropleth). */
  basemap: boolean;
  /** The deepest view zoom: MAX_ZOOM, or street level with a basemap. */
  maxZoom: number;
  fitRange: FitRange;
  /** What the basemap drew this frame (set in paint, read in paintOver). */
  drawn: BasemapDrawn;
}
const runtimes = new WeakMap<SayShapeNode, MapRuntime>();
const CONTROLS = ["@map:in", "@map:out", "@map:reset"] as const;
const controlRect = (b: Box, i: number) => ({ x: b.x + b.w - 34, y: b.y + 8 + 32 * i, w: 26, h: 26 });
const details = (b: Box) => b.data as unknown as MapData;
const inside = (x: number, y: number, r: Rect) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
const isControl = (name: unknown): name is (typeof CONTROLS)[number] =>
  typeof name === "string" && (CONTROLS as readonly string[]).includes(name);

function resetView(data: MapData, box: Box): Viewport {
  return data.fit === "pins" ? fitPins(data.pins, box.w, box.h, WORLD.w, data.fitRange, data.worldH) : worldView();
}

function activateMap(ctx: PressContext): boolean {
  const box = ctx.target.box;
  const data = details(box);
  const runtime = data.runtime;
  const detail = ctx.target.detail;
  const bind = ctx.props(ctx.target.node).raw("bind");
  const centerX = box.w / 2, centerY = box.h / 2;
  if (detail === "@map:in" || detail === "@map:out" || detail === "@map:reset") {
    runtime.spider = null;
    runtime.view = detail === "@map:reset" ? resetView(data, box) :
      zoomAt(runtime.view, detail === "@map:in" ? 1.7 : 1 / 1.7, centerX, centerY, box.w, box.h, data.maxZoom, data.worldH);
    return true;
  }
  if (typeof detail === "string" && detail.startsWith("@map:spider:")) {
    const pin = data.pins[Number(detail.slice("@map:spider:".length))];
    if (pin && bind) ctx.set(bind, pin.label);
    return false;
  }
  if (typeof detail === "string" && detail.startsWith("@map:bubble:")) {
    const id = Number(detail.slice("@map:bubble:".length));
    const pin = data.pins[id];
    if (!pin) return false;
    const collision = data.overlaps.find((indices) => indices.includes(id));
    if (collision) {
      runtime.spider = { indices: collision, fingerprint: data.fingerprint };
      return true;
    }
    const wasOpen = !!runtime.spider;
    runtime.spider = null;
    if (bind) ctx.set(bind, pin.label);
    return wasOpen;
  }
  if (typeof detail === "string" && detail.startsWith("@map:cluster:")) {
    const group = data.groups[Number(detail.slice("@map:cluster:".length))];
    if (group && group.items.length > 1) {
      const next = zoomAt(runtime.view, 2.5, group.x, group.y, box.w, box.h, data.maxZoom, data.worldH);
      if (data.kind === "bubble" && next.zoom === runtime.view.zoom) {
        runtime.spider = { indices: group.items.map((pin) => pin.id), fingerprint: data.fingerprint };
      } else {
        runtime.spider = null;
        runtime.view = next;
      }
      return true;
    }
  }
  // Click outside an expanded group to close it without changing the country selection.
  if (runtime.spider) { runtime.spider = null; return true; }
  if (bind && typeof detail === "string" && !detail.startsWith("@map:")) ctx.set(bind, detail);
  return false;
}

/** City names, the route line and the scale bar for pin maps; drawn under the pins. */
type PaintOverContext = Parameters<NonNullable<ComponentDef["paintOver"]>>[1];

function paintContext(box: Box, ctx: PaintOverContext, data: MapData, taken: readonly Rect[]) {
  const { g, theme } = ctx;
  const c = theme.colors;
  const visual = mapVisual(theme);
  const { scale, view } = data;
  const unit = scale * view.zoom;
  // Keep names off the pins, their labels, the zoom controls and the scale bar.
  const avoid = [...taken, { x: 0, y: box.h - 30, w: 150, h: 30 }];
  g.font = ctx.font(500, 11);
  const measure = (text: string) => g.measureText(text).width;
  // Where tiles are drawn, their place names replace the bundled city list.
  const names = data.drawn.tiles > 0
    ? placeLabels(data.drawn.labels.map((l) => ({ name: l.name, x: l.x - box.x, y: l.y - box.y })), box.w, box.h, measure, avoid)
    : placeNames(view.zoom, (x, y) => [x * unit + view.dx, y * unit + view.dy], box.w, box.h, measure, avoid);
  g.textAlign = "left";
  g.textBaseline = "middle";
  g.lineJoin = "round";
  for (const place of names) {
    g.beginPath();
    g.arc(box.x + place.dotX, box.y + place.dotY, 2.2, 0, Math.PI * 2);
    g.fillStyle = c.muted;
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = visual.labelHalo;
    g.strokeText(place.name, box.x + place.x, box.y + place.y);
    g.fillStyle = c.muted;
    g.fillText(place.name, box.x + place.x, box.y + place.y);
  }
  if (data.route && data.pins.length > 1) {
    g.save();
    g.beginPath();
    data.pins.forEach((pin, i) => {
      const x = box.x + pin.x * unit + view.dx, y = box.y + pin.y * unit + view.dy;
      if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
    });
    g.lineJoin = "round";
    g.lineCap = "round";
    g.lineWidth = 5;
    g.strokeStyle = visual.labelHalo;
    g.globalAlpha = 0.8;
    g.stroke();
    g.lineWidth = 2.5;
    g.strokeStyle = c.accent;
    g.globalAlpha = 0.85;
    g.stroke();
    g.restore();
  }
  // A scale bar once a region is in view, measured at the map's middle.
  if (view.zoom >= 3 && box.w >= 200) {
    const worldY = (box.h / 2 - view.dy) / unit;
    const lat = 2 * Math.atan(Math.exp((WORLD.t[1] - worldY) / WORLD.k)) - Math.PI / 2;
    const metersPerPx = (40075016.686 / WORLD.w) * Math.cos(lat) / unit;
    const bar = scaleBar(metersPerPx, 90);
    if (bar) {
      const x = box.x + 12, y = box.y + box.h - 12;
      const text = bar.label;
      g.beginPath();
      g.moveTo(x, y - 5);
      g.lineTo(x, y);
      g.lineTo(x + bar.px, y);
      g.lineTo(x + bar.px, y - 5);
      g.lineCap = "square";
      g.lineWidth = 4;
      g.strokeStyle = visual.labelHalo;
      g.stroke();
      g.lineWidth = 1.5;
      g.strokeStyle = c.muted;
      g.stroke();
      g.font = ctx.font(500, 11);
      g.textBaseline = "bottom";
      g.lineWidth = 3;
      g.strokeStyle = visual.labelHalo;
      g.strokeText(text, x, y - 6);
      g.fillStyle = c.muted;
      g.fillText(text, x, y - 6);
    }
  }
}

/** Where the Web Mercator world's top-left corner (180°W, 85.05°N) is on the canvas, and its width: what tiles are placed by. */
export function worldFrame(box: Box, view: Viewport): { worldPx: number; originX: number; originY: number } {
  const unit = (box.w / WORLD.w) * view.zoom;
  // The bundled outlines span the whole world across (WORLD.w units) and put the equator at WORLD.t[1].
  return { worldPx: WORLD.w * unit, originX: box.x + view.dx, originY: box.y + view.dy + (WORLD.t[1] - WORLD.w / 2) * unit };
}

/** The street basemap, over the bundled outlines (which still show wherever a tile hasn't come). */
function paintBasemap(box: Box, g: CanvasRenderingContext2D, session: BasemapSession, data: MapData, palette: ReturnType<typeof basemapPalette>) {
  g.save();
  g.beginPath();
  g.rect(box.x, box.y, box.w, box.h);
  g.clip();
  data.drawn = session.draw(g, { ...worldFrame(box, data.view), clip: { x: box.x, y: box.y, w: box.w, h: box.h }, palette });
  g.restore();
}

interface Attribution extends Rect { lines: string[]; font: string; lineH: number; pad: number }

/** Where the tile data's credit goes and how it wraps: bottom right, never cut. Null without one. */
function attributionLayout(box: Box, ctx: PaintOverContext, legend: boolean): Attribution | null {
  const text = ctx.basemap?.attribution ?? "";
  if (!text) return null;
  const { g, theme } = ctx;
  const pad = theme.space.xs;
  const measure = { width: (t: string, f: string) => { g.font = f; return g.measureText(t).width; } };
  g.save();
  // Leave the scale bar's corner, or the legend's, alone where the map is narrow; past that, use the whole width.
  const room = Math.max(Math.min(box.w - pad * 2, 140), box.w - (legend ? 220 : 160) - pad * 2);
  // The data's licence asks for the whole credit: never cut it. Smaller type, then more lines, until it fits.
  let size = Math.max(9, theme.text.caption - 2), font = ctx.font(500, size);
  let lines = wrapText(text, room, font, measure);
  while (lines.length > 1 && size > 8) {
    const smaller = ctx.font(500, size - 1);
    const fewer = wrapText(text, room, smaller, measure);
    if (fewer.length >= lines.length) break;
    size--; font = smaller; lines = fewer;
  }
  g.font = font;
  const lineH = Math.round(size * 1.25);
  const w = Math.min(box.w, Math.max(...lines.map((l) => g.measureText(l).width)) + pad * 2), h = lines.length * lineH + pad * 2;
  g.restore();
  return { lines, font, lineH, pad, x: box.x + box.w - w, y: box.y + box.h - h, w, h };
}

/** The tile data's credit on a soft plate so it reads over streets. Always drawn while tiles show. */
function paintAttribution(ctx: PaintOverContext, a: Attribution) {
  const { g, theme } = ctx;
  const c = theme.colors;
  const { x, y, w, h, lines, font, lineH, pad } = a;
  g.save();
  g.font = font;
  g.globalAlpha = 0.82;
  g.fillStyle = c.surface;
  g.fillRect(x, y, w, h);
  g.globalAlpha = 1;
  g.fillStyle = c.muted;
  g.textAlign = "left";
  g.textBaseline = "middle";
  lines.forEach((line, i) => g.fillText(line, x + pad, y + pad + lineH * (i + 0.5)));
  g.restore();
}

export const map: ComponentDef = {
  type: "map",
  category: "data",
  description: "Canvas map with pin markers, data-driven country choropleths and proportional bubble maps. For data maps, give items plus geographic and numeric field names; Canvas handles colors, sizing and legends.",
  props: {
    kind: { type: "enum", values: ["markers", "choropleth", "bubble"], default: "markers", description: "markers uses pin children; choropleth colors countries from dataset rows; bubble plots sized locations from dataset rows." },
    items: { type: "expression", description: "Data rows for kind=choropleth or kind=bubble, e.g. items=sales. Do not embed individual rows in map specs." },
    region: { type: "name", description: "Country-name column for choropleth, e.g. region=country." },
    value: { type: "name", description: "Numeric column used for country shading or proportional bubble area." },
    lat: { type: "name", description: "Latitude column for bubble maps." },
    lon: { type: "name", description: "Longitude column for bubble maps." },
    label: { type: "name", description: "Location-name column for bubble maps." },
    legend: { type: "boolean", description: "Show a Canvas legend; defaults on for choropleth and bubble, off for markers." },
    legendTitle: { type: "string", description: "Legend title, e.g. Revenue ($) or Project value." },
    highlight: { type: "string", description: "Comma-separated country names to tint, e.g. Japan,Brazil." },
    bind: { type: "state", description: "State name that receives the clicked country or marker label." },
    fit: { type: "enum", values: ["world", "pins"], default: "world", description: "Initial framing: whole world, or zoom to the current pin locations. Re-fits when the pins change." },
    cluster: { type: "boolean", default: false, description: "Group nearby pins into clickable counts. Zooming in separates them." },
    interactive: { type: "boolean", default: true, description: "Enable mouse-wheel zoom and drag pan." },
    controls: { type: "boolean", default: false, description: "Show Canvas zoom in, zoom out and reset controls. Opt in to preserve the original minimal map appearance." },
    route: { type: "boolean", default: false, description: "Join the pins with a line in the order they are written, for a trip or a delivery run." },
    basemap: { type: "enum", values: ["streets", "none"], default: "streets", description: "Where the app has street maps: streets draws roads and water under the pins and zooms to street level (fit=pins then frames places in one town); none keeps the plain map. Never write tile addresses." },
  },
  children: ["pin"],
  check(props) {
    if (props.kind === "choropleth") {
      return ["items", "region", "value"].filter((key) => !props[key]).map((key) => "choropleth map needs " + key + "=");
    }
    if (props.kind === "bubble") {
      return ["items", "lat", "lon", "label", "value"].filter((key) => !props[key]).map((key) => "bubble map needs " + key + "=");
    }
    return [];
  },
  picks: [
    { for: "places on a map", write: "map holding pin" },
  ],
  example: `state selected=""
map bind=selected fit=pins cluster=true controls=true
  pin "Phoenix" lat=33.4484 lon=-112.074 detail="Status: delayed | Contract: 120000" tone=bad size=8`,
  minWidth: () => 200,
  semantics(box, ctx) {
    const data = box.data as MapData | undefined;
    if (!data) return null;
    const name = ctx.textBefore() || "Map";
    const num = (v: number) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(v);
    // The places on it as a list, largest first for data maps, so the map
    // reads without seeing it.
    let places: string[];
    let summary: string;
    if (data.kind === "choropleth" && data.regions) {
      const rows = [...data.regions.values].sort((a, b) => b[1] - a[1]);
      places = rows.map(([region, v]) => `${region}: ${num(v)}`);
      summary = rows.length ? `${rows.length} countries shaded by value, from ${num(data.regions.min)} to ${num(data.regions.max)}. Highest: ${rows[0]![0]}.` : "No values to show.";
    } else if (data.kind === "bubble" && data.bubbles) {
      const rows = [...data.bubbles.points].sort((a, b) => b.value - a.value);
      places = rows.map((b) => `${b.label}: ${num(b.value)}`);
      summary = rows.length ? `${rows.length} places sized by value. Largest: ${rows[0]!.label}.` : "No values to show.";
    } else {
      places = data.pins.map((pin) => [pin.label, ...pin.detail.split("|").map((s) => s.trim())].filter(Boolean).join(", "));
      summary = `${data.pins.length} ${data.pins.length === 1 ? "place" : "places"} marked.`;
    }
    return {
      role: "figure",
      roleDescription: "map",
      name,
      description: summary,
      parts: places.length ? [{ detail: "places", role: "list", name: "Places" }, ...places.slice(0, 200).map((text, i) => ({ detail: `place:${i}`, within: "places", role: "listitem" as const, name: text }))] : undefined,
    };
  },
  layout(box, ctx) {
    const scale = box.w / WORLD.w;
    const p = ctx.props(box.node);
    const fit = p.oneOf("fit", ["world", "pins"] as const, "world");
    // The whole world keeps its own shape; a map framed on its pins is made taller where that shape would leave a strip (phones).
    const worldH = WORLD.h * scale;
    box.h = fit === "pins" ? Math.max(worldH, Math.min(box.w * 0.9, sizesOf(ctx.theme).mapMin)) : worldH;
    const pins: MapPinPoint[] = [];
    for (const node of ctx.visibleChildren(box.node)) {
      if (node.type !== "pin") continue;
      const p = ctx.props(node);
      const lat = p.num("lat", NaN), lon = p.num("lon", NaN);
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
        ctx.warn?.("pin on line " + node.line + ": latitude must be -90..90 and longitude -180..180");
        continue;
      }
      const [x, y] = project(lon, lat);
      pins.push({
        id: pins.length, node, label: p.text(), detail: p.str("detail"), x, y,
        tone: p.oneOf("tone", PIN_TONES, "ink"),
        size: Math.max(2, Math.min(18, p.num("size", 5))),
      });
    }
    const kind = p.oneOf("kind", ["markers", "choropleth", "bubble"] as const, "markers");
    const rows = kind !== "markers" ? p.expr("items") : undefined;
    if (kind !== "markers" && p.has("items") && !isList(rows)) {
      ctx.warn?.("map on line " + box.node.line + ": items is not a list; use a dataset such as items=sales");
    }
    let regions: RegionValues | undefined;
    let bubbles: BubbleValues | undefined;
    if (kind === "choropleth") {
      regions = regionValues(rows, p.str("region"), p.str("value"), COUNTRY_NAMES);
      if (regions.ignored) ctx.warn?.("map on line " + box.node.line + ": skipped " + regions.ignored + " invalid or unknown country rows" +
        (regions.unmatched.length ? " (" + regions.unmatched.join(", ") + ")" : ""));
    } else if (kind === "bubble") {
      bubbles = bubbleValues(rows, p.str("lat"), p.str("lon"), p.str("value"), p.str("label"));
      if (bubbles.ignored) ctx.warn?.("map on line " + box.node.line + ": skipped " + bubbles.ignored + " rows with invalid coordinates or negative/non-numeric values");
      for (const point of bubbles.points) {
        const [x, y] = project(point.lon, point.lat);
        const metric = p.str("legendTitle", "Value");
        pins.push({
          id: pins.length, node: box.node, label: point.label,
          detail: metric + ": " + formatMapValue(point.value), x, y,
          tone: "accent", size: bubbleRadius(point.value, bubbles.min, bubbles.max),
          value: point.value,
        });
      }
    }
    const basemap = !!ctx.basemap && kind !== "choropleth" && p.oneOf("basemap", ["streets", "none"] as const, "streets") === "streets";
    const maxZoom = basemap && ctx.basemap ? Math.max(MAX_ZOOM, viewZoomFor(ctx.basemap.maxZoom, box.w)) : MAX_ZOOM;
    const fitRange = basemap ? streetFit(box.w, maxZoom) : PLAIN_FIT;
    const key = kind + ":" + box.w + ":" + (basemap ? "streets:" : "") + pins.map((pin) => pin.x.toFixed(2) + "," + pin.y.toFixed(2) +
      "," + pin.size.toFixed(2) + "," + pin.label).join(";");
    let runtime = runtimes.get(box.node);
    if (!runtime) {
      runtime = { view: worldView(), fitMode: "world", fitKey: "", drag: null, spider: null };
      runtimes.set(box.node, runtime);
    }
    if (fit !== runtime.fitMode || (fit === "pins" && key !== runtime.fitKey)) {
      runtime.view = fit === "pins" ? fitPins(pins, box.w, box.h, WORLD.w, fitRange, worldH) : worldView();
    }
    if (runtime.fitKey !== key) runtime.spider = null;
    runtime.fitMode = fit;
    runtime.fitKey = key;
    runtime.view = constrain(runtime.view, box.w, box.h, maxZoom, worldH);
    const view = runtime.view;
    const visible = pins.map((pin) => ({
      index: pin.id, item: pin, x: pin.x * scale * view.zoom + view.dx, y: pin.y * scale * view.zoom + view.dy,
    })).filter((point) => point.x >= -32 && point.x <= box.w + 32 && point.y >= -32 && point.y <= box.h + 32);
    const groups = p.bool("cluster", false)
      ? clusterPoints(visible)
      : visible.map(({ item, x, y }) => ({ items: [item], x, y }));
    // Collision tests use the *actual drawn radii*, not the fixed clustering distance.
    const overlaps = kind === "bubble" ? overlappingGroups(visible.map(
      ({ x, y, item }) => ({ x, y, radius: item.size }),
    )).map((group) => group.map((i) => visible[i]!.index)) : [];
    const allCircles = pins.map((pin) => ({
      x: pin.x * scale * view.zoom + view.dx,
      y: pin.y * scale * view.zoom + view.dy,
      radius: pin.size,
    }));
    const expanded = runtime.spider;
    const sameIndices = (indices: readonly number[]) =>
      expanded && indices.length === expanded.indices.length && indices.every((id) => expanded.indices.includes(id));
    const active = expanded?.fingerprint === key && (
      overlaps.some(sameIndices) || groups.some((group) =>
        group.items.length > 1 && sameIndices(group.items.map((item) => item.id))));
    if (expanded && !active) runtime.spider = null;
    const spiderPoints = active && expanded ? spiderfy(expanded.indices, allCircles, box.w, box.h) : [];
    box.data = {
      scale, worldH, pins, groups, view, runtime, fit, controls: p.bool("controls", false), route: p.bool("route", false),
      kind, regions, bubbles, legend: p.bool("legend", kind !== "markers"),
      legendTitle: p.str("legendTitle", kind === "choropleth" ? "Country value" : "Location value"),
      fingerprint: key, overlaps, spiderPoints, basemap, maxZoom, fitRange, drawn: { tiles: 0, labels: [] },
    } satisfies MapData;
  },
  paint(box, ctx) {
    const p = ctx.props(box.node);
    const { g, theme } = ctx;
    const c = theme.colors;
    const visual = mapVisual(theme);
    const data = details(box);
    const { scale, view, regions } = data;
    const selected = p.raw("bind") ? p.bound() : null;
    const highlighted = new Set(list(p.str("highlight")));
    const hovered = ctx.hover?.node.id === box.node.id ? ctx.hover.detail : null;
    const session = data.basemap ? ctx.basemap : undefined;
    const palette = session ? basemapPalette(theme) : null;
    // Tiles carry their own sea; where none are drawn the map looks exactly as without a basemap.
    const ocean = visual.ocean;
    data.drawn = { tiles: 0, labels: [] };
    const clipRect = { x: box.x, y: box.y, w: box.w, h: box.h };
    // Tiles already here for the whole view: the bundled outlines would only be painted over.
    const covered = !!session && session.covers({ ...worldFrame(box, view), clip: clipRect });
    g.save();
    // Explicit ocean fill prevents transparent host canvases from changing
    // the perceived map contrast. The color always follows active theme.
    g.fillStyle = ocean;
    g.fillRect(box.x, box.y, box.w, box.h);
    g.beginPath();
    g.rect(box.x, box.y, box.w, box.h);
    g.clip();
    if (!covered) {
    g.translate(box.x + view.dx, box.y + view.dy);
    g.scale(scale * view.zoom, scale * view.zoom);
    g.lineJoin = "round";
    // Sparse geographic graticule provides context at world zoom, without tiles.
    if (view.zoom <= 12) {
      g.globalAlpha = visual.graticuleOpacity;
      g.strokeStyle = visual.graticule;
      g.lineWidth = 0.65 / (scale * view.zoom);
      g.stroke(graticule());
      g.globalAlpha = 1;
    }
    g.lineWidth = 0.65 / (scale * view.zoom);
    g.strokeStyle = visual.outline;
    for (const { name, path } of countryPaths()) {
      const value = regions?.values.get(name);
      const shade = value === undefined ? (regions ? visual.noData : c.land)
        : choroplethColor(theme, Math.pow(fraction(value, regions!.min, regions!.max), 0.86));
      g.fillStyle = name === selected ? c.accent :
        name === hovered ? c.landHover :
        highlighted.has(name) ? c.landHighlight : shade;
      g.fill(path);
      g.globalAlpha = visual.countryStrokeOpacity;
      g.stroke(path);
      g.globalAlpha = 1;
    }
    // Lakes and rivers in the ocean's color; smaller ones appear as you zoom in.
    g.fillStyle = ocean;
    for (const lake of lakes(view.zoom)) g.fill(lake);
    g.strokeStyle = ocean;
    g.lineCap = "round";
    g.lineWidth = 1.3 / (scale * view.zoom);
    for (const river of rivers(view.zoom)) g.stroke(river);
    // World-level maps remain uncluttered. At regional zoom, local US
    // geography is visible without street tiles or changing map behavior.
    if (view.zoom >= 4) {
      g.globalAlpha = visual.stateStrokeOpacity;
      g.strokeStyle = c.muted;
      g.lineWidth = 1 / (scale * view.zoom);
      for (const statePath of stateBoundaryPaths()) g.stroke(statePath);
      g.globalAlpha = 1;
    }
    }
    g.restore();
    if (session && palette) paintBasemap(box, g, session, data, palette);
    // The full map is hit-testable, including ocean, so drags start everywhere.
    ctx.addHit(box, { focusable: false });
  },
  paintOver(box, ctx) {
    const { g, theme } = ctx;
    const c = theme.colors;
    const visual = mapVisual(theme);
    const data = details(box);
    const selected = ctx.props(box.node).raw("bind") ? ctx.props(box.node).bound() : null;
    const hover = ctx.hover?.node.id === box.node.id ? ctx.hover.detail : null;
    const hoverId = typeof hover === "string" && /^@map:(bubble|spider):\d+$/.test(hover)
      ? Number(hover.split(":")[2]) : -1;
    const expanded = new Set(data.spiderPoints.map((p) => p.index));

    const markers = data.kind === "markers";
    const isOver = (pin: MapPinPoint) => hoverId === pin.id || (markers && hover === pin.label);
    const attribution = data.drawn.tiles > 0 && ctx.basemap
      ? attributionLayout(box, ctx, data.legend && data.kind === "bubble" && !!data.bubbles?.points.length) : null;

    // Every label is placed where it overlaps no other label, pin or control; one with no room is left off
    // (the pin still names itself on hover and in the map's list of places). Box-local coordinates.
    const taken: Rect[] = [];
    if (data.controls) taken.push({ x: box.w - 40, y: 4, w: 36, h: 105 });
    if (attribution) taken.push({ x: attribution.x - box.x, y: attribution.y - box.y, w: attribution.w, h: attribution.h });
    if (data.kind === "bubble" && data.legend && data.bubbles?.points.length && box.w >= 180) {
      taken.push({ x: 4, y: box.h - 105, w: Math.min(212, box.w - 12), h: 101 });
    }
    if (markers) taken.push({ x: 0, y: box.h - 30, w: 150, h: 30 });
    const candidates: LabelCircle[] = [];
    const addCandidate = (pin: MapPinPoint, x: number, y: number, spider: boolean) => {
      const priority = selected === pin.label ? 1000 : isOver(pin) ? 900 : spider ? 600 : pin.size;
      if (!markers) {
        candidates.push({ id: pin.id, x, y, radius: pin.size, text: pin.label, priority });
        return;
      }
      // A pin's label sits beside its head; its point is kept clear like the head.
      const m = marker(pin.size);
      candidates.push({ id: pin.id, x, y: y - m.lift, radius: m.r, text: pin.label, priority });
      taken.push({ x: x - m.r / 2, y: y - m.lift, w: m.r, h: m.lift });
    };
    for (const group of data.groups) {
      if (group.items.length > 1) {
        taken.push({ x: group.x - 22, y: group.y - 22, w: 44, h: 44 });
        continue;
      }
      const pin = group.items[0]!;
      if (!expanded.has(pin.id)) addCandidate(pin, group.x, group.y, false);
    }
    for (const point of data.spiderPoints) {
      const pin = data.pins[point.index];
      if (pin) addCandidate(pin, point.x, point.y, true);
    }
    g.save();
    g.font = ctx.font(600, 12);
    const labels = layoutBubbleLabels(candidates, box.w, box.h, (text) => g.measureText(text).width, taken);
    for (const placed of labels.values()) taken.push({ x: placed.x - 2, y: placed.y - 9, w: g.measureText(placed.text).width + 6, h: 18 });
    g.restore();
    for (const c of candidates) taken.push({ x: c.x - c.radius - 2, y: c.y - c.radius - 2, w: c.radius * 2 + 4, h: c.radius * 2 + 4 });

    const drawLabel = (pin: MapPinPoint) => {
      const placed = labels.get(pin.id);
      if (!placed) return;
      g.font = ctx.font(600, 12);
      g.textAlign = "left";
      g.textBaseline = "middle";
      g.lineJoin = "round";
      g.lineWidth = 3.5;
      g.strokeStyle = visual.labelHalo;
      g.strokeText(placed.text, box.x + placed.x, box.y + placed.y);
      g.fillStyle = visual.label;
      g.fillText(placed.text, box.x + placed.x, box.y + placed.y);
    };

    const drawMarker = (pin: MapPinPoint, x: number, y: number) => {
      const active = selected === pin.label;
      const over = isOver(pin);
      const m = marker(pin.size, active ? 2 : over ? 1 : 0);
      const alpha = ctx.appear(pin.node);
      g.save();
      // Where the point touches the ground: a soft shadow that anchors the pin to its place.
      g.beginPath();
      g.ellipse(x, y, m.r * 0.6, m.r * 0.24, 0, 0, Math.PI * 2);
      g.fillStyle = c.shadow;
      g.globalAlpha = alpha;
      g.fill();
      if (active) {
        g.beginPath();
        g.arc(x, y - m.lift, m.r + 4, 0, Math.PI * 2);
        g.lineWidth = 2.5;
        g.strokeStyle = c.focus;
        g.stroke();
      }
      traceMarker(g, x, y, m);
      g.shadowColor = c.shadow;
      g.shadowBlur = active || over ? 10 : 6;
      g.shadowOffsetY = 2;
      g.fillStyle = c[pin.tone];
      g.fill();
      g.shadowBlur = 0;
      g.shadowOffsetY = 0;
      g.lineJoin = "round";
      g.lineWidth = 1.5;
      g.strokeStyle = c.surface;
      g.stroke();
      g.beginPath();
      g.arc(x, y - m.lift, m.r * 0.38, 0, Math.PI * 2);
      g.fillStyle = c.surface;
      g.fill();
      g.restore();
      drawLabel(pin);
    };

    const drawPin = (pin: MapPinPoint, x: number, y: number) => {
      if (markers) return drawMarker(pin, x, y);
      const active = selected === pin.label;
      const over = isOver(pin);
      const alpha = ctx.appear(pin.node);
      // Soft accent halo establishes depth without changing the bubble's
      // actual hit radius, geographic location or encoded value.
      g.beginPath();
      g.arc(x, y, pin.size + (active || over ? 5.5 : 3), 0, Math.PI * 2);
      g.fillStyle = c.accent;
      g.globalAlpha = (active || over ? 0.24 : 0.11) * alpha;
      g.fill();
      g.globalAlpha = 1;
      if (active || over) {
        g.beginPath();
        g.arc(x, y, pin.size + 5, 0, Math.PI * 2);
        g.globalAlpha = 0.92 * alpha;
        g.lineWidth = active ? 2.5 : 2;
        g.strokeStyle = active ? c.focus : c.accent;
        g.stroke();
      }
      g.beginPath();
      g.arc(x, y, pin.size, 0, Math.PI * 2);
      g.globalAlpha = visual.bubbleOpacity * alpha;
      g.fillStyle = c[pin.tone];
      g.shadowColor = c.shadow;
      g.shadowBlur = active || over ? 10 : 4;
      g.shadowOffsetY = 1;
      g.fill();
      g.shadowBlur = 0;
      g.shadowOffsetY = 0;
      g.globalAlpha = alpha;
      g.lineWidth = 1.65;
      g.strokeStyle = visual.bubbleOutline;
      g.stroke();
      if (pin.size >= 8) {
        // A restrained top-left glint makes circles feel tactile in both modes.
        g.beginPath();
        g.arc(x - pin.size * 0.29, y - pin.size * 0.3, Math.min(3.5, pin.size * 0.19), 0, Math.PI * 2);
        g.fillStyle = c.ink;
        g.globalAlpha = (visual.dark ? 0.16 : 0.12) * alpha;
        g.fill();
      }
      g.globalAlpha = 1;
      drawLabel(pin);
    };

    g.save();
    g.beginPath();
    g.rect(box.x, box.y, box.w, box.h);
    g.clip();
    if (markers) paintContext(box, ctx, data, taken);
    for (const group of data.groups) {
      const x = box.x + group.x, y = box.y + group.y;
      if (group.items.length > 1) {
        const radius = 14 + Math.min(8, String(group.items.length).length * 2);
        g.beginPath();
        g.arc(x, y, radius + 3, 0, Math.PI * 2);
        g.fillStyle = c.accent;
        g.globalAlpha = 0.18;
        g.fill();
        g.globalAlpha = 1;
        g.beginPath();
        g.arc(x, y, radius, 0, Math.PI * 2);
        g.fillStyle = c.accent;
        g.fill();
        g.lineWidth = 1.8;
        g.strokeStyle = c.raised;
        g.stroke();
        g.fillStyle = c.onAccent;
        g.font = ctx.font(700, 12);
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(String(group.items.length), x, y);
        continue;
      }
      const pin = group.items[0]!;
      if (expanded.has(pin.id)) continue;
      drawPin(pin, x, y);
    }
    // Leaders show geographic origins; the exploded positions are only a view aid.
    if (data.spiderPoints.length) {
      g.save();
      g.strokeStyle = c.muted;
      g.globalAlpha = 0.65;
      g.lineWidth = 1.25;
      g.setLineDash([4, 3]);
      for (const point of data.spiderPoints) {
        g.beginPath();
        g.moveTo(box.x + point.sourceX, box.y + point.sourceY);
        g.lineTo(box.x + point.x, box.y + point.y);
        g.stroke();
      }
      g.restore();
      for (const point of data.spiderPoints) {
        const pin = data.pins[point.index];
        if (pin) drawPin(pin, box.x + point.x, box.y + point.y);
      }
    }
    if (data.controls) {
      g.save();
      g.shadowColor = c.shadow;
      g.shadowBlur = 9;
      g.shadowOffsetY = 2;
      g.beginPath();
      traceThemedRect(g, theme, box.x + box.w - 39, box.y + 4, 35, 106, 9);
      g.fillStyle = c.raised;
      g.fill();
      g.restore();
      g.beginPath();
      traceThemedRect(g, theme, box.x + box.w - 39, box.y + 4, 35, 106, 9);
      g.strokeStyle = c.line;
      g.globalAlpha = 0.7;
      g.lineWidth = 0.8;
      g.stroke();
      g.globalAlpha = 1;
      for (let i = 0; i < CONTROLS.length; i++) {
        const rect = controlRect(box, i);
        if (hover === CONTROLS[i]) {
          g.beginPath();
          traceThemedRect(g, theme, rect.x, rect.y, rect.w, rect.h, 6);
          g.fillStyle = c.landHighlight;
          g.fill();
        }
        g.fillStyle = c.ink;
        g.font = ctx.font(700, 16);
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(["+", "−", "⌂"][i]!, rect.x + rect.w / 2, rect.y + rect.h / 2 + 1);
      }
    }
    g.restore();
    if (data.legend) {
      if (data.kind === "choropleth" && data.regions?.values.size) {
        drawChoroplethLegend(g, box, theme, data.legendTitle, data.regions.min, data.regions.max);
      } else if (data.kind === "bubble" && data.bubbles?.points.length) {
        drawBubbleLegend(g, box, theme, data.legendTitle, data.bubbles.min, data.bubbles.max);
      }
    }
    if (attribution) paintAttribution(ctx, attribution);
    const pointer = ctx.pointer;
    if (typeof hover === "string" && pointer && !isControl(hover)) {
      let lines: string[];
      if (hover.startsWith("@map:cluster:")) {
        const group = data.groups[Number(hover.slice("@map:cluster:".length))];
        if (!group || group.items.length < 2) return;
        lines = [group.items.length + " locations",
          data.kind === "bubble" && data.view.zoom >= data.maxZoom ? "Click to separate" : "Click to zoom in"];
      } else {
        const pin = hoverId >= 0 ? data.pins[hoverId] : data.pins.find((item) => item.label === hover);
        const value = data.regions?.values.get(hover);
        lines = pin ? [pin.label, ...pin.detail.split("|").map((v) => v.trim()).filter(Boolean)] :
          value !== undefined ? [hover, data.legendTitle + ": " + formatMapValue(value)] : [hover];
        if (pin && data.kind === "bubble" && hover.startsWith("@map:bubble:")) {
          const overlapping = data.overlaps.find((group) => group.includes(pin.id));
          if (overlapping) lines.push("Click to separate " + overlapping.length + " bubbles");
        }
      }
      tooltip(g, lines.slice(0, 5), pointer.x, pointer.y, box, ctx.font(600, 12),
        ctx.font(400, 11), visual.tooltip, c.ink, visual.tooltipBorder, c.accent, c.shadow, theme);
    }
  },
  hitTest(box, x, y) {
    const data = details(box);
    if (data.controls) {
      for (let i = 0; i < CONTROLS.length; i++) {
        const r = controlRect(box, i);
        if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return { detail: CONTROLS[i] };
      }
    }
    // Expanded markers sit above the real locations and have independent hit targets.
    for (let i = data.spiderPoints.length - 1; i >= 0; i--) {
      const point = data.spiderPoints[i]!;
      const pin = data.pins[point.index]!;
      const dx = x - box.x - point.x, dy = y - box.y - point.y;
      if (dx * dx + dy * dy <= (pin.size + 4) ** 2) return { detail: "@map:spider:" + pin.id };
    }
    const expanded = new Set(data.spiderPoints.map((p) => p.index));
    for (let i = data.groups.length - 1; i >= 0; i--) {
      const group = data.groups[i]!;
      if (group.items.length === 1 && expanded.has(group.items[0]!.id)) continue;
      const dx = x - box.x - group.x, dy = y - box.y - group.y;
      const radius = group.items.length > 1 ? 20 : group.items[0]!.size + 4;
      const hit = group.items.length === 1 && data.kind === "markers"
        ? inside(x - box.x, y - box.y, markerRect(group.x, group.y, marker(group.items[0]!.size), 3))
        : dx * dx + dy * dy <= radius * radius;
      if (hit) {
        return { detail: group.items.length > 1 ? "@map:cluster:" + i :
          data.kind === "bubble" ? "@map:bubble:" + group.items[0]!.id : group.items[0]!.label };
      }
    }
    // Over streets, the country under the pointer isn't what anyone is pointing at.
    if (data.drawn.tiles > 0) return {};
    const scale = data.scale * data.view.zoom;
    const country = countryAt((x - box.x - data.view.dx) / scale, (y - box.y - data.view.dy) / scale);
    return country ? { detail: country } : {};
  },
  press(ctx) {
    activateMap(ctx);
  },
  wheel(ctx) {
    if (!ctx.props(ctx.target.node).bool("interactive", true)) return false;
    // A one-finger swipe is the page's scroll, not a zoom (pinching is the browser's, and the buttons zoom).
    if (ctx.touch) return false;
    const box = ctx.target.box;
    const data = details(box);
    const factor = Math.exp(-Math.max(-600, Math.min(600, ctx.deltaY)) * 0.0015);
    data.runtime.spider = null;
    data.runtime.view = zoomAt(data.runtime.view, factor, ctx.x - box.x, ctx.y - box.y, box.w, box.h, data.maxZoom, data.worldH);
    return true;
  },
  drag(ctx) {
    const box = ctx.target.box;
    const data = details(box);
    const runtime = data.runtime;
    const interactive = ctx.props(ctx.target.node).bool("interactive", true);
    if (ctx.phase === "start") {
      runtime.drag = { startX: ctx.x, startY: ctx.y, base: runtime.view, detail: ctx.target.detail, moved: false };
      return false;
    }
    const drag = runtime.drag;
    if (!drag) return false;
    if (ctx.phase === "move") {
      if (!interactive) return false;
      const dx = ctx.x - drag.startX, dy = ctx.y - drag.startY;
      if (!drag.moved && dx * dx + dy * dy <= 16) return false;
      drag.moved = true;
      runtime.spider = null;
      runtime.view = panBy(drag.base, dx, dy, box.w, box.h, data.maxZoom, data.worldH);
      return true;
    }
    runtime.drag = null;
    if (!drag.moved) {
      const changed = activateMap(ctx);
      return changed;
    }
    return true;
  },
  cursor: (target) => target.detail ? "pointer" : "grab",
};

export const pin: ComponentDef = {
  type: "pin",
  noBox: true,
  category: "data",
  description: "A labelled point on a Canvas map. The optional detail is shown in a multiline hover tooltip.",
  text: { description: "The place name shown next to the pin.", required: true },
  props: {
    lat: { type: "number", required: true, description: "Latitude in degrees (-90 to 90)." },
    lon: { type: "number", required: true, description: "Longitude in degrees (-180 to 180)." },
    detail: { type: "string", description: "Tooltip details; separate lines with |. Supports interpolated dataset expressions." },
    tone: { type: "enum", values: PIN_TONES, default: "ink", description: "Theme color: ink, accent, good, warn, bad or muted." },
    size: { type: "number", default: 5, description: "Marker radius in CSS pixels, clamped to 2..18. Supports expressions." },
  },
  parents: ["map"],
  example: `pin "Phoenix" lat=33.4484 lon=-112.074 tone=bad size=9 detail="Status: delayed | Value: 120000"`,
  // Read in its map's list of places (map describes its pins).
  semantics: () => false,
  layout(box) { box.h = 0; },
};

function tooltip(
  g: CanvasRenderingContext2D, lines: string[], px: number, py: number, box: Box,
  titleFont: string, bodyFont: string, background: string, foreground: string, border: string,
  accent: string, shadow: string, theme: Theme,
): void {
  if (!lines.length) return;
  g.save();
  const width = Math.min(box.w - 12, Math.max(110, ...lines.map((line, i) => {
    g.font = i === 0 ? titleFont : bodyFont;
    return g.measureText(line).width + 34;
  })));
  const height = 18 + lines.length * 19;
  const x = Math.max(box.x + 4, Math.min(px + 14, box.x + box.w - width - 4));
  const y = Math.max(box.y + 4, Math.min(py - height - 8, box.y + box.h - height - 4));
  g.shadowColor = shadow;
  g.shadowBlur = 13;
  g.shadowOffsetY = 3;
  g.beginPath();
  traceThemedRect(g, theme, x, y, width, height, 9);
  g.fillStyle = background;
  g.fill();
  g.shadowBlur = 0;
  g.shadowOffsetY = 0;
  g.lineWidth = 0.8;
  g.strokeStyle = border;
  g.stroke();
  g.beginPath();
  traceThemedRect(g, theme, x + 7, y + 9, 3, height - 18, 1.5);
  g.fillStyle = accent;
  g.fill();
  g.fillStyle = foreground;
  g.textAlign = "left";
  g.textBaseline = "middle";
  lines.forEach((line, i) => {
    g.font = i === 0 ? titleFont : bodyFont;
    g.globalAlpha = i === 0 ? 1 : 0.86;
    g.fillText(line, x + 19, y + 17 + i * 19, width - 29);
  });
  g.restore();
}

export const mapComponents = [map, pin];
