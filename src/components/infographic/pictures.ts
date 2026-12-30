/**
 * The pictures an infographic can use, drawn from scratch on a 100 by 100 grid
 * in the same commands as the icons (src/icons.ts). `body` is the outline that
 * can be filled to show shares; `parts` are drawn over it. Colors are tones of
 * the theme's accent (0 palest, 1 deepest) or "pop", its second color.
 */
import { drawIcon, nearestIcon, isIconName, parseShape, tracePath, type IconName, type Shape } from "../../icons";

type Tone = number | "pop";
/** A part: its tone and shapes, and a line width when it's a stroke. */
type Part = readonly [Tone, readonly string[], number?];
interface Picture { body: readonly string[]; parts: readonly Part[] }

const WHEELS = ["O 26 74 11", "O 75 74 11"], COLUMNS = ["R 16 40 12 36 0", "R 44 40 12 36 0", "R 72 40 12 36 0"];
export const PICTURES = {
  house: { body: ["M50 8 L96 47 H86 V94 H14 V47 H4 Z", "R 69 13 11 24 0"], parts: [[0.72, ["R 69 13 11 24 0", "M50 8 L96 47 H4 Z"]], [0.95, ["M41 94 V72 Q41 62 50 62 Q59 62 59 72 V94 Z"]], [0.05, ["R 21 57 13 13 1", "R 66 57 13 13 1"]]] },
  person: { body: ["O 50 21 16", "M20 95 V64 Q20 41 43 41 H57 Q80 41 80 64 V95 Z"], parts: [[0.18, ["O 50 21 16"]], [0.18, ["M41 41 H59 L50 53 Z"]]] },
  bottle: { body: ["R 41 4 18 13 3", "M42 14 H58 V26 Q74 34 74 50 V88 Q74 96 66 96 H34 Q26 96 26 88 V50 Q26 34 42 26 Z"], parts: [[0.9, ["R 41 4 18 13 3"]], [0.08, ["R 26 54 48 22 0"]], ["pop", ["O 50 65 6"]]] },
  cup: { body: ["M14 36 H74 V72 Q74 92 56 92 H32 Q14 92 14 72 Z", "M74 44 H80 Q95 44 95 58 Q95 74 74 74 V65 Q85 65 85 58 Q85 53 79 53 H74 Z"], parts: [[0.85, ["M14 36 H74 V45 H14 Z"]], [0.22, ["M32 27 Q26 21 32 15 Q37 10 32 5", "M54 27 Q48 21 54 15 Q59 10 54 5"], 4.5]] },
  battery: { body: ["R 39 4 22 10 2", "R 26 11 48 85 8"], parts: [[0.85, ["R 39 4 22 7 2"]], ["pop", ["M55 29 L35 58 H48 L44 79 L65 48 H52 Z"]]] },
  tree: { body: ["O 50 32 27", "O 30 48 19", "O 70 48 19", "R 44 56 12 40 0"], parts: [[0.75, ["R 44 66 12 30 0"]], [0.28, ["O 42 25 9", "O 29 46 6"]]] },
  phone: { body: ["R 26 4 48 92 8"], parts: [[0.08, ["R 30 13 40 70 2"]], [0.08, ["O 50 89.5 3"]], [0.45, ["R 36 22 28 20 3"]], [0.3, ["R 36 48 28 4 2", "R 36 56 18 4 2"]], ["pop", ["R 36 67 28 9 4"]]] },
  heart: { body: ["M50 92 C18 68 5 51 5 33 C5 19 16 9 29 9 C39 9 46 15 50 23 C54 15 61 9 71 9 C84 9 95 19 95 33 C95 51 82 68 50 92 Z"], parts: [[0.12, ["M20 48 H36 L43 34 L54 62 L61 48 H80"], 5]] },
  coin: { body: ["O 50 50 45"], parts: [[0.78, ["O 50 50 35"]], [0.05, ["M62 37 C60 31 55 29 50 29 C43 29 38 33 38 39 C38 53 62 46 62 61 C62 67 57 71 50 71 C43 71 39 68 37 62", "M50 23 V77"], 5.5]] },
  bulb: { body: ["M50 5 C30 5 17 20 17 38 C17 52 28 58 32 70 H68 C72 58 83 52 83 38 C83 20 70 5 50 5 Z", "R 34 74 32 8 3", "R 38 85 24 8 4"], parts: [[0.85, ["R 34 74 32 8 3", "R 38 85 24 8 4"]], ["pop", ["M39 40 L50 52 L61 40", "M50 52 V70"], 5]] },
  apple: { body: ["M50 30 C42 20 14 20 12 48 C10 74 30 97 42 94 Q50 90 58 94 C70 97 90 74 88 48 C86 20 58 20 50 30 Z"], parts: [[0.75, ["M50 30 Q49 18 42 11"], 5], ["pop", ["M53 23 Q54 6 74 4 Q74 21 53 23 Z"]], [0.12, ["M24 50 Q24 37 35 33"], 5]] },
  cherry: { body: ["O 30 70 24", "O 73 75 21"], parts: [[0.75, ["M32 48 Q38 22 62 10", "M72 55 Q74 28 62 10"], 5], ["pop", ["M62 10 Q80 0 94 14 Q78 28 62 10 Z"]], [0.12, ["O 22 62 5", "O 66 68 4.5"]]] },
  bean: { body: ["M50 4 C74 4 85 29 85 50 C85 72 73 96 50 96 C27 96 15 72 15 50 C15 29 26 4 50 4 Z"], parts: [[0.1, ["M54 7 C32 32 68 62 47 93"], 6]] },
  ball: { body: ["O 50 50 45"], parts: [[0.05, ["O 50 50 45"]], [0.75, ["M50 34 V15", "M66 46 L84 40", "M60 64 L71 79", "M40 64 L29 79", "M34 46 L16 40"], 3], [0.8, ["M50 33 L67 45 L61 65 H39 L33 45 Z", "M36 7.500 L50 16 L64 7.500 Q50 3 36 7.500 Z", "M6 42 L17 40 L15 56 L8 66 Q4 54 6 42 Z", "M94 42 L83 40 L85 56 L92 66 Q96 54 94 42 Z", "M22 85 L29 78 L42 84 L41 94 Q30 92 22 85 Z", "M78 85 L71 78 L58 84 L59 94 Q70 92 78 85 Z"]]] },
  book: { body: ["M50 24 C38 13 20 12 5 16 V84 C20 80 38 81 50 91 C62 81 80 80 95 84 V16 C80 12 62 13 50 24 Z"], parts: [[0.18, ["M50 24 C38 13 20 12 5 16 V84 C20 80 38 81 50 91 Z"]], [0.75, ["M15 32 Q28 30 40 37", "M15 46 Q28 44 40 51", "M15 60 Q28 58 40 65"], 4], ["pop", ["M72 14 H84 V46 L78 40 L72 46 Z"]]] },
  chat: { body: ["M14 9 H86 Q95 9 95 18 V63 Q95 72 86 72 H48 L27 92 V72 H14 Q5 72 5 63 V18 Q5 9 14 9 Z"], parts: [[0.08, ["O 28 41 6.5", "O 50 41 6.5"]], ["pop", ["O 72 41 6.5"]]] },
  globe: { body: ["O 50 50 45"], parts: [[0.15, ["M5 50 H95", "M50 5 V95", "M50 5 C22 24 22 76 50 95", "M50 5 C78 24 78 76 50 95", "M12 27 Q50 40 88 27", "M12 73 Q50 60 88 73"], 3.5]] },
  moon: { body: ["M62 7 C35 9 16 30 18 56 C20 81 43 97 67 93 C80 90 90 82 95 71 C70 80 46 66 44 44 C43 28 50 14 62 7 Z"], parts: [["pop", ["M75 14 L79 25 L90 29 L79 33 L75 44 L71 33 L60 29 L71 25 Z"]], [0.3, ["O 34 62 6", "O 50 78 4.500"]]] },
  sun: { body: ["O 50 50 25"], parts: [["pop", ["M50 6 V15", "M50 85 V94", "M6 50 H15", "M85 50 H94", "M19 19 L25 25", "M75 75 L81 81", "M81 19 L75 25", "M25 75 L19 81"], 7], [0.2, ["O 43 43 7"]]] },
  drop: { body: ["M50 4 C50 4 15 44 15 63 C15 83 31 96 50 96 C69 96 85 83 85 63 C85 44 50 4 50 4 Z"], parts: [[0.1, ["M29 64 C29 75 37 82 47 83"], 6]] },
  cloud: { body: ["O 30 48 20", "O 55 36 26", "O 78 52 17", "R 28 44 52 25 12"], parts: [["pop", ["M32 79 L28 92", "M52 79 L48 92", "M72 79 L68 92"], 6], [0.2, ["O 47 27 7"]]] },
  bank: { body: ["M50 6 L95 34 H5 Z", ...COLUMNS, "R 10 76 80 9 0", "R 4 85 92 10 1"], parts: [[0.3, COLUMNS], [0.8, ["R 4 85 92 10 1"]], ["pop", ["O 50 23 5.500"]]] },
  clock: { body: ["O 50 50 45"], parts: [[0.06, ["O 50 50 35"]], [0.9, ["M50 28 V50 L65 59"], 6], ["pop", ["O 50 50 4.500"]]] },
  shield: { body: ["M50 4 L89 18 V46 C89 71 71 89 50 97 C29 89 11 71 11 46 V18 Z"], parts: [[0.75, ["M50 4 L89 18 V46 C89 71 71 89 50 97 Z"]], [0.03, ["M33 50 L46 63 L69 37"], 8]] },
  plant: { body: ["M27 62 H73 L67 95 H33 Z", "M50 62 C50 40 36 27 10 27 C12 50 27 62 50 62 Z", "M50 53 C50 28 65 11 91 9 C91 35 76 53 50 53 Z"], parts: [[0.85, ["M27 62 H73 L67 95 H33 Z"]], [0.25, ["M50 53 C50 28 65 11 91 9 C91 35 76 53 50 53 Z"]], [0.7, ["M50 62 Q50 44 74 26"], 3.5]] },
  rocket: { body: ["M50 3 C69 17 73 40 69 67 H31 C27 40 31 17 50 3 Z", "M31 45 L13 66 V82 L33 68 Z", "M69 45 L87 66 V82 L67 68 Z"], parts: [[0.8, ["M31 45 L13 66 V82 L33 68 Z", "M69 45 L87 66 V82 L67 68 Z"]], [0.08, ["O 50 35 9"]], ["pop", ["M39 71 H61 Q61 87 50 98 Q39 87 39 71 Z"]]] },
  car: { body: ["M5 62 Q5 50 17 48 L27 30 Q30 24 38 24 H62 Q70 24 74 30 L84 47 Q96 50 96 62 V75 H5 Z", ...WHEELS], parts: [[0.12, ["M34 32 H48 V47 H26 Z", "M53 32 H65 L74 47 H53 Z"]], [0.97, WHEELS], [0.25, ["O 26 74 4.500", "O 75 74 4.500"]], ["pop", ["R 88 54 7 7 2"]]] },
  robot: { body: ["R 15 27 70 60 14", "O 50 10 7", "R 5 45 8 22 3", "R 87 45 8 22 3"], parts: [[0.8, ["M50 14 V28"], 4], ["pop", ["O 50 10 7"]], [0.07, ["R 24 38 52 26 12"]], [0.9, ["O 38 51 5.500", "O 62 51 5.500"]], [0.12, ["M40 75 H60"], 4.5]] },
  plane: { body: ["M50 4 C56 4 59 12 59 22 V38 L95 62 V72 L59 62 V80 L70 89 V96 L50 91 L30 96 V89 L41 80 V62 L5 72 V62 L41 38 V22 C41 12 44 4 50 4 Z"], parts: [[0.76, ["M59 38 L95 62 V72 L59 62 Z", "M41 38 L5 62 V72 L41 62 Z"]], ["pop", ["M41 80 L30 89 V96 L50 91 L70 96 V89 L59 80 Z"]], [0.08, ["M44.500 19 Q50 11 55.500 19 L54 24 H46 Z"]]] },
  graduation: { body: ["M50 16 L98 38 L50 60 L2 38 Z", "M23 51 V72 Q50 89 77 72 V51 L50 64 Z"], parts: [[0.78, ["M23 51 V72 Q50 89 77 72 V51 L50 64 Z"]], ["pop", ["M50 38 L88 44 V68"], 4], ["pop", ["O 88 73 6"]]] },
  meal: { body: ["O 50 50 31", "R 6 16 3.500 22 1.500", "R 11.500 16 3.500 22 1.500", "R 17 16 3.500 22 1.500", "R 6 33 14.500 8 3", "R 10.500 38 5.500 48 2.500", "M85 14 C94 20 96 40 93 54 H85 Z", "R 85 50 5.500 36 2.500"], parts: [[0.08, ["O 50 50 31"]], [0.3, ["O 50 50 22"]], [0.6, ["M50 50 V28 C63 28 72 38 72 50 Z"]], ["pop", ["M50 50 H72 C72 63 63 72 50 72 Z"]]] },
  dumbbell: { body: ["R 28 44 44 12 0", "R 16 24 15 52 5", "R 69 24 15 52 5", "R 4 35 12 30 4", "R 84 35 12 30 4"], parts: [[0.2, ["R 31 44 38 12 0"]], [0.8, ["R 4 35 12 30 4", "R 84 35 12 30 4"]]] },
  bag: { body: ["M17 32 H83 L89 95 H11 Z"], parts: [[0.75, ["M11 95 L13 76 H87 L89 95 Z"]], [0.2, ["M34 44 V26 C34 4 66 4 66 26 V44"], 5], ["pop", ["O 34 45 4", "O 66 45 4"]]] },
  calendar: { body: ["R 8 14 84 80 9"], parts: [[0.08, ["R 15 40 70 47 4"]], [0.8, ["R 27 5 8 19 3.500", "R 65 5 8 19 3.500"]], [0.35, ["R 23 48 12 11 2", "R 44 48 12 11 2", "R 65 48 12 11 2", "R 23 67 12 11 2", "R 65 67 12 11 2"]], ["pop", ["R 44 67 12 11 2"]]] },
  briefcase: { body: ["R 6 30 88 61 9"], parts: [[0.8, ["M35 30 V21 Q35 14 42 14 H58 Q65 14 65 21 V30"], 6], [0.74, ["M6 39 Q6 30 15 30 H85 Q94 30 94 39 V52 Q50 68 6 52 Z"]], ["pop", ["R 43 53 14 15 3"]]] },
  medkit: { body: ["R 6 28 88 63 10"], parts: [[0.8, ["M35 28 V20 Q35 13 42 13 H58 Q65 13 65 20 V28"], 6], [0.05, ["O 50 59.500 23"]], [0.62, ["M44 45 H56 V53.500 H64.500 V65.500 H56 V74 H44 V65.500 H35.500 V53.500 H44 Z"]]] },
  office: { body: ["R 24 5 52 90 3", "R 5 42 20 53 2", "R 75 42 20 53 2"], parts: [[0.76, ["R 5 42 19 53 2", "R 76 42 19 53 2"]], [0.1, ["R 32 15 9 9 1", "R 45.500 15 9 9 1", "R 59 15 9 9 1", "R 32 31 9 9 1", "R 45.500 31 9 9 1", "R 59 31 9 9 1", "R 32 47 9 9 1", "R 45.500 47 9 9 1", "R 59 47 9 9 1", "R 11 52 7 8 1", "R 11 67 7 8 1", "R 82 52 7 8 1", "R 82 67 7 8 1"]], ["pop", ["R 42 72 16 23 1"]]] },
  team: { body: ["O 50 26 14", "M27 92 V64 Q27 45 46 45 H54 Q73 45 73 64 V92 Z", "O 18 40 10", "O 82 40 10", "M2 92 V70 Q2 54 16 54 H23 V92 Z", "M98 92 V70 Q98 54 84 54 H77 V92 Z"], parts: [[0.76, ["O 18 40 10", "O 82 40 10", "M2 92 V70 Q2 54 16 54 H23 V92 Z", "M98 92 V70 Q98 54 84 54 H77 V92 Z"]], [0.18, ["O 50 26 14", "M43 45 H57 L50 56 Z"]]] },
  growth: { body: ["R 7 66 18 29 2", "R 30 53 18 42 2", "R 53 41 18 54 2", "R 76 29 18 66 2"], parts: [[0.8, ["R 7 66 18 29 2"]], [0.66, ["R 30 53 18 42 2"]], [0.32, ["R 76 29 18 66 2"]], ["pop", ["M9 48 L34 33 L56 22 L84 7", "M70 5 L85 6 L81 20"], 5.500]] },
  document: { body: ["M16 5 H61 L84 28 V95 H16 Z"], parts: [[0.8, ["M61 5 V28 H84 Z"]], [0.12, ["M28 24 H46", "M28 42 H72", "M28 56 H72", "M28 70 H54"], 5], ["pop", ["O 68 78 8"]]] },
  server: { body: ["R 10 7 80 25 5", "R 10 37.500 80 25 5", "R 10 68 80 25 5"], parts: [[0.75, ["R 10 37.500 80 25 5"]], [0.12, ["M24 19.500 H52", "M24 50 H52", "M24 80.500 H52"], 5], ["pop", ["O 76 19.500 4.500", "O 76 50 4.500", "O 76 80.500 4.500"]]] },
  factory: { body: ["M5 95 V54 L31 36 V54 L57 36 V54 H95 V95 Z", "R 71 14 14 42 1"], parts: [[0.76, ["R 71 14 14 40 1"]], [0.1, ["R 16 65 13 12 1", "R 38 65 13 12 1", "R 60 65 13 12 1"]], ["pop", ["R 80 72 9 23 1"]]] },
  truck: { body: ["R 2 25 58 49 4", "M62 38 H80 L98 55 V74 H62 Z", "O 22 75 10", "O 78 75 10"], parts: [[0.76, ["M62 38 H80 L98 55 V74 H62 Z"]], [0.12, ["M68 44 H78 L88 55 H68 Z"]], ["pop", ["R 2 44 58 8 0"]], [0.95, ["O 22 75 10", "O 78 75 10"]], [0.25, ["O 22 75 4", "O 78 75 4"]]] },
  target: { body: ["O 46 54 41"], parts: [[0.06, ["O 46 54 30"]], [0.5, ["O 46 54 19"]], [0.06, ["O 46 54 8"]], ["pop", ["M46 54 L82 18"], 5], ["pop", ["M76 24 V12 L87 2 V13 L98 13 L88 24 Z"]]] },
} satisfies Record<string, Picture>;
export type PictureName = keyof typeof PICTURES;
export const PICTURE_NAMES = Object.keys(PICTURES) as PictureName[];

const OTHER: Record<string, PictureName> = {
  home: "house", building: "office", company: "office", business: "office", people: "team", customer: "team", employee: "team", staff: "team", user: "person", man: "person", woman: "person", child: "person", water: "drop", rain: "cloud", droplet: "drop", glass: "bottle", coffee: "cup", tea: "cup", mug: "cup",
  energy: "battery", forest: "tree", leaf: "plant", mobile: "phone", money: "coin", dollar: "coin", cash: "coin", idea: "bulb", light: "bulb", lightbulb: "bulb", food: "apple", fruit: "apple", football: "ball", soccer: "ball",
  sport: "ball", reading: "book", message: "chat", world: "globe", earth: "globe", planet: "globe", night: "moon", sleep: "moon", weather: "cloud", time: "clock", security: "shield", seed: "bean", space: "rocket", ai: "robot", vehicle: "car", flight: "plane", travel: "plane", trip: "plane", school: "graduation", education: "graduation", student: "graduation", degree: "graduation", dinner: "meal", lunch: "meal", restaurant: "meal", exercise: "dumbbell", gym: "dumbbell", fitness: "dumbbell",
  shopping: "bag", shop: "bag", store: "bag", date: "calendar", schedule: "calendar", work: "briefcase", job: "briefcase", medicine: "medkit", health: "medkit", hospital: "medkit", pill: "medkit", chart: "growth", sale: "growth", revenue: "growth", contract: "document", policy: "document", report: "document", file: "document",
  data: "server", database: "server", cyber: "shield", manufacturing: "factory", delivery: "truck", shipping: "truck", logistic: "truck", goal: "target",
};
/** The picture for a name or a near one ("home" is a house), else the icon that name draws, else nothing. */
export function pictureFor(name: string): PictureName | { icon: IconName } | null {
  const n = name.trim().toLowerCase().replace(/s$/, "");
  if (!n) return null;
  if (Object.hasOwn(PICTURES, n)) return n as PictureName;
  if (Object.hasOwn(OTHER, n)) return OTHER[n]!;
  const icon = isIconName(name.trim()) ? name.trim() as IconName : nearestIcon(name);
  return icon ? { icon } : null;
}

const parsed = new Map<string, Shape>();
const shapeOf = (src: string): Shape => { let s = parsed.get(src); if (!s) parsed.set(src, (s = parseShape(src))); return s; };
function trace(g: CanvasRenderingContext2D, s: Shape): void {
  if (s.k === "path") return tracePath(g, s.ops);
  g.beginPath();
  if (s.k === "circle") g.arc(s.cx, s.cy, s.r, 0, Math.PI * 2);
  else if (s.k === "rect") {
    const { x, y, w, h, r } = s;
    g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
}

/** Colors a picture is drawn in. */
export interface Inks { tone: (t: number) => string; pop: string }
/** Draws a picture `size` square with its top left at (x, y); an icon that stands in for one sits large on a disc. */
export function drawPicture(g: CanvasRenderingContext2D, what: PictureName | { icon: IconName }, x: number, y: number, size: number, inks: Inks, plain?: string): void {
  g.save();
  g.translate(x, y);
  g.scale(size / 100, size / 100);
  if (typeof what === "object") {
    g.beginPath(); g.arc(50, 50, 47, 0, Math.PI * 2); g.fillStyle = plain ?? inks.tone(0.5); g.fill();
    if (!plain) { g.translate(23, 23); g.scale(54 / 24, 54 / 24); drawIcon(g, what.icon, 0, 0, 24, inks.tone(0.02)); }
    g.restore();
    return;
  }
  const p: Picture = PICTURES[what];
  g.fillStyle = plain ?? inks.tone(0.5);
  for (const s of p.body) { trace(g, shapeOf(s)); g.fill(); }
  if (!plain) {
    g.lineCap = "round"; g.lineJoin = "round";
    for (const [tone, shapes, w] of p.parts) {
      const color = tone === "pop" ? inks.pop : inks.tone(tone);
      for (const s of shapes) { trace(g, shapeOf(s)); if (w) { g.strokeStyle = color; g.lineWidth = w; g.stroke(); } else { g.fillStyle = color; g.fill(); } }
    }
  }
  g.restore();
}

/** A picture cut across into colors, top first: `cuts` are the heights (0 to 100) where each ends. */
export function drawCut(g: CanvasRenderingContext2D, name: PictureName, x: number, y: number, size: number, cuts: readonly number[], colors: readonly string[]): void {
  const k = size / 100;
  let from = 0;
  cuts.forEach((to, i) => {
    for (const s of PICTURES[name].body) {
      g.save();
      g.beginPath(); g.rect(x, y + from * k + (i ? 3 : 0), size, (to - from) * k - (i ? 3 : 0) - (i < cuts.length - 1 ? 3 : 0)); g.clip();
      g.translate(x, y); g.scale(k, k);
      trace(g, shapeOf(s)); g.fillStyle = colors[i]!; g.fill();
      g.restore();
    }
    from = to;
  });
}

/** Points along a shape's edge, close enough together to measure with. */
function edge(s: Shape): [number, number][] {
  const out: [number, number][] = [];
  if (s.k === "circle") for (let i = 0; i < 48; i++) out.push([s.cx + s.r * Math.cos(i * Math.PI / 24), s.cy + s.r * Math.sin(i * Math.PI / 24)]);
  else if (s.k === "rect") out.push([s.x, s.y], [s.x + s.w, s.y], [s.x + s.w, s.y + s.h], [s.x, s.y + s.h]);
  else if (s.k === "path") {
    let x = 0, y = 0;
    for (const [c, a] of s.ops) {
      const [p = 0, q = 0, r = 0, t = 0, u = 0, v = 0] = a;
      if (c === "M" || c === "L") { x = p; y = q; out.push([x, y]); } else if (c === "H") { x = p; out.push([x, y]); } else if (c === "V") { y = p; out.push([x, y]); }
      else if (c === "C" || c === "Q") {
        const [ax, ay, bx, by, ex, ey] = c === "C" ? [p, q, r, t, u, v] : [x + (p - x) * 2 / 3, y + (q - y) * 2 / 3, r + (p - r) * 2 / 3, t + (q - t) * 2 / 3, r, t];
        for (let i = 1; i <= 12; i++) { const k = i / 12, m = 1 - k; out.push([m * m * m * x + 3 * m * m * k * ax + 3 * m * k * k * bx + k * k * k * ex, m * m * m * y + 3 * m * m * k * ay + 3 * m * k * k * by + k * k * k * ey]); }
        x = ex; y = ey;
      }
    }
  }
  return out;
}

const areas = new Map<PictureName, number[]>();
/** Where to cut a picture (heights, 0 to 100) so each piece covers its share of the picture's area: a wide roof holds more than a chimney. */
export function cutsFor(name: PictureName, shares: readonly number[]): number[] {
  let sum = areas.get(name);
  if (!sum) {
    const edges = PICTURES[name].body.map((b) => edge(shapeOf(b)));
    sum = [0];
    for (let row = 0; row < 200; row++) {
      const y = row / 2 + 0.25, spans: [number, number][] = [];
      for (const pts of edges) {
        const xs: number[] = [];
        pts.forEach(([x1, y1], i) => { const [x2, y2] = pts[(i + 1) % pts.length]!; if ((y1 <= y) !== (y2 <= y)) xs.push(x1 + (y - y1) * (x2 - x1) / (y2 - y1)); });
        xs.sort((a, b) => a - b);
        for (let i = 0; i + 1 < xs.length; i += 2) spans.push([xs[i]!, xs[i + 1]!]);
      }
      spans.sort((a, b) => a[0] - b[0]);
      let w = 0, end = -Infinity;
      for (const [a, b] of spans) { w += Math.max(0, b - Math.max(a, end)); end = Math.max(end, b); }
      sum.push(sum[row]! + w);
    }
    areas.set(name, sum);
  }
  const all = sum[200]!;
  let share = 0;
  return shares.map((v, i) => { share += v; return i === shares.length - 1 ? 100 : sum!.findIndex((a) => a >= share * all) / 2; });
}
