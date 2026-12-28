/**
 * One view taking another's place: a screen sliding in as the last one leaves,
 * and a tab's content easing in from the side of the tab that was pressed.
 * Drawing only: boxes, hit regions and the accessibility tree are final at once.
 */
import { easeOut } from "./ghost";
import type { ScratchCanvas } from "./glass";
import type { Rect } from "./types";

/** How long a screen takes to slide in. */
export const SCREEN_MS = 340;
/** How far past a screen's box its cards' shadows may reach. */
export const SCREEN_SHADOW = 8;
/** How long a tab's content takes to ease in, and how far it moves. */
export const SWAP_MS = 220, SWAP_SHIFT = 14;
/** On anything wider than a phone a whole screen's width is too far to throw a page: it moves this much, and fades. */
export const WIDE_SHIFT = 48;

/** The last screen, as it was drawn, on its way out. `dir` 1 is forward (it leaves to the left), -1 is back. */
export interface LeavingScreen { picture: ScratchCanvas; rect: Rect; dir: 1 | -1; at: number | null }

/** Where the arriving and leaving screens are, for one frame. */
export function screenPose(p: number, dir: 1 | -1, width: number, phone: boolean): { inDx: number; inAlpha: number; outDx: number; outAlpha: number } {
  const e = easeOut(Math.max(0, Math.min(1, p)));
  // On a phone they're side by side, edge to edge, so their words never cross.
  if (phone) return { inDx: dir * width * (1 - e), inAlpha: 1, outDx: -dir * width * e, outAlpha: 1 - e * 0.6 };
  // Wider: the old one is gone before the new one shows.
  return { inDx: dir * WIDE_SHIFT * (1 - e), inAlpha: Math.max(0, (e - 0.35) / 0.65), outDx: -dir * WIDE_SHIFT * e, outAlpha: Math.max(0, 1 - e / 0.35) };
}

/** Which of an element's children is showing, and since when: the one before it leaves at once. */
export class Swaps {
  private shown = new Map<string, { id: string; index: number; dir: number; at: number }>();

  pose(owner: string, now: { id: string; index: number }, t: number, on: boolean): { dx: number; alpha: number } | null {
    const was = this.shown.get(owner);
    if (!was || !on) { this.shown.set(owner, { ...now, dir: 0, at: 0 }); return null; }
    if (was.id !== now.id) this.shown.set(owner, { ...now, dir: Math.sign(now.index - was.index), at: t });
    const s = this.shown.get(owner)!;
    const p = s.dir ? (t - s.at) / SWAP_MS : 1;
    if (p >= 1) return null;
    const e = easeOut(Math.max(0, p));
    return { dx: s.dir * SWAP_SHIFT * (1 - e), alpha: e };
  }
}
