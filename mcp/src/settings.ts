/**
 * The settings file and `sayshape-mcp config`.
 *
 * One JSON file per person (~/.config/sayshape/config.json, %APPDATA%\sayshape\config.json
 * on Windows, or wherever SAYSHAPE_CONFIG points) holds the same choices as the
 * view's command-line flags: { "theme": "blue", "scene": true, "save-image": false }.
 * Each key is its flag's name, and each value is turned back into that flag, so
 * parseViewArgs (and main.ts's own checks) read the file and the command line as
 * one argument list: there is one validator, and the file can't say anything a
 * flag couldn't.
 *
 * Flags win: a key is dropped whenever the command line has any flag of its own
 * (an --accent on the command line drops the file's colors too). A key the server
 * can't use (unknown, the wrong type, a value its flag would refuse) is dropped
 * on its own, with one line on stderr saying how to fix it; the server always
 * starts. Server-only flags (--http, --data, --widget-dir…) stay on the command
 * line, since they belong to one app's setup rather than to the person.
 *
 * Writes go through install.ts's readConfig/writeConfig: a file that can't be
 * parsed is never overwritten, other keys are kept, and the write is atomic.
 */
import { existsSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { PRESETS, DEFAULT_PRESET } from "../../playground/appearance/presets";
import { MAX_COLORS } from "../../playground/appearance/color";
import { COMMON_IMAGE_HOSTS } from "../../src/images";
import { parseViewArgs } from "./ui/view-options";
import { readConfig, writeConfig, type InstallContext } from "./install";

export type SettingsContext = Pick<InstallContext, "home" | "platform" | "env" | "log" | "ask">;

const RUN = "npx -y sayshape-mcp config";
const THEMES = PRESETS.map((p) => p.id);

type Group = "Look" | "Features" | "Images" | "Buttons";
type Kind = "on" | "theme" | "color" | "colors" | "hosts" | "url";

interface Setting {
  key: string;
  group: Group;
  kind: Kind;
  about: string;
  /** Command-line flags that set the same thing: any of them on the command line drops this key from the file. */
  flags: string[];
  /** On/off settings: the flag for each value ("" when that value is the default and needs no flag). */
  on?: string;
  off?: string;
  /** What the default is, in words. */
  fallback: string;
}

const onOff = (key: string, group: Group, about: string, dflt: boolean, on: string, off: string): Setting => ({
  key, group, kind: "on", about, on, off, fallback: dflt ? "on" : "off",
  flags: [on, off].filter(Boolean),
});

/** Every setting the file can hold, in the order the listing shows them. */
export const SETTINGS: Setting[] = [
  { key: "theme", group: "Look", kind: "theme", about: `the theme interfaces use: ${THEMES.join(", ")}`, flags: ["--theme"], fallback: DEFAULT_PRESET },
  { key: "accent", group: "Look", kind: "color", about: "a brand color for buttons, highlights and charts, such as #e4572e", flags: ["--accent", "--colors"], fallback: "the theme's" },
  { key: "colors", group: "Look", kind: "colors", about: `up to ${MAX_COLORS} brand colors, most important first: the accent, then chart series`, flags: ["--accent", "--colors"], fallback: "the theme's" },
  onOff("model-colors", "Look", "let the conversation choose colors when the person names some", true, "", "--no-model-colors"),
  onOff("theme-picker", "Look", "a theme selector above each interface", false, "--theme-picker", ""),
  onOff("chat-look", "Look", "the chat app's own background shows through, with chat spacing", true, "", "--no-chat-look"),
  onOff("scene", "Features", "experimental: pictures and animations the model paints", false, "--scene", ""),
  onOff("behavior", "Features", "experimental: rules that tick and, with scene, shapes people drag", false, "--behavior", ""),
  onOff("continue-interface", "Features", "let the model change a shown interface by sending only edits, drawn again below", true, "", "--no-continue-interface"),
  onOff("layout-first", "Features", "ask models to write the layout first, so interfaces draw while written", false, "--layout-first", ""),
  onOff("select-text", "Features", "words can be selected, copied and found with Ctrl+F", true, "", "--no-select-text"),
  onOff("select-touch", "Features", "a long press on a touch screen selects a word", false, "--select-touch", "--no-select-touch"),
  onOff("change-chart-shape", "Features", "a button on charts to switch their shape, such as bars to a line", true, "", "--no-change-chart-shape"),
  { key: "image-hosts", group: "Images", kind: "hosts", about: "the only hosts images may load from (a list), or none", flags: ["--image-hosts", "--no-image-hosts"], fallback: `well-known sites (${COMMON_IMAGE_HOSTS.length})` },
  { key: "logo", group: "Images", kind: "url", about: "an https image in the corner of every slide of a deck", flags: ["--logo"], fallback: "none" },
  onOff("save-image", "Buttons", "the Save image button", true, "", "--no-save-image"),
  onOff("copy-text", "Buttons", "the Copy text button", true, "", "--no-copy-text"),
];

const byKey = (key: string) => SETTINGS.find((s) => s.key === key);
const KNOWN = SETTINGS.map((s) => s.key).join(", ");

/** Where the settings file is: SAYSHAPE_CONFIG, else the per-user config folder. */
export function settingsPath(ctx: Pick<SettingsContext, "home" | "platform" | "env">): string {
  const env = (name: string) => ctx.env[name]?.trim() || undefined;
  const set = env("SAYSHAPE_CONFIG");
  if (set) return set;
  if (ctx.platform === "win32") return join(env("APPDATA") ?? join(ctx.home, "AppData", "Roaming"), "sayshape", "config.json");
  return join(env("XDG_CONFIG_HOME") ?? join(ctx.home, ".config"), "sayshape", "config.json");
}

const isStr = (v: unknown): v is string => typeof v === "string";
/** A list in the file: an array of strings, or one comma-separated string. Values never start with "-", so none can pass for a flag. */
function listValue(v: unknown): string | null {
  const items = isStr(v) ? v.split(",") : Array.isArray(v) && v.every(isStr) ? v : null;
  if (!items) return null;
  const joined = items.map((s) => s.trim()).join(",");
  return joined && !joined.startsWith("-") ? joined : null;
}

/** The flags a file value stands for, or a reason it can't be used (its type is wrong). */
function toArgs(s: Setting, v: unknown): string[] | string {
  switch (s.kind) {
    case "on":
      if (typeof v !== "boolean") return `should be true or false`;
      return [v ? s.on! : s.off!].filter(Boolean);
    case "theme": case "color": case "url":
      if (!isStr(v) || !v.trim()) return s.kind === "theme" ? `should be one of ${THEMES.join(", ")}` : s.kind === "color" ? `should be a hex color in quotes, such as "#e4572e"` : `should be an https address in quotes`;
      if (v.trim().startsWith("-")) return `isn't a ${s.kind === "url" ? "web address" : s.kind}`;
      return [s.flags[0]!, v.trim()];
    case "colors": {
      const list = listValue(v);
      return list ? ["--colors", list] : `should be a list of hex colors, such as ["#e4572e", "#2e86ab"]`;
    }
    case "hosts": {
      if (v === false || v === "none") return ["--no-image-hosts"];
      const list = listValue(v);
      return list ? ["--image-hosts", list] : `should be a list of host names, such as ["cdn.example.com"], or false for none`;
    }
  }
}

/** parseViewArgs's message, in the file's words: "--theme needs…" becomes "theme needs…". */
function inFileWords(message: string): string {
  return message.replace(/--(no-)?([a-z][a-z-]*)/g, (all, no: string | undefined, name: string) => (byKey(name) ? `"${name}"${no ? " (false)" : ""}` : all));
}

const problemProblem = (problem: string) => problem.replace(/\. Fix it or add the entry by hand; it was left as it is$/, "");

export type Loaded = {
  path: string;
  /** Whether the file could be read as an object (missing counts as readable and empty). */
  readable: boolean;
  exists: boolean;
  /** Every key in the file as written, known or not. */
  raw: Record<string, unknown>;
  /** The keys kept, and the flags they stand for, in SETTINGS order. */
  used: Map<string, string[]>;
  /** One line per thing dropped, saying how to fix it. */
  problems: string[];
};

/**
 * Reads the settings file and works out which keys can be used alongside the command
 * line `cli`. Never throws: anything wrong is a line in `problems`, and the key (or the
 * whole file, when it isn't JSON) is left out.
 */
export function loadSettings(ctx: Pick<SettingsContext, "home" | "platform" | "env">, cli: readonly string[] = []): Loaded {
  const path = settingsPath(ctx);
  const out: Loaded = { path, readable: true, exists: false, raw: {}, used: new Map(), problems: [] };
  let read: ReturnType<typeof readConfig>;
  try { read = readConfig(path); } catch (e) { read = { ok: false, problem: `couldn't be read (${e instanceof Error ? e.message : String(e)})` }; }
  if (!read.ok) {
    out.readable = false;
    out.exists = true;
    out.problems.push(`settings file ${path} ${problemProblem(read.problem)}, so none of it was used. Fix it, or delete it to start again.`);
    return out;
  }
  out.exists = read.existed;
  out.raw = read.data;
  // With a command line that's wrong already, its own error says what to fix; the file adds nothing to it.
  try { parseViewArgs(cli); } catch { return out; }
  for (const key of Object.keys(read.data)) {
    if (!byKey(key)) out.problems.push(`settings file ${path}: "${key}" isn't a setting, so it was ignored. Settings: ${KNOWN}. Remove it with: ${RUN} unset ${key}`);
  }
  const r = resolve(read.data, cli, path);
  out.used = r.used;
  out.problems.push(...r.problems.map((p) => p.line));
  return out;
}

/**
 * Which known keys of `data` the server would use beside `cli`. Keys are added one at a
 * time, so a clash (accent and colors, a logo that makes the image hosts too long) drops
 * only the key that causes it.
 */
type Problem = { key: string; why: string; line: string };

function resolve(data: Record<string, unknown>, cli: readonly string[], path: string): { used: Map<string, string[]>; problems: Problem[] } {
  const used = new Map<string, string[]>();
  const problems: Problem[] = [];
  const kept: string[] = [];
  for (const s of SETTINGS) {
    if (!(s.key in data)) continue;
    if (s.flags.some((f) => cli.includes(f))) continue;
    const args = toArgs(s, data[s.key]);
    const fix = `Fix it with: ${RUN} set ${s.key} <value>, or ${RUN} unset ${s.key}`;
    if (typeof args === "string") {
      problems.push({ key: s.key, why: `"${s.key}" ${args}.`, line: `settings file ${path}: "${s.key}" ${args}, so it was ignored. ${fix}` });
      continue;
    }
    try {
      parseViewArgs([...kept, ...args, ...cli]);
    } catch (e) {
      const why = inFileWords(e instanceof Error ? e.message : String(e));
      problems.push({ key: s.key, why, line: `settings file ${path}: ${why.replace(/\.$/, "")}; "${s.key}" was ignored. ${fix}` });
      continue;
    }
    kept.push(...args);
    used.set(s.key, args);
  }
  return { used, problems };
}

/** The server's arguments: the file's flags first, then the command line's (which never collide: see loadSettings). */
export function withSettings(cli: readonly string[], ctx: Pick<SettingsContext, "home" | "platform" | "env">): { args: string[]; problems: string[]; path: string | null } {
  if (cli.includes("--no-config")) return { args: [...cli], problems: [], path: null };
  const loaded = loadSettings(ctx, cli);
  const fileArgs = [...loaded.used.values()].flat();
  return { args: [...fileArgs, ...cli], problems: loaded.problems, path: loaded.used.size ? loaded.path : null };
}

/** How a value from the file reads in the listing. */
function shown(s: Setting, v: unknown): string {
  if (s.kind === "on") return v ? "on" : "off";
  if (s.kind === "hosts" && (v === false || v === "none")) return "none";
  if (Array.isArray(v)) return v.join(", ");
  return String(v);
}

function listing(loaded: Loaded, numbered: boolean): string[] {
  const lines: string[] = ["SayShape settings", ""];
  const where = !loaded.exists ? "  (no file yet: everything is at its default)" : !loaded.readable ? "  (can't be read: see below)" : "";
  lines.push(`File: ${loaded.path}${where}`);
  const width = Math.max(...SETTINGS.map((s) => s.key.length)) + 2;
  const values = SETTINGS.map((s) => (loaded.used.has(s.key) ? shown(s, loaded.raw[s.key]) : s.fallback));
  const vwidth = Math.min(28, Math.max(...values.map((v) => v.length)) + 2);
  let group: Group | null = null;
  SETTINGS.forEach((s, i) => {
    if (s.group !== group) { group = s.group; lines.push("", group); }
    const from = loaded.used.has(s.key) ? "file" : s.key in loaded.raw && loaded.readable ? "ignored" : "default";
    const n = numbered ? `${String(i + 1).padStart(2)}. ` : "";
    const value = values[i]!;
    lines.push(`  ${n}${s.key.padEnd(width)}${value.padEnd(vwidth)}${from.padEnd(9)} ${s.about}`);
  });
  if (loaded.problems.length) lines.push("", "Problems (\"ignored\" settings use their default until fixed):", ...loaded.problems.map((p) => `  ${p}`));
  lines.push(
    "",
    "Flags in an app's setup (such as --scene) win over this file. Apps read it when they",
    "start SayShape, so restart them (or start a new session) after a change.",
    "",
    `Change one:  ${RUN} set <setting> <value>     e.g. ${RUN} set scene on`,
    `Undo one:    ${RUN} unset <setting>`,
    `Start over:  ${RUN} reset`,
  );
  return lines;
}

const TRUE = ["on", "true", "yes", "1"];
const FALSE = ["off", "false", "no", "0"];

/** A value typed on the command line, as the file stores it; a string saying why when it can't be. */
function fromText(s: Setting, text: string): unknown {
  const t = text.trim();
  if (s.kind === "on") {
    if (TRUE.includes(t.toLowerCase())) return true;
    if (FALSE.includes(t.toLowerCase())) return false;
    return new Error(`${s.key} is on or off; got "${t}".`);
  }
  if (s.kind === "hosts" && ["none", "off", "false"].includes(t.toLowerCase())) return false;
  if (s.kind === "hosts" || s.kind === "colors") return t.split(",").map((x) => x.trim()).filter(Boolean);
  return t;
}

/** Sets one key, checked as the server will check it; returns the exit code. */
function setValue(ctx: SettingsContext, key: string, text: string): number {
  const s = byKey(key);
  if (!s) { ctx.log(`"${key}" isn't a setting. Settings: ${KNOWN}.`); return 1; }
  const path = settingsPath(ctx);
  const read = readConfig(path);
  if (!read.ok) { ctx.log(`${path} ${problemProblem(read.problem)}, so it wasn't changed. Fix it, or delete it to start again.`); return 1; }
  const value = fromText(s, text);
  if (value instanceof Error) { ctx.log(value.message); return 1; }
  const data: Record<string, unknown> = { ...read.data, [key]: value };
  // accent and colors are one choice: setting either replaces the other.
  const other = key === "accent" ? "colors" : key === "colors" ? "accent" : null;
  const replaced = other !== null && other in data;
  if (replaced) delete data[other];
  // Checked as the server reads it: the new value must be used, and mustn't push out one that was.
  const before = resolve(read.data, [], path).used;
  const after = resolve(data, [], path);
  const lost = [key, ...before.keys()].find((k) => k in data && !after.used.has(k));
  if (lost !== undefined) {
    const why = after.problems.find((p) => p.key === lost)?.why ?? `"${lost}" can't be used.`;
    ctx.log(`${why} Nothing was changed in ${path}.`);
    return 1;
  }
  try { writeConfig(path, data, null); } catch (e) { ctx.log(`couldn't write ${path}: ${e instanceof Error ? e.message : String(e)}`); return 1; }
  ctx.log(`${key} is now ${shown(s, value)} (in ${path}). Restart your AI apps to use it.`);
  if (replaced) ctx.log(`${other} was taken out: accent is the same as colors with one color, so only one of them is kept.`);
  return 0;
}

/** Why `key` in `data` wouldn't be used by the server, or null when it would. */
function problemWith(data: Record<string, unknown>, key: string, path: string): string | null {
  const s = byKey(key)!;
  const args = toArgs(s, data[key]);
  if (typeof args === "string") return `${key} ${args}.`;
  const before: string[] = [];
  for (const other of SETTINGS) {
    if (other.key === key) break;
    const a = other.key in data ? toArgs(other, data[other.key]) : [];
    if (typeof a !== "string") before.push(...a);
  }
  try { parseViewArgs(before); } catch { before.length = 0; }
  try { parseViewArgs([...before, ...args]); } catch (e) {
    return `${inFileWords(e instanceof Error ? e.message : String(e))} Nothing was changed in ${path}.`;
  }
  return null;
}

function unsetValue(ctx: SettingsContext, key: string): number {
  const path = settingsPath(ctx);
  const read = readConfig(path);
  if (!read.ok) { ctx.log(`${path} ${problemProblem(read.problem)}, so it wasn't changed. Fix it, or delete it to start again.`); return 1; }
  if (!(key in read.data)) { ctx.log(`${key} isn't in ${path}; nothing to undo.`); return 0; }
  const data = { ...read.data };
  delete data[key];
  try { writeConfig(path, data, null); } catch (e) { ctx.log(`couldn't write ${path}: ${e instanceof Error ? e.message : String(e)}`); return 1; }
  const s = byKey(key);
  ctx.log(`${key} is back to its default${s ? ` (${s.fallback})` : ""}. Restart your AI apps to use it.`);
  return 0;
}

function reset(ctx: SettingsContext): number {
  const path = settingsPath(ctx);
  if (!existsSync(path)) { ctx.log(`There's no settings file (${path}): everything is at its default already.`); return 0; }
  const read = readConfig(path);
  if (!read.ok) { ctx.log(`${path} ${problemProblem(read.problem)}, so it was left as it is. Look at it, then delete it yourself to start again.`); return 1; }
  try { unlinkSync(path); } catch (e) { ctx.log(`couldn't delete ${path}: ${e instanceof Error ? e.message : String(e)}`); return 1; }
  ctx.log(`Deleted ${path}: every setting is back to its default. Restart your AI apps to use them.`);
  return 0;
}

export const CONFIG_HELP = [
  "Usage: sayshape-mcp config                       what SayShape offers and how it's set",
  "       sayshape-mcp config set <setting> <value> change one (on/off, a name, a list with commas)",
  "       sayshape-mcp config unset <setting>       back to its default",
  "       sayshape-mcp config reset                 every setting back to its default (deletes the file)",
  "       sayshape-mcp config path                  where the settings file is",
  "",
  `Settings: ${KNOWN}.`,
  "The file is JSON; SAYSHAPE_CONFIG points to another one. Flags in an app's setup win over it,",
  "and --no-config makes the server ignore it.",
].join("\n");

/** A short, numbered edit loop after the listing, in a real terminal only. */
async function edit(ctx: SettingsContext, ask: (q: string) => Promise<string>): Promise<void> {
  for (let rounds = 0; rounds < 50; rounds++) {
    const pick = (await ask("\nType a setting's number to change it, or press Enter to finish: ")).trim();
    if (!pick) return;
    const s = SETTINGS[Number(pick) - 1];
    if (!s || !/^\d+$/.test(pick)) { ctx.log(`Type a number between 1 and ${SETTINGS.length}.`); continue; }
    let answer: string;
    if (s.kind === "on") answer = await ask(`${s.key} (${s.about}): on, off, or "default"? `);
    else if (s.kind === "theme") {
      THEMES.forEach((t, i) => ctx.log(`  ${i + 1}. ${t}`));
      const n = (await ask(`theme: a number, or "default"? `)).trim();
      answer = THEMES[Number(n) - 1] ?? n;
    } else answer = await ask(`${s.key} (${s.about}): a value, or "default"? `);
    answer = answer.trim();
    if (!answer) continue;
    if (answer.toLowerCase() === "default") unsetValue(ctx, s.key);
    else setValue(ctx, s.key, answer);
  }
}

/** Runs `config` with the arguments after it; returns the exit code. */
export async function runConfig(args: string[], ctx: SettingsContext): Promise<number> {
  const [cmd, ...rest] = args;
  if (cmd === "--help" || cmd === "-h" || cmd === "help") { ctx.log(CONFIG_HELP); return 0; }
  if (cmd === undefined || cmd === "list" || cmd === "show") {
    const interactive = cmd === undefined && !!ctx.ask;
    for (const line of listing(loadSettings(ctx), interactive)) ctx.log(line);
    if (interactive && ctx.ask) await edit(ctx, ctx.ask);
    return 0;
  }
  if (cmd === "path") { ctx.log(settingsPath(ctx)); return 0; }
  if (cmd === "reset" && !rest.length) return reset(ctx);
  if (cmd === "unset" && rest.length === 1) return unsetValue(ctx, rest[0]!);
  if (cmd === "set" && rest.length >= 2) {
    const s = byKey(rest[0]!);
    // Several words after the setting are a list: config set colors "#e4572e" "#2e86ab".
    return setValue(ctx, rest[0]!, rest.slice(1).join(s && (s.kind === "colors" || s.kind === "hosts") ? "," : " "));
  }
  ctx.log(`${cmd === "set" || cmd === "unset" ? `config ${cmd} needs ${cmd === "set" ? "a setting and a value" : "one setting"}.` : `"${args.join(" ")}" isn't a config command.`}\n\n${CONFIG_HELP}`);
  return 1;
}
