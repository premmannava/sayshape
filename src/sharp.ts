/**
 * Sharp when zoomed in. Pinching a page stretches the canvas's pixels, so what
 * was crisp turns soft. While the page is zoomed the part in sight is drawn
 * again at the zoomed size, on a second canvas laid exactly over the first.
 * Only that part: a whole long page at twice the size is past what phones let
 * a canvas hold.
 *
 * It takes no pointer events and is hidden from screen readers. It works where
 * the page can tell it's zoomed; in a frame (a chat app) the browser doesn't say.
 */
import type { Rect } from "./types";

export const SHARP_MARK = "data-sayshape-sharp";
/** Zoomed less than this, the canvas's own pixels are enough. */
const ZOOM_FROM = 1.05;
/** How much past what's in sight is drawn too, so a small move of the finger stays sharp. */
const MARGIN = 0.15;
/** The most pixels the second canvas holds. */
const MAX_PIXELS = 8_000_000;
/** How long the page must hold still before it's drawn again. */
const SETTLE_MS = 120;

/** What's drawn again: a part of the canvas (its own CSS pixels), and how many pixels each of those gets. */
export interface SharpPart { rect: Rect; scale: number }

/**
 * The part to draw sharply, or null when the page isn't zoomed or none of the
 * canvas is in sight. `seen` is what's in sight, in the canvas's CSS pixels.
 * Its edges fall between the first canvas's own pixels (`dpr` to each CSS
 * pixel), so the part can be cleared there without leaving a line.
 */
export function sharpPart(seen: Rect, size: { width: number; height: number }, dpr: number, zoom: number): SharpPart | null {
  if (!(zoom >= ZOOM_FROM) || !(dpr > 0)) return null;
  const mx = seen.w * MARGIN, my = seen.h * MARGIN;
  const x = Math.floor(Math.max(0, seen.x - mx) * dpr) / dpr, y = Math.floor(Math.max(0, seen.y - my) * dpr) / dpr;
  const r = Math.ceil(Math.min(size.width, seen.x + seen.w + mx) * dpr) / dpr, b = Math.ceil(Math.min(size.height, seen.y + seen.h + my) * dpr) / dpr;
  const w = r - x, h = b - y;
  if (w < 1 || h < 1 || seen.x >= size.width || seen.y >= size.height || seen.x + seen.w <= 0 || seen.y + seen.h <= 0) return null;
  return { rect: { x, y, w, h }, scale: Math.min(dpr * zoom, Math.sqrt(MAX_PIXELS / (w * h))) };
}

/** Whether what's drawn still covers what's in sight, as sharply as it needs. */
function covers(p: SharpPart, seen: Rect, size: { width: number; height: number }, need: SharpPart): boolean {
  const e = 0.5, r = p.rect;
  return Math.abs(p.scale - need.scale) < need.scale * 0.03
    && r.x <= Math.max(0, seen.x) + e && r.y <= Math.max(0, seen.y) + e
    && r.x + r.w >= Math.min(size.width, seen.x + seen.w) - e && r.y + r.h >= Math.min(size.height, seen.y + seen.h) - e;
}

/** Follows the page's zoom for one canvas and holds the second one. */
export class SharpView {
  private part: SharpPart | null = null;
  private over: HTMLCanvasElement | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly stop: () => void;

  /** `size` is the canvas's own size and pixels; `changed` asks for a paint. */
  constructor(private readonly canvas: HTMLCanvasElement, private readonly size: () => { width: number; height: number; dpr: number }, private readonly changed: () => void) {
    const vv = window.visualViewport;
    const later = () => {
      if (!this.part && !((vv?.scale ?? 1) >= ZOOM_FROM)) return;
      if (this.timer !== null) clearTimeout(this.timer);
      this.timer = setTimeout(() => { this.timer = null; this.look(); }, SETTLE_MS);
    };
    vv?.addEventListener("resize", later);
    vv?.addEventListener("scroll", later);
    document.addEventListener("scroll", later, { capture: true, passive: true });
    this.stop = () => {
      vv?.removeEventListener("resize", later);
      vv?.removeEventListener("scroll", later);
      document.removeEventListener("scroll", later, { capture: true });
      if (this.timer !== null) clearTimeout(this.timer);
    };
  }

  /** What to draw now, if anything. */
  get active(): boolean { return this.part !== null; }

  /** What's in sight of the canvas, in its own CSS pixels (a host may have scaled it). */
  private seen(): Rect | null {
    const vv = window.visualViewport, { width } = this.size();
    const box = this.canvas.getBoundingClientRect(), k = box.width / Math.max(1, width);
    if (!vv || !(k > 0)) return null;
    return { x: (vv.offsetLeft - box.left) / k, y: (vv.offsetTop - box.top) / k, w: vv.width / k, h: vv.height / k };
  }

  private look(): void {
    const size = this.size(), seen = this.canvas.isConnected ? this.seen() : null;
    const need = seen && sharpPart(seen, size, size.dpr, window.visualViewport?.scale ?? 1);
    if (!need ? !this.part : this.part && covers(this.part, seen!, size, need)) return;
    this.part = need || null;
    if (!need) this.hide();
    this.changed();
  }

  /**
   * After the canvas is painted: the second one, sized and placed, and the part
   * to draw on it; null when the page isn't zoomed. The caller clears that part
   * of the first canvas, so soft edges don't show round the sharp words.
   */
  begin(): { g: CanvasRenderingContext2D; part: SharpPart } | null {
    if (!this.part) return null;
    // The interface may have grown or shrunk since the page last moved.
    const size = this.size(), r = this.part.rect;
    if (r.x + r.w > size.width + 1 || r.y + r.h > size.height + 1) {
      const seen = this.seen();
      this.part = seen && sharpPart(seen, size, size.dpr, window.visualViewport?.scale ?? 1);
      if (!this.part) { this.hide(); return null; }
    }
    const { rect, scale } = this.part;
    const over = (this.over ??= document.createElement("canvas")), g = over.getContext("2d");
    if (!g) return null;
    if (over.parentNode !== this.canvas.parentNode || this.canvas.nextSibling !== over) this.canvas.insertAdjacentElement("afterend", over);
    over.setAttribute(SHARP_MARK, "");
    over.setAttribute("aria-hidden", "true");
    const w = Math.max(1, Math.round(rect.w * scale)), h = Math.max(1, Math.round(rect.h * scale));
    if (over.width !== w) over.width = w;
    if (over.height !== h) over.height = h;
    Object.assign(over.style, {
      position: "absolute", left: `${this.canvas.offsetLeft + this.canvas.clientLeft + rect.x}px`, top: `${this.canvas.offsetTop + this.canvas.clientTop + rect.y}px`,
      width: `${rect.w}px`, height: `${rect.h}px`, maxWidth: "none", maxHeight: "none", margin: "0", padding: "0", border: "0", background: "none", pointerEvents: "none", display: "block",
    } as Partial<CSSStyleDeclaration>);
    return { g, part: this.part };
  }

  /** Take the second canvas away and let its pixels go. */
  private hide(): void {
    if (!this.over) return;
    this.over.remove();
    this.over.width = this.over.height = 0;
    this.over = null;
  }

  destroy(): void {
    this.stop();
    this.part = null;
    this.hide();
  }
}
