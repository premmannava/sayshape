/**
 * Which earlier block each block in the new document is, by index, or null for
 * a new one. Blocks with the same text come first, wherever they moved to;
 * then the one being edited is known by its place.
 */
export function matchBlocks(before: readonly string[], after: readonly string[]): (number | null)[] {
  const free = new Set(before.keys());
  const take = (i: number) => (i >= 0 && free.delete(i) ? i : null);
  const same = after.map((spec) => take(before.findIndex((b, i) => free.has(i) && b === spec)));
  return same.map((found, i) => found ?? take(free.has(i) ? i : -1));
}
