/**
 * A small QR encoder (ISO/IEC 18004): UTF-8 bytes, error correction M (about
 * 15% of the code can be damaged), versions 1 to 10, so up to 213 bytes.
 */

/** Per version (from 1): error correction words per block, then [blocks, data words] groups. Level M. */
const BLOCKS: ReadonlyArray<readonly [number, ...Array<readonly [number, number]>]> = [
  [10, [1, 16]], [16, [1, 28]], [26, [1, 44]], [18, [2, 32]], [24, [2, 43]],
  [16, [4, 27]], [18, [4, 31]], [22, [2, 38], [2, 39]], [22, [3, 36], [2, 37]], [26, [4, 43], [1, 44]],
];
const ALIGN: ReadonlyArray<readonly number[]> = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = EXP[i + 255] = x; LOG[x] = i; x = (x << 1) ^ (x & 128 ? 0x11d : 0); }
const mul = (a: number, b: number) => (a && b ? EXP[LOG[a]! + LOG[b]!]! : 0);

/** Reed-Solomon error correction words for one block. */
function correction(data: readonly number[], n: number): number[] {
  let gen = [1];
  for (let i = 0; i < n; i++) {
    const next = new Array<number>(gen.length + 1).fill(0);
    gen.forEach((g, j) => { next[j]! ^= g; next[j + 1]! ^= mul(g, EXP[i]!); });
    gen = next;
  }
  const rest = [...data, ...new Array<number>(n).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const k = rest[i]!;
    if (k) gen.forEach((g, j) => { rest[i + j]! ^= mul(g, k); });
  }
  return rest.slice(data.length);
}

const MASKS: ReadonlyArray<(r: number, c: number) => boolean> = [
  (r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (_r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0, (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

/** The remainder of value (already shifted) by a generator, for format and version bits. */
function bch(value: number, gen: number, bits: number): number {
  let v = value << bits;
  for (let top = 31 - Math.clz32(gen), n = 31 - Math.clz32(v); v && n >= top; n = 31 - Math.clz32(v)) v ^= gen << (n - top);
  return v;
}

const known = new Map<string, boolean[][] | null>();

/** The code's modules, true for dark, without its quiet zone; null for no text or text too long. */
export function qrModules(text: string): boolean[][] | null {
  if (known.has(text)) return known.get(text)!;
  if (known.size > 50) known.clear();
  const out = encode(text);
  known.set(text, out);
  return out;
}

function encode(text: string): boolean[][] | null {
  const bytes = [...new TextEncoder().encode(text)];
  if (!bytes.length) return null;
  const sizes = BLOCKS.map(([, ...groups]) => groups.reduce((t, [n, k]) => t + n * k, 0));
  const v = sizes.findIndex((s, i) => bytes.length + (i < 9 ? 2 : 3) <= s) + 1;
  if (!v) return null;
  // The bits: byte mode, the length, the bytes, an end mark, then padding.
  let bits = "0100" + bytes.length.toString(2).padStart(v < 10 ? 8 : 16, "0") + bytes.map((b) => b.toString(2).padStart(8, "0")).join("");
  const total = sizes[v - 1]!;
  bits += "0".repeat(Math.min(4, total * 8 - bits.length));
  bits += "0".repeat((8 - (bits.length % 8)) % 8);
  const words = bits.match(/.{8}/g)!.map((b) => parseInt(b, 2));
  for (let i = 0; words.length < total; i++) words.push(i % 2 ? 0x11 : 0xec);
  // Blocks, each with its correction words, then interleaved.
  const [ecLen, ...groups] = BLOCKS[v - 1]!;
  const data: number[][] = [];
  let at = 0;
  for (const [n, k] of groups) for (let i = 0; i < n; i++) { data.push(words.slice(at, at + k)); at += k; }
  const ec = data.map((d) => correction(d, ecLen));
  const mixed: number[] = [];
  for (let i = 0; i < Math.max(...data.map((d) => d.length)); i++) for (const d of data) if (i < d.length) mixed.push(d[i]!);
  for (let i = 0; i < ecLen; i++) for (const e of ec) mixed.push(e[i]!);

  const size = 17 + v * 4;
  const grid: Array<Array<boolean | null>> = Array.from({ length: size }, () => new Array<boolean | null>(size).fill(null));
  const set = (r: number, c: number, on: boolean) => { if (r >= 0 && c >= 0 && r < size && c < size) grid[r]![c] = on; };
  for (const [r0, c0] of [[0, 0], [0, size - 7], [size - 7, 0]] as const) {
    for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) {
      const ring = Math.max(Math.abs(r - 3), Math.abs(c - 3));
      set(r0 + r, c0 + c, ring !== 2 && ring !== 4);
    }
  }
  const places = ALIGN[v - 1]!, last = places.length - 1;
  places.forEach((r0, i) => places.forEach((c0, j) => {
    if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
    for (let r = -2; r <= 2; r++) for (let c = -2; c <= 2; c++) set(r0 + r, c0 + c, Math.max(Math.abs(r), Math.abs(c)) !== 1);
  }));
  for (let i = 8; i < size - 8; i++) { if (grid[6]![i] === null) set(6, i, i % 2 === 0); if (grid[i]![6] === null) set(i, 6, i % 2 === 0); }
  set(size - 8, 8, true);
  /** Which mask was used (level M is 00), written twice; and from version 7, the version. */
  const info = (g: Array<Array<boolean | null>>, mask: number) => {
    const f = ((mask << 10) | bch(mask, 0x537, 10)) ^ 0x5412;
    for (let i = 0; i < 15; i++) {
      const on = ((f >> i) & 1) === 1;
      const r = i < 6 ? i : i < 8 ? i + 1 : size - 15 + i;
      g[r]![8] = on;
      const c = i < 8 ? size - 1 - i : i === 8 ? 7 : 14 - i;
      g[8]![c] = on;
    }
    g[size - 8]![8] = true;
    if (v < 7) return;
    const ver = (v << 12) | bch(v, 0x1f25, 12);
    for (let i = 0; i < 18; i++) {
      const on = ((ver >> i) & 1) === 1, a = Math.floor(i / 3), b = size - 11 + (i % 3);
      g[a]![b] = on; g[b]![a] = on;
    }
  };
  info(grid, 0);
  // The data, in two-module columns from the right, up then down.
  const cells: Array<[number, number]> = [];
  for (let right = size - 1, up = true; right > 0; right -= 2, up = !up) {
    if (right === 6) right = 5;
    for (let i = 0; i < size; i++) for (const c of [right, right - 1]) {
      const r = up ? size - 1 - i : i;
      if (grid[r]![c] === null) cells.push([r, c]);
    }
  }
  let best: boolean[][] | null = null, least = Infinity;
  MASKS.forEach((mask, m) => {
    const g = grid.map((row) => [...row]);
    cells.forEach(([r, c], i) => { g[r]![c] = (((mixed[i >> 3] ?? 0) >> (7 - (i % 8))) & 1) === 1 !== mask(r, c); });
    info(g, m);
    const done = g as boolean[][], score = penalty(done);
    if (score < least) { least = score; best = done; }
  });
  return best;
}

/** How hard a masked code is to scan (the standard's four rules): lower is better. */
function penalty(g: boolean[][]): number {
  const n = g.length;
  let score = 0, dark = 0;
  const lines = [...g, ...g.map((_, c) => g.map((row) => row[c]!))];
  for (const line of lines) {
    for (let i = 0; i < n;) { let j = i; while (j < n && line[j] === line[i]) j++; if (j - i >= 5) score += j - i - 2; i = j; }
    const s = line.map((b) => (b ? "1" : "0")).join("");
    for (let i = 0; i + 11 <= n; i++) { const part = s.slice(i, i + 11); if (part === "10111010000" || part === "00001011101") score += 40; }
  }
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (g[r]![c]) dark++;
    if (r < n - 1 && c < n - 1 && g[r]![c] === g[r]![c + 1] && g[r]![c] === g[r + 1]![c] && g[r]![c] === g[r + 1]![c + 1]) score += 3;
  }
  return score + Math.floor(Math.abs((dark * 20) / (n * n) - 10)) * 10;
}
