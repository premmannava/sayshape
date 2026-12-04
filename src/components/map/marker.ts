/**
 * The shape of a marker pin: a round head held above the place by a point
 * that touches it, so the place itself stays visible under the pin. Sizes
 * are CSS pixels; the pin's size= sets the head (size + 3).
 */
export interface Marker {
  /** The head's radius. */
  r: number;
  /** From the point up to the head's center. */
  lift: number;
}
interface Rect { x: number; y: number; w: number; h: number }

/** A pin of this size, `grow` px larger (hovered or picked). */
export function marker(size: number, grow = 0): Marker {
  const r = size + 3 + grow;
  return { r, lift: r * 2.1 };
}

/** The pin's outline, its point at (x, y): straight sides from the point to where they meet the head, then round over the top. */
export function traceMarker(g: CanvasRenderingContext2D, x: number, y: number, m: Marker): void {
  const side = Math.acos(m.r / m.lift);
  g.beginPath();
  g.moveTo(x, y);
  g.arc(x, y - m.lift, m.r, Math.PI / 2 + side, Math.PI / 2 - side);
  g.closePath();
}

/** Everything the pin covers, `pad` px wider: for pressing it and for keeping labels and names off it. */
export function markerRect(x: number, y: number, m: Marker, pad = 0): Rect {
  return { x: x - m.r - pad, y: y - m.lift - m.r - pad, w: (m.r + pad) * 2, h: m.lift + m.r + pad * 2 };
}
