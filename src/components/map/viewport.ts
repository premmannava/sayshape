/** Pure, dependency-free map viewport calculations in Canvas CSS pixels. */
export interface Viewport {
  zoom: number;
  dx: number;
  dy: number;
}

export interface Point { x: number; y: number }

/** The deepest zoom of the plain map: 128 times the world-fit view. */
export const MAX_ZOOM = 128;
/** With a street basemap, fit=pins frames pins at most this close (slippy zoom), and a single pin here. */
export const STREET_FIT_ZOOM = 16;
export const STREET_PIN_ZOOM = 15;

/** The view zoom (1 = the world fits the box) that shows a slippy-map zoom in a box this wide. */
export function viewZoomFor(slippyZoom: number, width: number): number {
  return width > 0 ? (256 * 2 ** slippyZoom) / width : 1;
}
export const worldView = (): Viewport => ({ zoom: 1, dx: 0, dy: 0 });
const finite = (value: number, fallback: number) => Number.isFinite(value) ? value : fallback;

/**
 * Keep the view on the world. `worldH` is how tall the world is at zoom 1
 * (the box's width fits the world across); a box taller than that, like a
 * pin map on a phone, can't zoom out past the world filling its height.
 */
export function constrain(view: Viewport, width: number, height: number, maxZoom = MAX_ZOOM, worldH = height): Viewport {
  const least = worldH > 0 ? Math.max(1, height / worldH) : 1;
  const zoom = Math.min(Math.max(maxZoom, least), Math.max(least, finite(view.zoom, 1)));
  // The projected world covers the view, and may be panned only where it is bigger than the box.
  const minX = width * (1 - zoom);
  const minY = height - worldH * zoom;
  return {
    zoom,
    dx: Math.min(0, Math.max(minX, finite(view.dx, 0))),
    dy: Math.min(0, Math.max(minY, finite(view.dy, 0))),
  };
}

export function zoomAt(view: Viewport, factor: number, x: number, y: number, width: number, height: number, maxZoom = MAX_ZOOM, worldH = height): Viewport {
  if (!Number.isFinite(factor) || factor <= 0) return view;
  const zoom = Math.min(maxZoom, Math.max(worldH > 0 ? height / worldH : 1, 1, view.zoom * factor));
  const ratio = zoom / view.zoom;
  // Keep the projected point underneath the pointer stationary.
  return constrain({
    zoom,
    dx: x - (x - view.dx) * ratio,
    dy: y - (y - view.dy) * ratio,
  }, width, height, maxZoom, worldH);
}

export function panBy(view: Viewport, dx: number, dy: number, width: number, height: number, maxZoom = MAX_ZOOM, worldH = height): Viewport {
  return constrain({ zoom: view.zoom, dx: view.dx + dx, dy: view.dy + dy }, width, height, maxZoom, worldH);
}

/** How close fit=pins may frame: the plain map's range, or with a street basemap down to street level. */
export interface FitRange {
  /** The closest a fit frames several pins. */
  maxZoom: number;
  /** The zoom for a single pin. */
  single: number;
  /** The smallest spread of pins a fit measures, in world units (1 is about 40 km): closer pins are framed as this far apart. */
  minSpan: number;
}
export const PLAIN_FIT: FitRange = { maxZoom: MAX_ZOOM, single: 8, minSpan: 1 };

/** The fit range with a street basemap in a box this wide: down to STREET_FIT_ZOOM, a lone pin at STREET_PIN_ZOOM. */
export function streetFit(width: number, maxZoom: number): FitRange {
  return { maxZoom: Math.min(maxZoom, viewZoomFor(STREET_FIT_ZOOM, width)), single: Math.min(maxZoom, viewZoomFor(STREET_PIN_ZOOM, width)), minSpan: 1e-6 };
}

/** Fit projected coordinates (world units, not pixels) with room for markers and labels. */
export function fitPins(points: readonly Point[], width: number, height: number, worldWidth: number, range: FitRange = PLAIN_FIT, worldH = height): Viewport {
  if (!points.length || width <= 0 || height <= 0 || worldWidth <= 0) return constrain(worldView(), width, height, MAX_ZOOM, worldH);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const { x, y } of points) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  const base = width / worldWidth;
  // Keep bubbles, their outlines and nearby labels inside the viewport.
  const padding = Math.min(112, Math.max(64, Math.min(width, height) * 0.38));
  // A single point should zoom to regional context, not a giant empty pixel.
  // The smaller fitted dimension limits zoom.
  const fittedZoom = points.length === 1 ? range.single : Math.min(
    range.maxZoom,
    Math.max(1, Math.min(
      (width - padding) / (Math.max(range.minSpan, maxX - minX) * base),
      (height - padding) / (Math.max(range.minSpan, maxY - minY) * base),
    )),
  );
  return constrain({
    zoom: fittedZoom,
    dx: width / 2 - ((minX + maxX) / 2) * base * fittedZoom,
    dy: height / 2 - ((minY + maxY) / 2) * base * fittedZoom,
  }, width, height, Math.max(MAX_ZOOM, range.maxZoom, range.single), worldH);
}
