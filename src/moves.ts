/**
 * Lists whose rows move to their new places instead of jumping there, when
 * one is added, removed, sorted or filtered. After each layout the places
 * are compared with the last one's: if an each shows other items, or the
 * same ones in another order, everything that changed place glides there.
 *
 * An item is known by its key=, or without one by being the same record in
 * state, so a list needs nothing extra to move well. Motion changes only the
 * drawing: boxes, hit regions and what a screen reader finds are where
 * layout put them from the start.
 */
import { itemOf } from "./each";
import { easeOut } from "./ghost";
import type { Box } from "./types";

/** How long a row takes to reach its new place. */
export const MOVE_MS = 260;
/** Past this many boxes a change is shown at once: comparing them all would cost more than the motion is worth. */
export const MAX_MOVING = 3000;

interface Place { x: number; y: number; h: number }
type Token = unknown;

/** Where everything was in one layout: elements by id, and each list's items by what they are. */
interface Snapshot { places: Map<string, Place>; lists: Map<string, Map<Token, Map<string, { id: string; place: Place }>>> }

/** What one box is doing: how far it starts from its place, how much taller its container was, and whether it's new. */
interface Move { dx: number; dy: number; dh: number; fresh: boolean; at: number }

export interface MovePose { dx: number; dy: number; dh: number; alpha: number }

/** Every box's place inside its parent. Inside a copy only the copy itself counts (and items of lists in it): the rest goes with it. */
function snapshot(roots: readonly Box[]): Snapshot | null {
  const s: Snapshot = { places: new Map(), lists: new Map() };
  let seen = 0;
  const walk = (b: Box, parent: Box | null, inCopy: boolean) => {
    if (++seen > MAX_MOVING) return;
    const item = itemOf(b.node);
    const place = { x: b.x - (parent?.x ?? b.x), y: b.y - (parent?.y ?? b.y), h: b.h };
    if (item) {
      let list = s.lists.get(item.list);
      if (!list) s.lists.set(item.list, (list = new Map()));
      let parts = list.get(item.token);
      if (!parts) list.set(item.token, (parts = new Map()));
      parts.set(item.part, { id: b.node.id, place });
    } else if (!inCopy) s.places.set(b.node.id, place);
    for (const k of b.children) walk(k, b, inCopy || !!item);
  };
  for (const r of roots) walk(r, null, false);
  return seen > MAX_MOVING ? null : s;
}

export class ListMoves {
  private last: Snapshot | null = null;
  /** The spec the last layout showed, and its width: a new one of either starts over, with nothing moving. */
  private of: { spec: unknown; width: number } | null = null;
  private moves = new Map<string, Move>();

  /** Compare a layout with the one before. True when something starts to move. */
  laidOut(roots: readonly Box[], spec: unknown, width: number, now: number, motion: boolean): boolean {
    const sameScreen = this.of !== null && this.of.spec === spec && this.of.width === width;
    const was = sameScreen ? this.last : null;
    const next = motion ? snapshot(roots) : null;
    this.last = next;
    this.of = { spec, width };
    if (!was || !next) { this.moves.clear(); return false; }

    // Each list shown in both layouts: which item was which, and whether they changed places.
    let changed = false;
    const pairs: Array<{ id: string; now: Place; before: { id: string; place: Place } | null }> = [];
    for (const [name, items] of next.lists) {
      const old = was.lists.get(name);
      if (!old) continue;
      const added = [...items.keys()].filter((t) => !old.has(t)), gone = [...old.keys()].filter((t) => !items.has(t));
      // As many new as gone: the same items, edited (a ticked task is a new record), so they're matched in order.
      const same = new Map<Token, Token>(added.length === gone.length ? added.map((t, i) => [t, gone[i]!]) : []);
      const order = [...old.keys()];
      let i = 0;
      for (const [token, parts] of items) {
        const from = old.has(token) ? token : same.get(token);
        if (from === undefined || order[i] !== from) changed = true;
        i++;
        for (const [part, p] of parts) pairs.push({ id: p.id, now: p.place, before: from === undefined ? null : old.get(from)?.get(part) ?? null });
      }
      if (i !== order.length) changed = true;
    }
    if (!changed) return false;
    for (const [id, p] of next.places) {
      const b = was.places.get(id);
      if (b) pairs.push({ id, now: p, before: { id, place: b } });
    }

    const started = new Map<string, Move>();
    for (const { id, now: p, before } of pairs) {
      if (!before) { started.set(id, { dx: 0, dy: 0, dh: 0, fresh: true, at: now }); continue; }
      // One already on its way turns round from where it is.
      const on = this.moves.has(before.id) ? this.poseOf(this.moves.get(before.id)!, now) : { dx: 0, dy: 0, dh: 0 };
      const m = { dx: before.place.x + on.dx - p.x, dy: before.place.y + on.dy - p.y, dh: before.place.h + on.dh - p.h };
      if (Math.abs(m.dx) + Math.abs(m.dy) + Math.abs(m.dh) > 0.5) started.set(id, { ...m, fresh: false, at: now });
    }
    this.moves = started;
    return started.size > 0;
  }

  /** Whether anything is still on its way. Forgets the moves once they're over. */
  moving(now: number): boolean {
    for (const m of this.moves.values()) if (now - m.at < MOVE_MS) return true;
    this.moves.clear();
    return false;
  }

  /** Where an element is drawn now, from its place, or null when it's there. */
  pose(id: string, now: number): MovePose | null {
    const m = this.moves.get(id);
    if (!m || now - m.at >= MOVE_MS) return null;
    return this.poseOf(m, now);
  }

  private poseOf(m: Move, now: number): MovePose {
    const e = easeOut(Math.max(0, Math.min(1, (now - m.at) / MOVE_MS))), left = 1 - e;
    return { dx: m.dx * left, dy: m.dy * left, dh: m.dh * left, alpha: m.fresh ? e : 1 };
  }
}
