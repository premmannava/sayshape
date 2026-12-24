/**
 * The shapes a card or a picture can take by name (card format=business): a
 * width to height the engine keeps, and the widest it gets. Opt-in; without
 * format= nothing changes.
 */
import type { LayoutContext } from "../component";
import type { Box } from "../types";

export const FORMATS = {
  business: { ratio: 3.5 / 2, max: 420 },
  square: { ratio: 1, max: 560 },
  portrait: { ratio: 4 / 5, max: 520 },
  story: { ratio: 9 / 16, max: 400 },
  wide: { ratio: 16 / 9, max: 760 },
  page: { ratio: 8.5 / 11, max: 640 },
} as const;
export type FormatName = keyof typeof FORMATS;
export const FORMAT_NAMES = Object.keys(FORMATS) as FormatName[];

/** How much wider each try is, when the content is too tall for the shape. */
const WIDER = 1.12;

/**
 * Lays content out in a shape. Content too tall for it gets a wider (so
 * taller) one while there's room; with none left the box grows to hold it
 * rather than cut words. Room left over goes to spacers directly inside, or
 * evenly above and below.
 */
export function layoutInFormat(box: Box, ctx: LayoutContext, name: FormatName, fill: () => void): void {
  const { ratio, max } = FORMATS[name], room = box.w;
  box.w = Math.min(room, max);
  for (;;) {
    box.children = [];
    fill();
    if (box.h <= box.w / ratio + 0.5 || box.w >= room) break;
    box.w = Math.min(room, box.w * WIDER);
  }
  const spare = Math.floor(box.w / ratio - box.h);
  if (spare <= 0) return;
  box.h += spare;
  const spacers = box.children.filter((b) => b.node.type === "spacer");
  let down = spacers.length ? 0 : spare / 2;
  for (const b of box.children) {
    if (down) ctx.shift(b, 0, Math.round(down));
    if (b.node.type === "spacer") { b.h += spare / spacers.length; down += spare / spacers.length; }
  }
}
