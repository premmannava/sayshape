/**
 * `sayshape-mcp install` and `sayshape-mcp uninstall`: add the server to the AI
 * apps on this computer, or take it out again.
 *
 * Each app's config location and format comes from its own docs, checked on
 * 2026-12-04 (an app whose docs didn't agree with themselves was left out, rather
 * than guessed at; Windsurf's now redirect to another product):
 *
 *   Claude Desktop  claude_desktop_config.json, "mcpServers"
 *                   modelcontextprotocol.io/docs/develop/connect-local-servers
 *   Cursor          ~/.cursor/mcp.json, "mcpServers" (cursor.com/docs/context/mcp)
 *   VS Code         the GitHub Copilot user file, $COPILOT_HOME/mcp-config.json or
 *                   ~/.copilot/mcp-config.json, "mcpServers" with type "stdio"
 *                   (code.visualstudio.com/docs/copilot/reference/mcp-configuration:
 *                   the profile mcp.json belongs to the Local harness, deprecated)
 *   Antigravity     ~/.gemini/config/mcp_config.json, "mcpServers" (antigravity.google/docs/mcp)
 *   Claude Code     `claude mcp add --scope user` (`claude mcp add --help`; the default
 *                   scope is this folder only, so the installer asks for every folder)
 *   Codex           `codex mcp add`, which writes [mcp_servers.<name>] to ~/.codex/config.toml
 *                   (learn.chatgpt.com/docs/extend/mcp)
 *
 * People's files come first: a file is parsed, never overwritten when it can't
 * be, merged without touching other entries, backed up next to itself before the
 * first change, and an existing "sayshape" entry that differs from ours (custom
 * flags, a from-source path) is left alone and reported.
 *
 * Everything outside (home folder, environment, platform, commands, files,
 * questions) comes through `InstallContext`, so tests run against a temp home and
 * a fake command runner, never the real machine.
 */
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export const SERVER_NAME = "sayshape";
const COMMAND = "npx";
const ARGS = ["-y", "sayshape-mcp"];
const HOSTED = "https://mcp.sayshape.workers.dev/mcp";
const DOCS = "https://premmannava.github.io/sayshape/docs/integration/mcp.html";

export type RunResult = { status: number | null; stdout: string; stderr: string };

export interface InstallContext {
  home: string;
  platform: NodeJS.Platform;
  env: Record<string, string | undefined>;
  /** Runs a command with fixed arguments; null when the command isn't on this computer. */
  run(command: string, args: string[]): RunResult | null;
  log(line: string): void;
  /** Asks a question and returns the answer; absent when there's no terminal to ask in. */
  ask?: (question: string) => Promise<string>;
  /** For backups' names; tests pass a fixed one. */
  now?: () => Date;
}

type JsonApp = {
  kind: "json";
  id: string;
  name: string;
  /** The config file, or null on a platform the app doesn't run on. */
  file(ctx: InstallContext): string | null;
  /** Folders whose presence means the app is on this computer. */
  markers(ctx: InstallContext): string[];
  entry: Record<string, unknown>;
  next: string;
};

type CliApp = {
  kind: "cli";
  id: string;
  name: string;
  command: string;
  installed(ctx: InstallContext): boolean;
  add: string[];
  remove: string[];
  /** What to do by hand when removing through the command fails. */
  removeByHand: (ctx: InstallContext) => string;
  next: string;
};

export type App = JsonApp | CliApp;

const env = (ctx: InstallContext, name: string): string | undefined => {
  const v = ctx.env[name]?.trim();
  return v ? v : undefined;
};
/** Where apps keep per-user settings: Application Support, AppData\Roaming or ~/.config. */
function appData(ctx: InstallContext): string {
  if (ctx.platform === "darwin") return join(ctx.home, "Library", "Application Support");
  if (ctx.platform === "win32") return env(ctx, "APPDATA") ?? join(ctx.home, "AppData", "Roaming");
  return env(ctx, "XDG_CONFIG_HOME") ?? join(ctx.home, ".config");
}
const copilotHome = (ctx: InstallContext) => env(ctx, "COPILOT_HOME") ?? join(ctx.home, ".copilot");
const codexHome = (ctx: InstallContext) => env(ctx, "CODEX_HOME") ?? join(ctx.home, ".codex");

const PLAIN = { command: COMMAND, args: ARGS };
/** Claude Code's answer to "is it there?" for this run; cleared whenever a run changes it. */
const claudeSeen = new WeakMap<InstallContext, boolean>();
const ASK = "ask for a chart of anything";

export const APPS: App[] = [
  {
    kind: "json", id: "claude-desktop", name: "Claude Desktop",
    file: (ctx) => join(appData(ctx), "Claude", "claude_desktop_config.json"),
    markers: (ctx) => [join(appData(ctx), "Claude")],
    entry: PLAIN,
    next: `Quit Claude Desktop completely and reopen it, then ${ASK}.`,
  },
  {
    kind: "cli", id: "claude-code", name: "Claude Code", command: "claude",
    // `claude mcp get` health-checks the server (about 1.5 s), so ask once per run.
    installed: (ctx) => {
      const known = claudeSeen.get(ctx);
      if (known !== undefined) return known;
      const yes = ctx.run("claude", ["mcp", "get", SERVER_NAME])?.status === 0;
      claudeSeen.set(ctx, yes);
      return yes;
    },
    add: ["mcp", "add", "--scope", "user", SERVER_NAME, "--", COMMAND, ...ARGS],
    remove: ["mcp", "remove", SERVER_NAME, "--scope", "user"],
    removeByHand: () => `run: claude mcp remove ${SERVER_NAME}`,
    next: `Start a new Claude Code session, then ${ASK}. It arrives as a page to open in your browser.`,
  },
  {
    kind: "cli", id: "codex", name: "Codex", command: "codex",
    installed: (ctx) => {
      const file = join(codexHome(ctx), "config.toml");
      if (!existsSync(file)) return false;
      return /^\s*\[\s*mcp_servers\.(?:sayshape|"sayshape")\s*\]/m.test(readFileSync(file, "utf8"));
    },
    add: ["mcp", "add", SERVER_NAME, "--", COMMAND, ...ARGS],
    remove: ["mcp", "remove", SERVER_NAME],
    removeByHand: (ctx) => `delete the [mcp_servers.${SERVER_NAME}] section from ${join(codexHome(ctx), "config.toml")}`,
    next: `Start a new Codex session, then ${ASK}. It arrives as a page to open in your browser.`,
  },
  {
    kind: "json", id: "cursor", name: "Cursor",
    file: (ctx) => join(ctx.home, ".cursor", "mcp.json"),
    markers: (ctx) => [join(ctx.home, ".cursor")],
    entry: PLAIN,
    next: `Restart Cursor, then ${ASK}.`,
  },
  {
    kind: "json", id: "vscode", name: "VS Code (GitHub Copilot)",
    file: (ctx) => join(copilotHome(ctx), "mcp-config.json"),
    // The Copilot folder, or VS Code's own user folder ("Code") when Copilot hasn't made its folder yet.
    markers: (ctx) => [copilotHome(ctx), join(appData(ctx), "Code")],
    entry: { type: "stdio", ...PLAIN },
    next: `Reload VS Code, then ${ASK} in Copilot's agent mode.`,
  },
  {
    kind: "json", id: "antigravity", name: "Antigravity",
    file: (ctx) => join(ctx.home, ".gemini", "config", "mcp_config.json"),
    markers: (ctx) => [join(ctx.home, ".gemini", "config"), join(ctx.home, ".gemini", "antigravity")],
    entry: PLAIN,
    next: `Restart Antigravity (or refresh its MCP servers), then ${ASK}. It arrives as a page to open in your browser.`,
  },
];

const isDir = (p: string) => { try { return statSync(p).isDirectory(); } catch { return false; } };
export const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function sameJson(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => sameJson(x, b[i]));
  if (isObject(a) && isObject(b)) {
    const ka = Object.keys(a), kb = Object.keys(b);
    return ka.length === kb.length && ka.every((k) => k in b && sameJson(a[k], b[k]));
  }
  return a === b;
}

/** Is the app on this computer? CLI apps: their command runs. JSON apps: their folder exists. */
export function detect(app: App, ctx: InstallContext): boolean {
  if (app.kind === "cli") return ctx.run(app.command, ["--version"])?.status === 0;
  if (app.file(ctx) === null) return false;
  return app.markers(ctx).some(isDir);
}

export type Read = { ok: true; data: Record<string, unknown>; existed: boolean; text: string } | { ok: false; problem: string };

/** Reads a config file without ever guessing: missing or empty is a fresh file; anything unreadable is refused. */
export function readConfig(file: string): Read {
  if (!existsSync(file)) return { ok: true, data: {}, existed: false, text: "" };
  let text: string;
  try { text = readFileSync(file, "utf8"); } catch (e) { return { ok: false, problem: `couldn't be read (${e instanceof Error ? e.message : String(e)})` }; }
  if (!text.trim()) return { ok: true, data: {}, existed: true, text };
  let data: unknown;
  try { data = JSON.parse(text.replace(/^﻿/, "")); } catch (e) {
    return { ok: false, problem: `isn't valid JSON (${e instanceof Error ? e.message : String(e)}). Fix it or add the entry by hand; it was left as it is` };
  }
  if (!isObject(data)) return { ok: false, problem: "doesn't hold a JSON object at the top. Fix it or add the entry by hand; it was left as it is" };
  return { ok: true, data, existed: true, text };
}

/** A backup name that never replaces an earlier backup: file.sayshape-backup, then -2, -3… */
function backupPath(file: string): string {
  let path = `${file}.sayshape-backup`;
  for (let i = 2; existsSync(path); i++) path = `${file}.sayshape-backup-${i}`;
  return path;
}

/**
 * Writes through a temporary file and a rename, so a crash never leaves half a config.
 * A symlinked config (dotfiles) is written at its target, so the link stays; the
 * original's permissions carry over, since these files often hold other servers' keys.
 */
export function writeConfig(path: string, data: Record<string, unknown>, oldText: string | null): string | null {
  const file = existsSync(path) ? realpathSync(path) : path;
  mkdirSync(dirname(file), { recursive: true });
  const mode = existsSync(file) ? statSync(file).mode & 0o777 : 0o600;
  let backup: string | null = null;
  if (oldText !== null) {
    backup = backupPath(path);
    writeFileSync(backup, oldText, { flag: "wx", mode });
  }
  const tmp = `${file}.sayshape-tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n", { mode });
  chmodSync(tmp, mode);
  renameSync(tmp, file);
  return backup;
}

export type Outcome = { app: App; status: "added" | "removed" | "already" | "absent" | "kept" | "failed"; message: string };

const KEY = "mcpServers";

function installJson(app: JsonApp, ctx: InstallContext): Outcome {
  const file = app.file(ctx)!;
  const read = readConfig(file);
  if (!read.ok) return { app, status: "failed", message: `${file} ${read.problem}.` };
  const servers = read.data[KEY];
  if (servers !== undefined && !isObject(servers)) return { app, status: "failed", message: `${file} has a "${KEY}" that isn't an object, so nothing was changed. Fix it or add the entry by hand.` };
  const existing = servers?.[SERVER_NAME];
  if (existing !== undefined) {
    if (sameJson(existing, app.entry)) return { app, status: "already", message: `already set up in ${file}.` };
    return { app, status: "kept", message: `${file} already has its own "${SERVER_NAME}" entry, different from the standard one, so it was left as it is.` };
  }
  const data = { ...read.data, [KEY]: { ...(servers ?? {}), [SERVER_NAME]: app.entry } };
  try {
    const backup = writeConfig(file, data, read.existed ? read.text : null);
    return { app, status: "added", message: `added "${SERVER_NAME}" to ${file}${backup ? ` (the original is saved as ${backup})` : " (a new file)"}.` };
  } catch (e) {
    return { app, status: "failed", message: `couldn't write ${file}: ${e instanceof Error ? e.message : String(e)}` };
  }
}

function uninstallJson(app: JsonApp, ctx: InstallContext): Outcome {
  const file = app.file(ctx)!;
  const read = readConfig(file);
  if (!read.ok) return { app, status: "failed", message: `${file} ${read.problem}.` };
  const servers = read.data[KEY];
  if (!isObject(servers) || !(SERVER_NAME in servers)) return { app, status: "absent", message: `not set up in ${file}; nothing to remove.` };
  const rest = { ...servers };
  delete rest[SERVER_NAME];
  try {
    const backup = writeConfig(file, { ...read.data, [KEY]: rest }, read.text);
    return { app, status: "removed", message: `removed "${SERVER_NAME}" from ${file} (the original is saved as ${backup}).` };
  } catch (e) {
    return { app, status: "failed", message: `couldn't write ${file}: ${e instanceof Error ? e.message : String(e)}` };
  }
}

const said = (r: RunResult | null) => (r ? (r.stderr || r.stdout).trim().split("\n").slice(-1)[0] ?? "" : "");

function installCli(app: CliApp, ctx: InstallContext): Outcome {
  if (app.installed(ctx)) return { app, status: "already", message: `already set up (${app.command} mcp list shows it).` };
  const r = ctx.run(app.command, app.add);
  claudeSeen.delete(ctx);
  if (r?.status === 0) return { app, status: "added", message: `ran: ${app.command} ${app.add.join(" ")}` };
  return { app, status: "failed", message: `\`${app.command} ${app.add.join(" ")}\` didn't work${said(r) ? `: ${said(r)}` : ""}. Run it yourself to see why.` };
}

function uninstallCli(app: CliApp, ctx: InstallContext): Outcome {
  if (!app.installed(ctx)) return { app, status: "absent", message: "not set up; nothing to remove." };
  const r = ctx.run(app.command, app.remove);
  claudeSeen.delete(ctx);
  if (r?.status === 0) return { app, status: "removed", message: `ran: ${app.command} ${app.remove.join(" ")}` };
  return { app, status: "failed", message: `\`${app.command} ${app.remove.join(" ")}\` didn't work${said(r) ? `: ${said(r)}` : ""}. To remove it by hand, ${app.removeByHand(ctx)}.` };
}

/** Whether the app has the entry already, for the list shown before asking. */
function present(app: App, ctx: InstallContext): "yes" | "no" | "unknown" {
  if (app.kind === "cli") return app.installed(ctx) ? "yes" : "no";
  const read = readConfig(app.file(ctx)!);
  if (!read.ok) return "unknown";
  const servers = read.data[KEY];
  return isObject(servers) && SERVER_NAME in servers ? "yes" : "no";
}

export const HELP = [
  "Usage: sayshape-mcp install [app] [--yes]",
  "       sayshape-mcp uninstall [app] [--yes]",
  "",
  "  install     find the AI apps on this computer and add SayShape to them (asks first)",
  "  uninstall   take SayShape out of them again, leaving everything else as it was",
  "  app         just one: " + APPS.map((a) => a.id).join(", "),
  "  --yes, -y   don't ask: set up (or remove from) every app found",
  "",
  "Config files are backed up next to themselves before any change, and a file that",
  "isn't valid JSON is never touched. Claude on the web and ChatGPT connect to an",
  `address instead: ${HOSTED}`,
  `More: ${DOCS}`,
].join("\n");

/** Parses "1,3", "all" or "" (all) against a list of n; null when it doesn't make sense. */
export function parseChoice(answer: string, n: number): number[] | null {
  const a = answer.trim().toLowerCase();
  if (a === "" || a === "y" || a === "yes" || a === "all" || a === "a") return [...Array(n).keys()];
  if (a === "n" || a === "no" || a === "none" || a === "q") return [];
  const picks = a.split(/[\s,]+/).filter(Boolean).map(Number);
  if (picks.some((p) => !Number.isInteger(p) || p < 1 || p > n)) return null;
  return [...new Set(picks.map((p) => p - 1))];
}

/** Runs `install` or `uninstall` with the arguments after it; returns the exit code. */
export async function runInstaller(mode: "install" | "uninstall", args: string[], ctx: InstallContext): Promise<number> {
  const log = ctx.log;
  if (args.includes("--help") || args.includes("-h")) { log(HELP); return 0; }
  const yes = args.includes("--yes") || args.includes("-y");
  const unknownFlag = args.find((a) => a.startsWith("-") && !["--yes", "-y"].includes(a));
  if (unknownFlag) { log(`${unknownFlag} isn't an option of ${mode}.\n\n${HELP}`); return 1; }
  const names = args.filter((a) => !a.startsWith("-"));
  if (names.length > 1) { log(`Name one app at a time, or none for every app found.\n\n${HELP}`); return 1; }
  const named = names[0];
  const removing = mode === "uninstall";

  let targets: App[];
  if (named !== undefined) {
    const app = APPS.find((a) => a.id === named.toLowerCase());
    if (!app) { log(`"${named}" isn't an app this installer knows. Known apps: ${APPS.map((a) => a.id).join(", ")}.\nFor any other app, add the command "npx -y sayshape-mcp" as an MCP server in its settings: ${DOCS}`); return 1; }
    if (!detect(app, ctx)) {
      const where = app.kind === "cli" ? `the \`${app.command}\` command isn't on this computer` : app.file(ctx) === null ? `it doesn't run on this system` : `there's no ${app.markers(ctx).join(" or ")}`;
      log(`${app.name} doesn't seem to be installed here (${where}), so nothing was changed.`);
      return 1;
    }
    targets = [app];
  } else {
    const found = APPS.filter((a) => detect(a, ctx));
    if (!found.length) {
      log(`No supported app found on this computer (looked for ${APPS.map((a) => a.name).join(", ")}).`);
      log(`Claude on the web and ChatGPT connect to an address instead: ${HOSTED}`);
      log(`Other apps: add the command "npx -y sayshape-mcp" as an MCP server in their settings. ${DOCS}`);
      return removing ? 0 : 1;
    }
    log(removing ? "Found these apps:" : "Found these apps on this computer:");
    found.forEach((a, i) => {
      const p = present(a, ctx);
      log(`  ${i + 1}. ${a.name}${p === "yes" ? " (already has SayShape)" : p === "unknown" ? " (its config file can't be read)" : ""}`);
    });
    targets = found;
    if (!yes) {
      const question = removing ? "Remove SayShape from all of them? Enter for all, numbers like 1,3 for some, n for none: " : "Set up all of them? Enter for all, numbers like 1,3 for some, n for none: ";
      if (!ctx.ask) {
        log(`Nothing was changed: there's no terminal to ask in. Run it again with --yes to ${removing ? "remove it from" : "set up"} all of them, or name one app.`);
        return 1;
      }
      let picks: number[] | null = null;
      for (let tries = 0; picks === null && tries < 3; tries++) {
        picks = parseChoice(await ctx.ask(question), found.length);
        if (picks === null) log(`Type numbers between 1 and ${found.length}, separated by commas.`);
      }
      if (!picks?.length) { log("Nothing was changed."); return 0; }
      targets = picks.map((i) => found[i]!);
    }
  }

  const outcomes = targets.map((app) => {
    if (app.kind === "json") return removing ? uninstallJson(app, ctx) : installJson(app, ctx);
    return removing ? uninstallCli(app, ctx) : installCli(app, ctx);
  });
  log("");
  for (const o of outcomes) log(`${o.status === "failed" ? "✗" : o.status === "added" || o.status === "removed" ? "✓" : "·"} ${o.app.name}: ${o.message}`);
  if (!removing) {
    const ready = outcomes.filter((o) => o.status === "added" || o.status === "already");
    if (ready.length) {
      log("");
      log("Next:");
      for (const o of ready) log(`  ${o.app.name}: ${o.app.next}`);
      log("");
      log("Change settings any time with: npx -y sayshape-mcp config");
    }
  } else if (outcomes.some((o) => o.status === "removed")) {
    log("");
    log("Restart those apps for the change to take effect.");
  }
  return outcomes.some((o) => o.status === "failed") ? 1 : 0;
}

/** The real computer: the home folder, this process's environment, commands through the shell on Windows (.cmd shims). */
export function systemContext(home: string, ask?: (q: string) => Promise<string>): InstallContext {
  const run = (command: string, args: string[]): RunResult | null => {
    const r = spawnSync(command, args, { encoding: "utf8", shell: process.platform === "win32", timeout: 60_000, stdio: ["ignore", "pipe", "pipe"] });
    if (r.error) return null;
    return { status: r.status, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
  };
  return { home, platform: process.platform, env: process.env, run, log: (line) => console.log(line), ...(ask ? { ask } : {}) };
}
