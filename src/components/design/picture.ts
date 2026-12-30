/** Photos and logos on slides and designs: cropped, tinted and set on a patch by the engine, so any picture sits well. */
import type { PaintContext } from "../../component";
import { contrastRatio, luminance } from "../../contrast";
import type { LoadedImage } from "../../images";
import { fitRect } from "../media";
import { colorAt } from "../../glass-panel";
import type { Rect } from "../../types";
import type { Cover } from "./art";

/** A photo filling `r`, with a little of the cover's color through it, darkened from `words` down and, with `top`, along its top edge. */
export function paintPhoto(g: CanvasRenderingContext2D, image: LoadedImage, r: Rect, cover: Cover, tint: string, words: number | null, top: boolean): void {
  const f = fitRect(image.width, image.height, r.w, r.h, "cover");
  g.drawImage(image.source, f.sx, f.sy, f.sw, f.sh, r.x, r.y, r.w, r.h);
  g.save();
  g.globalCompositeOperation = "multiply";
  g.fillStyle = colorAt(tint, 0.12);
  g.fillRect(r.x, r.y, r.w, r.h);
  g.restore();
  if (words !== null) {
    const from = Math.max(r.y, words - r.h * 0.16), shade = g.createLinearGradient(0, from, 0, r.y + r.h);
    const at = Math.min(0.9, Math.max(0.02, (words - from) / Math.max(1, r.y + r.h - from)));
    shade.addColorStop(0, colorAt(cover.deep, from === r.y ? 0.4 : 0));
    shade.addColorStop(at, colorAt(cover.deep, 0.52));
    shade.addColorStop(Math.min(0.98, at + (1 - at) * 0.6), colorAt(cover.deep, 0.84));
    shade.addColorStop(1, colorAt(cover.deep, 0.92));
    g.fillStyle = shade;
    g.fillRect(r.x, from, r.w, r.y + r.h - from);
  }
  if (top) {
    const shade = g.createLinearGradient(0, r.y, 0, r.y + r.h * 0.26);
    shade.addColorStop(0, colorAt(cover.deep, 0.62));
    shade.addColorStop(1, colorAt(cover.deep, 0));
    g.fillStyle = shade;
    g.fillRect(r.x, r.y, r.w, r.h * 0.26);
  }
}

/** What a logo looks like: how light it is, and whether it brings its own background. */
interface LogoLook { lum: number; solid: boolean }
const looks = new WeakMap<object, LogoLook | null>();

function lookOf(image: LoadedImage): LogoLook | null {
  const key = image.source as object, known = looks.get(key);
  if (known !== undefined) return known;
  let out: LogoLook | null = null;
  try {
    const n = 32;
    const canvas = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(n, n) : Object.assign(document.createElement("canvas"), { width: n, height: n });
    const g = canvas.getContext("2d") as CanvasRenderingContext2D;
    g.drawImage(image.source, 0, 0, n, n);
    // Throws for a picture from another site that didn't allow reading: then it's treated as unknown.
    const px = g.getImageData(0, 0, n, n).data;
    let sum = 0, count = 0;
    for (let i = 0; i < px.length; i += 4) {
      if (px[i + 3]! < 128) continue;
      sum += luminance(px[i]!, px[i + 1]!, px[i + 2]!);
      count++;
    }
    const corner = (cx: number, cy: number) => px[(cy * n + cx) * 4 + 3]! > 200;
    if (count) out = { lum: sum / count, solid: corner(0, 0) && corner(n - 1, 0) && corner(0, n - 1) && corner(n - 1, n - 1) };
  } catch { /* unknown */ }
  looks.set(key, out);
  return out;
}

/** Where a logo goes: its box's corner nearest the edge of the piece, and the most room it may take. */
export interface LogoSlot { x: number; y: number; h: number; maxW: number; right?: boolean; bottom?: boolean; center?: boolean }

/** Draws a logo in its slot. Where it wouldn't show against `behind` (null: a photo), it goes on a small patch. */
export function paintLogo(ctx: PaintContext, image: LoadedImage, slot: LogoSlot, behind: string | null): number {
  const { g } = ctx, k = Math.min(slot.h / image.height, slot.maxW / image.width);
  const look = lookOf(image), grey = look ? Math.round(255 * Math.pow(look.lum, 1 / 2.2)) : 0;
  const solid = !!look?.solid;
  const lost = !look || behind === null || (contrastRatio(`rgb(${grey}, ${grey}, ${grey})`, behind) ?? 1) < 3;
  const pad = !solid && lost ? slot.h * 0.2 : 0, scale = pad ? k * 0.82 : k;
  const w = image.width * scale, h = image.height * scale, fullW = w + pad * 2, fullH = h + pad * 2;
  const x = slot.right ? slot.x - fullW : slot.center ? slot.x - fullW / 2 : slot.x, y = slot.bottom ? slot.y - fullH : slot.y;
  if (pad) {
    ctx.roundRect(x, y, fullW, fullH, slot.h * 0.18);
    g.fillStyle = look && look.lum > 0.6 ? "#16161A" : "#FFFFFF";
    g.fill();
  }
  g.save();
  if (solid) { ctx.roundRect(x, y, w, h, slot.h * 0.12); g.clip(); }
  g.drawImage(image.source, x + pad, y + pad, w, h);
  g.restore();
  return fullW;
}
