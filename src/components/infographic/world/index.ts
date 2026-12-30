/** The world map as shapes to draw: read from data.ts the first time a map is asked for. */
import { COUNTRIES, LINES, WORLD_HEIGHT, WORLD_WIDTH } from "./data";

export interface Country {
  name: string;
  /** Each piece's corners as x, y, x, y..., the largest piece first. Empty for a place too small to outline. */
  rings: number[][];
  /** Around its largest piece: left, top, right, bottom. */
  box: readonly [number, number, number, number];
  /** Where a mark goes: well inside its largest piece. */
  at: readonly [number, number];
}
export { WORLD_HEIGHT, WORLD_WIDTH };

const CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
function numbers(text: string): number[] {
  const out: number[] = [];
  let n = 0, shift = 0;
  for (const ch of text) {
    const v = CHARS.indexOf(ch);
    n |= (v & 31) << shift;
    if (v & 32) { shift += 5; continue; }
    out.push(n & 1 ? -(n + 1) / 2 : n / 2);
    n = shift = 0;
  }
  return out;
}

let world: Country[] | null = null;
export function countries(): Country[] {
  if (world) return world;
  const lines = LINES.split(" ").map((l) => { let x = 0, y = 0; return numbers(l).map((v, i) => (i % 2 ? (y += v) : (x += v))); });
  return (world = COUNTRIES.split("\n").map((row) => {
    const [name = "", shape = ""] = row.split("|");
    if (shape[0] === ".") { const [x = 0, y = 0] = numbers(shape.slice(1)); return { name, rings: [], box: [x, y, x, y] as const, at: [x, y] as const }; }
    const rings = shape.split(",").map((r) => numbers(r).flatMap((i) => {
      const line = lines[i < 0 ? ~i : i]!, out: number[] = [];
      if (i >= 0) return line.slice(0, -2);
      for (let k = line.length - 2; k > 0; k -= 2) out.push(line[k]!, line[k + 1]!);
      return out;
    }));
    const xs = rings[0]!.filter((_, i) => i % 2 === 0), ys = rings[0]!.filter((_, i) => i % 2 === 1);
    const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as const;
    return { name, rings, box, at: inside(rings[0]!, box) };
  }));
}

/** The middle of the widest place across the middle of a piece, so a mark sits on land even in a curved country. */
function inside(p: number[], [, top, , bottom]: readonly [number, number, number, number]): [number, number] {
  let best: [number, number] = [p[0]!, p[1]!], most = -1;
  for (let k = 0.3; k <= 0.71; k += 0.05) {
    const y = top + (bottom - top) * k + 0.01, xs: number[] = [];
    for (let i = 0; i < p.length; i += 2) {
      const x1 = p[i]!, y1 = p[i + 1]!, x2 = p[(i + 2) % p.length]!, y2 = p[(i + 3) % p.length]!;
      if ((y1 <= y) !== (y2 <= y)) xs.push(x1 + (y - y1) * (x2 - x1) / (y2 - y1));
    }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) { const w = (xs[i + 1]! - xs[i]!) * (1 - Math.abs(k - 0.5) * 0.6); if (w > most) { most = w; best = [(xs[i]! + xs[i + 1]!) / 2, y]; } }
  }
  return best;
}

/** What people write for a country, where it isn't the name on the map. */
const ALSO: Record<string, string> = {
  usa: "United States", us: "United States", america: "United States", "united states of america": "United States", uk: "United Kingdom", britain: "United Kingdom", "great britain": "United Kingdom", england: "United Kingdom", scotland: "United Kingdom", wales: "United Kingdom", "northern ireland": "United Kingdom",
  uae: "United Arab Emirates", emirates: "United Arab Emirates", ksa: "Saudi Arabia", korea: "South Korea", "republic of korea": "South Korea", dprk: "North Korea", "czech republic": "Czechia", holland: "Netherlands", "the netherlands": "Netherlands", turkiye: "Turkey", burma: "Myanmar", "ivory coast": "Côte d'Ivoire", swaziland: "Eswatini", macedonia: "North Macedonia", "cabo verde": "Cape Verde", "east timor": "Timor-Leste",
  "democratic republic of the congo": "DR Congo", "democratic republic of congo": "DR Congo", drc: "DR Congo", "congo kinshasa": "DR Congo", "republic of the congo": "Congo", "congo brazzaville": "Congo", "russian federation": "Russia", "viet nam": "Vietnam", "lao pdr": "Laos", "brunei darussalam": "Brunei", "syrian arab republic": "Syria", "the gambia": "Gambia", "the bahamas": "Bahamas", "the philippines": "Philippines", bosnia: "Bosnia and Herzegovina", trinidad: "Trinidad and Tobago", vatican: "Vatican City", "holy see": "Vatican City", macao: "Macau", "hong kong sar": "Hong Kong", "republic of ireland": "Ireland", "peoples republic of china": "China", prc: "China", "mainland china": "China", "palestinian territories": "Palestine", "state of palestine": "Palestine", "sao tome": "Sao Tome and Principe", "st lucia": "Saint Lucia", "st kitts and nevis": "Saint Kitts and Nevis", "st vincent and the grenadines": "Saint Vincent and the Grenadines",
};
const plain = (v: string): string => v.normalize("NFD").replace(/[\u0300-\u036f.'\u2019]/g, "").replace(/[()\-\u2013&]/g, (c) => (c === "&" ? "and" : " ")).replace(/\s+/g, " ").trim().toLowerCase();
let byName: Map<string, Country> | null = null;
/** The country a name means, however it's usually written, or undefined. */
export function countryFor(name: string): Country | undefined {
  if (!byName) {
    byName = new Map(countries().map((c) => [plain(c.name), c]));
    for (const [k, v] of Object.entries(ALSO)) { const c = byName.get(plain(v)); if (c) byName.set(k, c); }
  }
  // "Phoenix, US" and "Paris (France)" are in the country that comes last.
  const last = /[,(]\s*([^,()]+)\)?\s*$/.exec(name)?.[1];
  return byName.get(plain(name)) ?? (last ? byName.get(plain(last)) : undefined);
}
