/**
 * kind=map: the named countries colored on a world map. Up to eight are
 * numbered, with a list under the map; more are colored by amount, with a key
 * and the top five. When they all lie close together the map moves in on them.
 */
import { fitLines } from "../../text";
import { mixColors } from "../../theme";
import { onColor, type Page, type Paint, type PartWords } from "./parts";
import { countries, countryFor, WORLD_HEIGHT, WORLD_WIDTH, type Country } from "./world";

interface Tools {
  heading: () => void;
  amount: (text: string) => number;
  pair: (name: string, note: string, x: number, y: number, w: number) => number;
  /** Sizes of a name and of small words. */
  name: number; body: number;
}
/** The most countries that get a number each. */
const NUMBERED = 8;

export function layoutMap(s: Page, p: PartWords, t: Tools, warn: (why: string) => void): void {
  const { W, pad, wide, phone, marks, m, family } = s;
  const rows = p.rows.map((r) => ({ name: r[0] ?? "", shown: r[1] ?? "", v: t.amount(r[1] ?? ""), note: r[2] ?? "", place: countryFor(r[0] ?? "") }));
  // Words where an amount goes are a note.
  const amounts = rows.every((r) => /\d/.test(r.shown)), lost = rows.filter((r) => !r.place), found = rows.filter((r) => r.place) as (typeof rows[number] & { place: Country })[];
  if (!amounts) for (const r of rows) if (r.shown && !r.note) { r.note = r.shown; r.shown = ""; }
  if (lost.length) warn(`names ${lost.map((r) => r.name).join(", ")}, which the map doesn't know: use a country's usual English name (not a city, state or region)`);
  const many = rows.length > NUMBERED, listed = many && amounts ? [...rows].sort((a, b) => b.v - a.v) : rows;
  const least = Math.min(...rows.map((r) => r.v)), most = Math.max(...rows.map((r) => r.v));
  t.heading();

  // The part of the world to show: all of it, or closer in when every country named is in one corner.
  const aspect = phone ? 0.62 : 0.52, full = { x: 95, y: 0, w: WORLD_WIDTH - 180, h: WORLD_HEIGHT };
  let view = full;
  if (found.length) {
    const x0 = Math.min(...found.map((r) => r.place.box[0])), y0 = Math.min(...found.map((r) => r.place.box[1])), x1 = Math.max(...found.map((r) => r.place.box[2])), y1 = Math.max(...found.map((r) => r.place.box[3]));
    const w = Math.max((x1 - x0) * 1.35, (y1 - y0) * 1.3 / aspect, WORLD_WIDTH * 0.2);
    if (w < WORLD_WIDTH * 0.62) view = { w, h: w * aspect, x: Math.max(0, Math.min(WORLD_WIDTH - w, (x0 + x1) / 2 - w / 2)), y: Math.max(-40, Math.min(WORLD_HEIGHT + 40 - w * aspect, (y0 + y1) / 2 - w * aspect / 2)) };
  }
  const k = W / view.w, high = Math.round(view.h * k), top = s.y, sx = (x: number) => (x - view.x) * k, sy = (y: number) => top + (y - view.y) * k;
  const lit = new Map(found.map((r) => [r.place, amounts && most > least ? Math.sqrt((r.v - least) / (most - least)) : -1]));
  /** Low amounts sit near the land's color; high ones go past the accent, paler on a dark page and deeper on a light one. */
  const heat = (q: Paint, v: number): string => {
    if (v < 0) return q.tone(0.5);
    const low = mixColors(land(q), q.tone(0.5), 0.5) ?? q.tone(0.5);
    return v < 0.55 ? mixColors(low, q.tone(0.5), v / 0.55) ?? low : mixColors(q.tone(0.5), q.tone(q.dark ? 0.14 : 0.86), (v - 0.55) / 0.45) ?? low;
  };
  const back = (q: Paint) => mixColors(q.page, q.tint, 0.17) ?? q.page;
  marks.push((q) => {
    const g = q.g, line = back(q);
    g.beginPath(); g.rect(0, top, W, high); g.clip();
    g.lineJoin = "round"; g.lineWidth = 1.5; g.strokeStyle = line;
    for (const c of countries()) {
      const v = lit.get(c);
      g.fillStyle = v === undefined ? land(q) : heat(q, v);
      if (c.rings.length) {
        g.beginPath();
        for (const r of c.rings) { for (let i = 0; i < r.length; i += 2) i ? g.lineTo(sx(r[i]!), sy(r[i + 1]!)) : g.moveTo(sx(r[0]!), sy(r[1]!)); g.closePath(); }
        g.fill(); g.stroke();
      }
    }
    // A place too small to see at this size is a dot.
    for (const [c, v] of lit) if (Math.max(c.box[2] - c.box[0], c.box[3] - c.box[1]) * k < 11) { g.fillStyle = heat(q, v); g.strokeStyle = line; g.lineWidth = 3; g.beginPath(); g.arc(sx(c.at[0]), sy(c.at[1]), phone ? 6 : 8, 0, Math.PI * 2); g.fill(); g.stroke(); }
  });

  if (!many && found.length > 1) {
    // Numbers: on the country where it's large enough, else beside it with a line, where they cover least.
    const r = phone ? 15 : 19, placed: { x: number; y: number; ax: number; ay: number; n: number }[] = [];
    const spots = found.map((q) => ({ ax: sx(q.place.at[0]), ay: sy(q.place.at[1]), w: (q.place.box[2] - q.place.box[0]) * k, h: (q.place.box[3] - q.place.box[1]) * k, n: rows.indexOf(q) }));
    for (const a of [...spots].sort((x, y) => y.w * y.h - x.w * x.h)) {
      let best = { x: a.ax, y: a.ay }, cost = a.w > r * 3.2 && a.h > r * 2.8 ? 0 : Infinity;
      if (cost) for (const far of [r * 2.4, r * 3.4, r * 4.6, r * 6]) for (let i = 0; i < 16; i++) {
        const x = a.ax + Math.cos(i * Math.PI / 8) * far, y = a.ay + Math.sin(i * Math.PI / 8) * far;
        if (x < r + 8 || x > W - r - 8 || y < top + r + 6 || y > top + high - r - 6) continue;
        let c = far;
        for (const o of spots) {
          if (o === a) continue;
          if (Math.abs(x - o.ax) < o.w / 2 + r && Math.abs(y - o.ay) < o.h / 2 + r) c += 90;
          if (Math.hypot(x - o.ax, y - o.ay) < r * 2) c += 200;
        }
        for (const o of placed) { if (Math.hypot(x - o.x, y - o.y) < r * 2.3) c += 900; if (crosses(a.ax, a.ay, x, y, o.ax, o.ay, o.x, o.y)) c += 300; if (near(o.x, o.y, a.ax, a.ay, x, y) < r + 4) c += 400; }
        if (c < cost) { cost = c; best = { x, y }; }
      }
      placed.push({ ...best, ax: a.ax, ay: a.ay, n: a.n });
    }
    marks.push((q) => {
      const g = q.g;
      for (const o of placed) if (o.x !== o.ax || o.y !== o.ay) { g.strokeStyle = g.fillStyle = q.ink; g.lineWidth = 2.5; g.beginPath(); g.moveTo(o.ax, o.ay); g.lineTo(o.x, o.y); g.stroke(); g.beginPath(); g.arc(o.ax, o.ay, 4.5, 0, Math.PI * 2); g.fill(); }
      for (const o of placed) { g.fillStyle = back(q); g.beginPath(); g.arc(o.x, o.y, r + 4, 0, Math.PI * 2); g.fill(); g.fillStyle = badge(q); g.beginPath(); g.arc(o.x, o.y, r, 0, Math.PI * 2); g.fill(); }
    });
    for (const o of placed) { s.put([String(o.n + 1)], 700, phone ? 18 : 22, 1, o.y - (phone ? 9 : 11), o.x, { center: true }); s.ink((q) => onColor(badge(q))); }
  }
  s.y = top + high + (phone ? 26 : 34);

  if (many && amounts) {
    // The key: from the least to the most.
    const y = s.y, w = phone ? 200 : 280, lo = rows.find((r) => r.v === least)!.shown, hi = rows.find((r) => r.v === most)!.shown;
    marks.push((q) => { for (let i = 0; i < 28; i++) { q.g.fillStyle = heat(q, i / 27); q.g.fillRect(pad + w * i / 28, y, w / 28 + 0.6, 16); } });
    s.put([lo], 500, t.body - 2, 1.2, y + 24, pad, { color: "muted" }); s.put([hi], 500, t.body - 2, 1.2, y + 24, pad + w, { color: "muted", right: true });
    s.y += 84;
  }
  if (many && !amounts) { if (lost.length) missing(); return; }
  const show = many ? listed.slice(0, 5) : listed;
  if (amounts) {
    const b = phone ? 34 : 38, x = pad + (rows.length > 1 ? b + 16 : 0), high1 = Math.max(...listed.map((r) => r.v)) || 1;
    show.forEach((r, i) => {
      const y = s.y, n = many ? i : rows.indexOf(r), vw = m.width(r.shown, `700 ${t.name}px ${family}`);
      if (rows.length > 1) { marks.push((q) => { q.g.fillStyle = badge(q); q.g.beginPath(); q.g.arc(pad + b / 2, y + t.name * 0.6, b / 2, 0, Math.PI * 2); q.g.fill(); }); s.put([String(n + 1)], 700, t.body - 4, 1, y + t.name * 0.6 - (t.body - 4) / 2, pad + b / 2, { center: true }); s.ink((q) => onColor(badge(q))); }
      s.put([r.shown], 700, t.name, 1.2, y, W - pad, { right: true });
      s.y += s.put(fitLines(r.name, W - pad - x - vw - 20, `650 ${t.name}px ${family}`, m, 1), 650, t.name, 1.2, y, x) + 10;
      const bar = s.y, long = W - pad - x, v = most > least ? Math.sqrt((r.v - least) / (most - least)) : -1;
      marks.push((q) => { q.g.fillStyle = mixColors(q.page, q.ink, 0.14) ?? q.line; q.round(x, bar, long, 20, 5); q.g.fill(); q.g.fillStyle = heat(q, v); q.round(x, bar, Math.max(10, long * r.v / high1), 20, 5); q.g.fill(); });
      s.y += 20;
      if (r.note) s.y += 8 + s.put(s.words(r.note, long, t.body, 2, 500), 500, t.body, 1.34, s.y + 8, x, { color: "muted" });
      s.y += i < show.length - 1 ? 26 : 0;
    });
    if (many) s.y += 22 + s.put([`and ${rows.length - 5} more`], 500, t.body, 1.3, s.y + 22, x, { color: "muted" });
  } else {
    const cols = phone || rows.length === 1 ? 1 : 2, gap = 40, w = (wide - gap * (cols - 1)) / cols, b = phone ? 34 : 38, off = rows.length > 1 ? b + 18 : 0;
    for (let i = 0; i < show.length; i += cols) {
      let tall = 0;
      const y = s.y;
      show.slice(i, i + cols).forEach((r, c) => {
        const x = pad + c * (w + gap);
        if (off) { marks.push((q) => { q.g.fillStyle = badge(q); q.g.beginPath(); q.g.arc(x + b / 2, y + b / 2, b / 2, 0, Math.PI * 2); q.g.fill(); }); s.put([String(i + c + 1)], 700, t.body - 4, 1, y + b / 2 - (t.body - 4) / 2, x + b / 2, { center: true }); s.ink((q) => onColor(badge(q))); }
        tall = Math.max(tall, b, t.pair(r.name, r.note, x + off, y, w - off));
      });
      s.y += tall + (i + cols < show.length ? 28 : 0);
    }
  }
  if (lost.length && many) missing();

  function missing(): void { s.y += 14 + s.put(s.words(`Not on this map: ${lost.map((r) => r.name).join(", ")}`, wide, t.body - 2, 3, 500), 500, t.body - 2, 1.34, s.y + 14, pad, { color: "muted" }); }
}

/** Countries that aren't named: a quiet gray on the page. */
const land = (q: Paint): string => mixColors(q.page, q.ink, q.dark ? 0.24 : 0.2) ?? q.line;
/** A number's color: near-white on a dark page and near-black on a light one, so it reads on any country. */
const badge = (q: Paint): string => q.ink;
const near = (px: number, py: number, x1: number, y1: number, x2: number, y2: number): number => {
  const l = (x2 - x1) ** 2 + (y2 - y1) ** 2 || 1, k = Math.max(0, Math.min(1, ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / l));
  return Math.hypot(px - x1 - k * (x2 - x1), py - y1 - k * (y2 - y1));
};
const side = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number): boolean => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax) > 0;
const crosses = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number): boolean => side(ax, ay, bx, by, cx, cy) !== side(ax, ay, bx, by, dx, dy) && side(cx, cy, dx, dy, ax, ay) !== side(cx, cy, dx, dy, bx, by);
