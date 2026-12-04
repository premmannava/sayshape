/**
 * `sayshape-mcp install` / `uninstall` against temporary home folders and a fake
 * command runner, so nothing here reads or writes the real computer's apps.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { APPS, parseChoice, runInstaller, type InstallContext, type RunResult } from "../src/install";

const ENTRY = { command: "npx", args: ["-y", "sayshape-mcp"] };

let home: string;
let lines: string[];
let calls: string[];
/** Fake commands: name → handler; anything missing isn't on this computer. */
let commands: Record<string, (args: string[]) => RunResult>;

function ctx(over: Partial<InstallContext> = {}): InstallContext {
  return {
    home,
    platform: "darwin",
    env: {},
    run: (command, args) => {
      calls.push([command, ...args].join(" "));
      const h = commands[command];
      return h ? h(args) : null;
    },
    log: (l) => lines.push(l),
    ...over,
  };
}
const out = () => lines.join("\n");
const desktopFile = () => join(home, "Library", "Application Support", "Claude", "claude_desktop_config.json");
const cursorFile = () => join(home, ".cursor", "mcp.json");
function write(file: string, text: string) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text); }
type Config = Record<string, unknown> & { mcpServers: Record<string, unknown> };
const json = (file: string) => JSON.parse(readFileSync(file, "utf8")) as Config;
const ok = (stdout = ""): RunResult => ({ status: 0, stdout, stderr: "" });

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "sayshape-install-"));
  lines = [];
  calls = [];
  commands = {};
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

describe("install into JSON config files", () => {
  it("creates a fresh file when the app's folder exists but has no config yet", async () => {
    mkdirSync(join(home, "Library", "Application Support", "Claude"), { recursive: true });
    expect(await runInstaller("install", ["--yes"], ctx())).toBe(0);
    expect(json(desktopFile())).toEqual({ mcpServers: { sayshape: ENTRY } });
    expect(out()).toMatch(/Claude Desktop: added "sayshape" to .*\(a new file\)/);
    expect(out()).toMatch(/Quit Claude Desktop completely and reopen it/);
    expect(out()).toMatch(/Change settings any time with: npx -y sayshape-mcp config/);
  });

  it("merges beside other servers and settings, and backs up the original", async () => {
    const original = JSON.stringify({ theme: "dark", mcpServers: { files: { command: "files-server", args: ["/tmp"] } } }, null, 4);
    write(cursorFile(), original);
    expect(await runInstaller("install", ["cursor"], ctx())).toBe(0);
    expect(json(cursorFile())).toEqual({ theme: "dark", mcpServers: { files: { command: "files-server", args: ["/tmp"] }, sayshape: ENTRY } });
    expect(readFileSync(`${cursorFile()}.sayshape-backup`, "utf8")).toBe(original);
    expect(out()).toContain("the original is saved as");
  });

  it("writes VS Code's entry with type stdio to the Copilot user file", async () => {
    mkdirSync(join(home, ".copilot"));
    expect(await runInstaller("install", ["vscode"], ctx())).toBe(0);
    expect(json(join(home, ".copilot", "mcp-config.json"))).toEqual({ mcpServers: { sayshape: { type: "stdio", ...ENTRY } } });
  });

  it("follows COPILOT_HOME, APPDATA on Windows and XDG_CONFIG_HOME on Linux", async () => {
    const copilot = join(home, "elsewhere");
    mkdirSync(copilot);
    expect(await runInstaller("install", ["vscode"], ctx({ env: { COPILOT_HOME: copilot } }))).toBe(0);
    expect(existsSync(join(copilot, "mcp-config.json"))).toBe(true);

    const appdata = join(home, "Roaming");
    mkdirSync(join(appdata, "Claude"), { recursive: true });
    expect(await runInstaller("install", ["claude-desktop"], ctx({ platform: "win32", env: { APPDATA: appdata } }))).toBe(0);
    expect(json(join(appdata, "Claude", "claude_desktop_config.json")).mcpServers.sayshape).toEqual(ENTRY);

    mkdirSync(join(home, ".config", "Claude"), { recursive: true });
    expect(await runInstaller("install", ["claude-desktop"], ctx({ platform: "linux" }))).toBe(0);
    expect(json(join(home, ".config", "Claude", "claude_desktop_config.json")).mcpServers.sayshape).toEqual(ENTRY);
  });

  it("says so when it's already installed, and changes nothing", async () => {
    const text = JSON.stringify({ mcpServers: { sayshape: ENTRY } });
    write(cursorFile(), text);
    expect(await runInstaller("install", ["cursor"], ctx())).toBe(0);
    expect(readFileSync(cursorFile(), "utf8")).toBe(text);
    expect(existsSync(`${cursorFile()}.sayshape-backup`)).toBe(false);
    expect(out()).toMatch(/Cursor: already set up/);
  });

  it("leaves a sayshape entry of the person's own alone", async () => {
    const text = JSON.stringify({ mcpServers: { sayshape: { command: "npx", args: ["-y", "sayshape-mcp", "--theme", "studio"] } } });
    write(cursorFile(), text);
    expect(await runInstaller("install", ["cursor"], ctx())).toBe(0);
    expect(readFileSync(cursorFile(), "utf8")).toBe(text);
    expect(out()).toMatch(/its own "sayshape" entry.*left as it is/);
  });

  it("refuses broken JSON, and JSON that isn't an object, without touching it", async () => {
    write(cursorFile(), '{ "mcpServers": { "files": { "command": "x" }, } // a comment');
    expect(await runInstaller("install", ["cursor"], ctx())).toBe(1);
    expect(readFileSync(cursorFile(), "utf8")).toContain("// a comment");
    expect(out()).toMatch(/isn't valid JSON.*left as it is/);
    expect(readdirSync(join(home, ".cursor"))).toEqual(["mcp.json"]);

    lines = [];
    write(cursorFile(), "[1, 2]");
    expect(await runInstaller("install", ["cursor"], ctx())).toBe(1);
    expect(out()).toMatch(/doesn't hold a JSON object/);

    lines = [];
    write(cursorFile(), '{ "mcpServers": [] }');
    expect(await runInstaller("install", ["cursor"], ctx())).toBe(1);
    expect(readFileSync(cursorFile(), "utf8")).toBe('{ "mcpServers": [] }');
  });

  it("treats an empty file as fresh and never replaces an earlier backup", async () => {
    write(cursorFile(), "");
    writeFileSync(`${cursorFile()}.sayshape-backup`, "an older backup");
    expect(await runInstaller("install", ["cursor"], ctx())).toBe(0);
    expect(json(cursorFile())).toEqual({ mcpServers: { sayshape: ENTRY } });
    expect(readFileSync(`${cursorFile()}.sayshape-backup`, "utf8")).toBe("an older backup");
    expect(existsSync(`${cursorFile()}.sayshape-backup-2`)).toBe(true);
  });

  it.skipIf(process.platform === "win32")("writes a symlinked config at its target and keeps the file's permissions", async () => {
    const target = join(home, "dotfiles", "mcp.json");
    write(target, JSON.stringify({ mcpServers: { secret: { command: "s", env: { KEY: "k" } } } }));
    chmodSync(target, 0o600);
    mkdirSync(join(home, ".cursor"));
    symlinkSync(target, cursorFile());
    expect(await runInstaller("install", ["cursor"], ctx())).toBe(0);
    expect(lstatSync(cursorFile()).isSymbolicLink()).toBe(true);
    expect(json(target).mcpServers.sayshape).toEqual(ENTRY);
    expect(statSync(target).mode & 0o777).toBe(0o600);
    expect(statSync(`${cursorFile()}.sayshape-backup`).mode & 0o777).toBe(0o600);
  });
});

describe("uninstall", () => {
  it("removes only the sayshape entry, with a backup", async () => {
    write(cursorFile(), JSON.stringify({ other: 1, mcpServers: { files: { command: "f" }, sayshape: ENTRY } }));
    expect(await runInstaller("uninstall", ["cursor"], ctx())).toBe(0);
    expect(json(cursorFile())).toEqual({ other: 1, mcpServers: { files: { command: "f" } } });
    expect(json(`${cursorFile()}.sayshape-backup`).mcpServers.sayshape).toEqual(ENTRY);
    expect(out()).toMatch(/Cursor: removed "sayshape"/);
  });

  it("says there's nothing to remove when it isn't there", async () => {
    const text = JSON.stringify({ mcpServers: { files: { command: "f" } } });
    write(cursorFile(), text);
    expect(await runInstaller("uninstall", ["cursor"], ctx())).toBe(0);
    expect(readFileSync(cursorFile(), "utf8")).toBe(text);
    expect(out()).toMatch(/nothing to remove/);
  });

  it("removes Claude Code's and Codex's through their own commands", async () => {
    const codexConfig = join(home, ".codex", "config.toml");
    write(codexConfig, '[mcp_servers.sayshape]\ncommand = "npx"\n');
    commands.claude = (a) => (a[1] === "get" ? ok("sayshape: npx -y sayshape-mcp") : ok());
    commands.codex = () => ok();
    expect(await runInstaller("uninstall", ["--yes"], ctx())).toBe(0);
    expect(calls).toContain("claude mcp remove sayshape --scope user");
    expect(calls).toContain("codex mcp remove sayshape");
  });
});

describe("apps with their own command", () => {
  it("adds to Claude Code for every folder and to Codex", async () => {
    commands.claude = (a) => (a[1] === "get" ? { status: 1, stdout: "", stderr: 'No MCP server found with name: "sayshape"' } : ok());
    commands.codex = () => ok();
    expect(await runInstaller("install", ["--yes"], ctx())).toBe(0);
    expect(calls).toContain("claude mcp add --scope user sayshape -- npx -y sayshape-mcp");
    expect(calls).toContain("codex mcp add sayshape -- npx -y sayshape-mcp");
    expect(out()).toMatch(/Start a new Claude Code session/);
    // `claude mcp get` is slow (it health-checks), so the list and the install share one answer.
    expect(calls.filter((c) => c === "claude mcp get sayshape")).toHaveLength(1);
  });

  it("doesn't add Codex's twice", async () => {
    write(join(home, ".codex", "config.toml"), '[mcp_servers."sayshape"]\ncommand = "npx"\n');
    commands.codex = () => ok();
    expect(await runInstaller("install", ["codex"], ctx())).toBe(0);
    expect(calls).not.toContain("codex mcp add sayshape -- npx -y sayshape-mcp");
    expect(out()).toMatch(/Codex: already set up/);
  });

  it("reports a command that fails", async () => {
    commands.claude = (a) => (a[1] === "get" ? { status: 1, stdout: "", stderr: "" } : a[0] === "--version" ? ok("2.0") : { status: 1, stdout: "", stderr: "permission denied" });
    expect(await runInstaller("install", ["claude-code"], ctx())).toBe(1);
    expect(out()).toMatch(/didn't work: permission denied/);
  });
});

describe("choosing apps", () => {
  it("rejects an unknown app and names the known ones", async () => {
    expect(await runInstaller("install", ["notepad"], ctx())).toBe(1);
    expect(out()).toContain('"notepad" isn\'t an app this installer knows');
    for (const app of APPS) expect(out()).toContain(app.id);
  });

  it("won't set up an app that isn't on this computer", async () => {
    expect(await runInstaller("install", ["cursor"], ctx())).toBe(1);
    expect(out()).toMatch(/Cursor doesn't seem to be installed here/);
    expect(existsSync(cursorFile())).toBe(false);
  });

  it("says what to do when nothing is found", async () => {
    expect(await runInstaller("install", [], ctx())).toBe(1);
    expect(out()).toMatch(/No supported app found/);
    expect(out()).toContain("https://mcp.sayshape.workers.dev/mcp");
  });

  it("asks, and sets up only what was picked", async () => {
    mkdirSync(join(home, ".cursor"));
    mkdirSync(join(home, ".copilot"));
    const asked: string[] = [];
    const code = await runInstaller("install", [], ctx({ ask: async (q) => { asked.push(q); return "2"; } }));
    expect(code).toBe(0);
    expect(asked).toHaveLength(1);
    expect(out()).toMatch(/1\. Cursor\n.*2\. VS Code/);
    expect(existsSync(cursorFile())).toBe(false);
    expect(existsSync(join(home, ".copilot", "mcp-config.json"))).toBe(true);
  });

  it("changes nothing without a terminal to ask in and without --yes", async () => {
    mkdirSync(join(home, ".cursor"));
    expect(await runInstaller("install", [], ctx())).toBe(1);
    expect(existsSync(cursorFile())).toBe(false);
    expect(out()).toMatch(/Nothing was changed.*--yes/);
  });

  it("reads answers", () => {
    expect(parseChoice("", 3)).toEqual([0, 1, 2]);
    expect(parseChoice("n", 3)).toEqual([]);
    expect(parseChoice("1, 3", 3)).toEqual([0, 2]);
    expect(parseChoice("4", 3)).toBeNull();
    expect(parseChoice("x", 3)).toBeNull();
  });

  it("refuses unknown flags", async () => {
    expect(await runInstaller("install", ["--force"], ctx())).toBe(1);
    expect(out()).toMatch(/--force isn't an option/);
  });
});
