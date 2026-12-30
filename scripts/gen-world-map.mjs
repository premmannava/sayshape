/**
 * Writes src/components/infographic/world/data.ts, the world map infographics draw.
 *
 * Source: Natural Earth (public domain), 1:10m countries, India's point of view
 * (ne_10m_admin_0_countries_ind), as published: no border is edited here. To make it again:
 *   npm i --no-save d3-geo d3-geo-projection topojson-server topojson-client topojson-simplify
 *   curl -LO https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_0_countries_ind.geojson
 *   node scripts/gen-world-map.mjs ne_10m_admin_0_countries_ind.geojson
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { gzipSync } from "node:zlib";
const from = createRequire(process.cwd() + "/");
const { geoNaturalEarth1, geoArea } = await import(from.resolve("d3-geo"));
const { geoProject } = await import(from.resolve("d3-geo-projection"));
const { topology } = await import(from.resolve("topojson-server"));
const { presimplify, simplify } = await import(from.resolve("topojson-simplify"));

/** Uninhabited or military places nobody puts in an infographic. */
const SKIP = new Set(["Antarctica", "Akrotiri", "Dhekelia", "Ashmore and Cartier Is.", "Bir Tawil", "Brazilian Island", "Clipperton I.", "Coral Sea Is.", "Fr. S. and Antarctic Lands", "Guantanamo Bay USNB", "Heard I. and McDonald Is.", "Scarborough Reef", "Spratly Is.", "U.S. Minor Outlying Is.", "S. Geo. and the Is.", "Br. Indian Ocean Ter.", "Indian Ocean Ter.", "Pitcairn Is."]);
const WIDTH = 2700, DETAIL = Number(process.argv[3] ?? 3), RING = Number(process.argv[4] ?? 6);
const src = JSON.parse(readFileSync(process.argv[2], "utf8"));
/** Short names written out. */
const FULL = { "Dem. Rep. Korea": "North Korea", "Republic of Korea": "South Korea", eSwatini: "Eswatini", "Antigua and Barb.": "Antigua and Barbuda", "Bosnia and Herz.": "Bosnia and Herzegovina", "British Virgin Is.": "British Virgin Islands", "Cabo Verde": "Cape Verde", "Cayman Is.": "Cayman Islands", "Central African Rep.": "Central African Republic", "Cook Is.": "Cook Islands", "Democratic Republic of the Congo": "DR Congo", "Republic of the Congo": "Congo", "Dominican Rep.": "Dominican Republic", "Eq. Guinea": "Equatorial Guinea", "Faeroe Islands": "Faroe Islands", "Falkland Is.": "Falkland Islands", "Fr. Polynesia": "French Polynesia", "Marshall Is.": "Marshall Islands", "N. Mariana Is.": "Northern Mariana Islands", "S. Sudan": "South Sudan", "Solomon Is.": "Solomon Islands", "St. Pierre and Miquelon": "Saint Pierre and Miquelon", "St. Vin. and Gren.": "Saint Vincent and the Grenadines", "St-Barthélemy": "Saint Barthélemy", "Saint-Martin": "Saint Martin", "Turks and Caicos Is.": "Turks and Caicos Islands", "U.S. Virgin Is.": "US Virgin Islands", Vatican: "Vatican City", "Wallis and Futuna Islands": "Wallis and Futuna", Macao: "Macau" };
const nameOf = (p) => FULL[p.NAME] ?? (p.NAME_LONG && !/^(Republic of|Dem)/.test(p.NAME_LONG) ? p.NAME_LONG : p.NAME_EN);
const features = src.features.filter((f) => !SKIP.has(f.properties.NAME)).map((f) => ({ type: "Feature", properties: { name: nameOf(f.properties), a3: f.properties.ADM0_A3 }, geometry: f.geometry }));
for (const f of features) if (geoArea(f) > 6) throw new Error(`${f.properties.name} is wound the wrong way`);
const projection = geoNaturalEarth1().rotate([-11, 0]).fitWidth(WIDTH, { type: "Sphere" }).precision(0.3);
const flat = geoProject({ type: "FeatureCollection", features }, projection);
const all = flat.features.flatMap((f) => (f.geometry?.type === "Polygon" ? [f.geometry.coordinates] : f.geometry?.coordinates ?? []).flat(2));
let top = Infinity, bottom = -Infinity;
for (const p of all) { top = Math.min(top, p[1]); bottom = Math.max(bottom, p[1]); }
let topo = simplify(presimplify(topology({ c: flat }, 1e5)), DETAIL);

const arcs = topo.arcs.map((a) => a.map(([x, y]) => [Math.round(x), Math.round(y - top)]).filter((p, i, l) => !i || p[0] !== l[i - 1][0] || p[1] !== l[i - 1][1]));
const pointsOf = (ring) => ring.flatMap((i) => (i < 0 ? [...arcs[~i]].reverse() : arcs[i]).slice(0, -1));
const areaOf = (pts) => Math.abs(pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
const used = new Map(), order = [];
const index = (i) => { const k = i < 0 ? ~i : i; if (!used.has(k)) { used.set(k, order.length); order.push(k); } return i < 0 ? ~used.get(k) : used.get(k); };
const countries = topo.objects.c.geometries.map((g, at) => {
  const polys = g.type === "Polygon" ? [g.arcs] : g.arcs ?? [];
  const rings = polys.map((p) => p[0]).map((r) => ({ r, a: areaOf(pointsOf(r)) })).sort((a, b) => b.a - a.a);
  const keep = rings.filter((q, i) => q.a >= (i ? RING : 3)), pts = keep.length ? null : (() => { const raw = flat.features[at].geometry; const c = (raw.type === "Polygon" ? raw.coordinates : raw.coordinates.flat()).sort((a, b) => b.length - a.length)[0]; const n = c.length; return [Math.round(c.reduce((s, p) => s + p[0], 0) / n), Math.round(c.reduce((s, p) => s + p[1], 0) / n - top)]; })();
  return { name: g.properties.name, rings: keep.map((q) => q.r.map(index)), point: pts };
}).sort((a, b) => (a.name < b.name ? -1 : 1));
/** Whole numbers as text: small ones in one character. */
const CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const num = (v) => { let n = v < 0 ? -v * 2 - 1 : v * 2, s = ""; do { const d = n & 31; n >>= 5; s += CHARS[n ? d | 32 : d]; } while (n); return s; };
const lines = order.map((k) => { let x = 0, y = 0; return arcs[k].map((p) => { const s = num(p[0] - x) + num(p[1] - y); [x, y] = p; return s; }).join(""); });
const places = countries.map((c) => `${c.name}|${c.point ? "." + c.point.map(num).join("") : c.rings.map((r) => r.map(num).join("")).join(",")}`);
const out = `/** Made by scripts/gen-world-map.mjs from Natural Earth (public domain), India's point of view. Don't edit. */
export const WORLD_WIDTH = ${WIDTH}, WORLD_HEIGHT = ${Math.ceil(bottom - top)};
/** The lines between countries and along coasts, shared by the countries on both sides. */
export const LINES = ${JSON.stringify(lines.join(" "))};
/** Each country: its name, then the lines round each of its pieces, or a point for one too small to outline. */
export const COUNTRIES = ${JSON.stringify(places.join("\n"))};
`;
const dir = new URL("../src/components/infographic/world/", import.meta.url);
mkdirSync(dir, { recursive: true });
writeFileSync(new URL("data.ts", dir), out);
console.log(countries.length, "places,", countries.filter((c) => c.point).length, "as points,", order.reduce((s, k) => s + arcs[k].length, 0), "corners,", (gzipSync(out, { level: 9 }).length / 1000).toFixed(1), "KB compressed");
console.log(countries.map((c) => c.name).join("; "));
