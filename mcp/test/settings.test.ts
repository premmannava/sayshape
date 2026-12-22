/**
 * The settings file and `sayshape-mcp config`, against temporary folders: nothing
 * here reads or writes the real computer's settings.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { loadSettings, runConfig, settingsPath, SETTINGS, withSettings, type SettingsContext } from "../src/settings";
import { imageHostsChars, MAX_IMAGE_HOSTS_CHARS, parseViewArgs } from "../src/ui/view-options";

let home: string;
let lines: string[];

function ctx(over: Partial<SettingsContext> = {}): SettingsContext {
  return { home, platform: "darwin", env: {}, log: (l) => lines.push(l), ...over };
}
const file = () => join(home, ".config", "sayshape", "config.json");
function write(text: string) { mkdirSync(dirname(file()), { recursive: true }); writeFileSync(file(), text); }
const stored = () => JSON.parse(readFileSync(file(), "utf8")) as Record<string, unknown>;
const out = () => lines.join("\n");
/** What the server would start with: the view options and its stderr lines. */
function start(cli: string[] = []) {
  const s = withSettings(cli, ctx());
  return { ...s, view: parseViewArgs(s.args) };
}

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "sayshape-settings-"));
  lines = [];
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

describe("where the file is", () => {
  it("is ~/.config/sayshape/config.json, XDG_CONFIG_HOME's folder, %APPDATA% on Windows, or SAYSHAPE_CONFIG", () => {
    expect(settingsPath(ctx())).toBe(join(home, ".config", "sayshape", "config.json"));
    expect(settingsPath(ctx({ env: { XDG_CONFIG_HOME: "/x" } }))).toBe(join("/x", "sayshape", "config.json"));
    expect(settingsPath(ctx({ platform: "win32", env: { APPDATA: "C:\\Users\\a\\AppData\\Roaming" } }))).toBe(join("C:\\Users\\a\\AppData\\Roaming", "sayshape", "config.json"));
    expect(settingsPath(ctx({ env: { SAYSHAPE_CONFIG: "/somewhere/s.json" } }))).toBe("/somewhere/s.json");
  });
});

describe("the server reading the file", () => {
  it("starts with the defaults and says nothing when there's no file", () => {
    const s = start(["--http"]);
    expect(s.args).toEqual(["--http"]);
    expect(s.problems).toEqual([]);
    expect(s.path).toBeNull();
    expect(s.view).toEqual(parseViewArgs([]));
  });

  it("uses every kind of value in a valid file", () => {
    write(JSON.stringify({
      theme: "blue", colors: ["#e4572e", "#2e86ab"], "model-colors": false, "theme-picker": true, "chat-look": false,
      scene: true, behavior: true, "layout-first": true, "select-text": false, "select-touch": true, "change-chart-shape": false,
      "image-hosts": ["cdn.example.com"], logo: "https://cdn.example.com/logo.png", "save-image": false, "copy-text": false,
    }));
    const s = start();
    expect(s.problems).toEqual([]);
    expect(s.path).toBe(file());
    expect(s.args).toContain("--layout-first");
    expect(s.view).toMatchObject({
      theme: "blue", colors: ["#e4572e", "#2e86ab"], modelColors: false, themePicker: true, chatLook: false,
      scene: true, behavior: true, selectText: false, selectTouch: true, changeChartShape: false, imageHosts: ["cdn.example.com"],
      logo: "https://cdn.example.com/logo.png", saveImage: false, copyText: false,
    });
  });

  it("takes lists as one comma-separated string too, and false for no image hosts", () => {
    write(JSON.stringify({ colors: "#e4572e, #2e86ab", "image-hosts": false, "select-touch": false }));
    const s = start();
    expect(s.problems).toEqual([]);
    expect(s.view.colors).toEqual(["#e4572e", "#2e86ab"]);
    expect(s.view.imageHosts).toBeUndefined();
    expect(s.view.selectTouch).toBe(false);
  });

  it("lets command-line flags win over the file, a whole group at a time", () => {
    write(JSON.stringify({ theme: "blue", colors: ["#e4572e"], "image-hosts": ["cdn.example.com"], "select-touch": true, scene: true }));
    const s = start(["--theme", "teal", "--accent", "#2e86ab", "--no-image-hosts", "--no-select-touch"]);
    expect(s.problems).toEqual([]);
    expect(s.view).toMatchObject({ theme: "teal", colors: ["#2e86ab"], selectTouch: false, scene: true });
    expect(s.view.imageHosts).toBeUndefined();
  });

  it("ignores a file that isn't JSON, with one line saying how to fix it", () => {
    write("{ theme: blue");
    const s = start(["--scene"]);
    expect(s.args).toEqual(["--scene"]);
    expect(s.problems).toHaveLength(1);
    expect(s.problems[0]).toMatch(/isn't valid JSON .*none of it was used\. Fix it, or delete it/);
    expect(s.problems[0]).toContain(file());
  });

  it("ignores a file that holds something other than an object, or is a folder", () => {
    write("[1, 2]");
    expect(start().problems[0]).toMatch(/JSON object/);
    rmSync(file());
    mkdirSync(file());
    expect(start().problems[0]).toMatch(/couldn't be read/);
  });

  it("ignores just an unknown key, naming the settings it could be", () => {
    write(JSON.stringify({ theme: "blue", http: 3001, dark: true }));
    const s = start();
    expect(s.view.theme).toBe("blue");
    expect(s.args).not.toContain("--http");
    expect(s.problems).toHaveLength(2);
    expect(s.problems[0]).toMatch(/"http" isn't a setting, so it was ignored\. Settings: theme, accent.*config unset http/);
  });

  it("ignores just a badly typed or invalid value, in the file's words", () => {
    write(JSON.stringify({ theme: "pink", scene: "yes", accent: "red", "image-hosts": ["https://x.com/a"], "save-image": false }));
    const s = start();
    expect(s.view.theme).toBe("system");
    expect(s.view.scene).toBeUndefined();
    expect(s.view.colors).toBeUndefined();
    expect(s.view.saveImage).toBe(false);
    expect(s.problems).toHaveLength(4);
    expect(s.problems.join("\n")).toMatch(/"theme" needs one of .*; got "pink"; "theme" was ignored\. Fix it with: npx -y sayshape-mcp config set theme <value>/);
    expect(s.problems.join("\n")).toMatch(/"scene" should be true or false, so it was ignored/);
    expect(s.problems.join("\n")).not.toMatch(/--theme|--accent/);
  });

  it("never lets a value act as a flag", () => {
    write(JSON.stringify({ theme: "--http", logo: "--data", colors: ["--scene"], "image-hosts": "--http" }));
    const s = start();
    expect(s.args).toEqual([]);
    expect(s.problems).toHaveLength(4);
  });

  it("drops only the key that clashes: accent beside colors, a logo too long for the image hosts", () => {
    const hosts: string[] = [];
    while (imageHostsChars([...hosts, `h${hosts.length}.example.com`]) <= MAX_IMAGE_HOSTS_CHARS - 20) hosts.push(`h${hosts.length}.example.com`);
    write(JSON.stringify({ accent: "#e4572e", colors: ["#2e86ab"], "image-hosts": hosts, logo: "https://a-rather-long-logo-host-name.example.com/l.png" }));
    const s = start();
    expect(s.view.colors).toEqual(["#e4572e"]);
    expect(s.view.logo).toBeUndefined();
    expect(s.problems).toHaveLength(2);
    expect(s.problems[0]).toMatch(/"colors" was ignored/);
    expect(s.problems[1]).toMatch(/"logo" was ignored/);
  });

  it("leaves a wrong command line to its own error", () => {
    write(JSON.stringify({ theme: "blue" }));
    const s = withSettings(["--theme", "pink"], ctx());
    expect(s.problems).toEqual([]);
    expect(() => parseViewArgs(s.args)).toThrow(/--theme needs/);
  });

  it("ignores the file with --no-config", () => {
    write(JSON.stringify({ scene: true }));
    expect(start(["--no-config"]).view.scene).toBeUndefined();
  });
});

describe("config set, unset, reset and path", () => {
  it("writes a new file, keeping other keys on later changes, with no backups beside it", async () => {
    expect(await runConfig(["set", "scene", "on"], ctx())).toBe(0);
    expect(await runConfig(["set", "theme", "blue"], ctx())).toBe(0);
    expect(await runConfig(["set", "colors", "#e4572e", "#2e86ab"], ctx())).toBe(0);
    expect(await runConfig(["set", "image-hosts", "none"], ctx())).toBe(0);
    expect(await runConfig(["set", "save-image", "off"], ctx())).toBe(0);
    expect(stored()).toEqual({ scene: true, theme: "blue", colors: ["#e4572e", "#2e86ab"], "image-hosts": false, "save-image": false });
    expect(readdirSync(dirname(file()))).toEqual(["config.json"]);
    expect(out()).toMatch(/scene is now on/);
  });

  it("keeps keys it doesn't know, and a file's other settings", async () => {
    write(JSON.stringify({ mine: 1, theme: "teal" }, null, 2));
    expect(await runConfig(["set", "scene", "true"], ctx())).toBe(0);
    expect(stored()).toEqual({ mine: 1, theme: "teal", scene: true });
  });

  it("refuses a value the server would refuse, and leaves the file alone", async () => {
    write(JSON.stringify({ theme: "teal" }));
    const before = readFileSync(file(), "utf8");
    expect(await runConfig(["set", "theme", "pink"], ctx())).toBe(1);
    expect(await runConfig(["set", "scene", "maybe"], ctx())).toBe(1);
    expect(await runConfig(["set", "logo", "http://x.com/a.png"], ctx())).toBe(1);
    expect(await runConfig(["set", "colour", "#fff"], ctx())).toBe(1);
    expect(readFileSync(file(), "utf8")).toBe(before);
    expect(out()).toMatch(/"theme" needs one of .*got "pink"\. Nothing was changed/);
    expect(out()).toMatch(/"colour" isn't a setting/);
  });

  it("swaps accent and colors rather than keeping both", async () => {
    write(JSON.stringify({ colors: ["#e4572e", "#2e86ab"] }));
    expect(await runConfig(["set", "accent", "#123456"], ctx())).toBe(0);
    expect(stored()).toEqual({ accent: "#123456" });
    expect(out()).toMatch(/colors was taken out/);
  });

  it("refuses to change a file it can't parse", async () => {
    write("{ nope");
    expect(await runConfig(["set", "scene", "on"], ctx())).toBe(1);
    expect(await runConfig(["unset", "scene"], ctx())).toBe(1);
    expect(await runConfig(["reset"], ctx())).toBe(1);
    expect(readFileSync(file(), "utf8")).toBe("{ nope");
    expect(out()).toMatch(/isn't valid JSON/);
  });

  it("unsets one key, known or not", async () => {
    write(JSON.stringify({ scene: true, theme: "blue", old: 1 }));
    expect(await runConfig(["unset", "scene"], ctx())).toBe(0);
    expect(await runConfig(["unset", "old"], ctx())).toBe(0);
    expect(stored()).toEqual({ theme: "blue" });
    expect(await runConfig(["unset", "scene"], ctx())).toBe(0);
    expect(out()).toMatch(/scene isn't in .*nothing to undo/);
  });

  it("resets by deleting the file", async () => {
    write(JSON.stringify({ scene: true }));
    expect(await runConfig(["reset"], ctx())).toBe(0);
    expect(existsSync(file())).toBe(false);
    expect(await runConfig(["reset"], ctx())).toBe(0);
    expect(out()).toMatch(/no settings file/);
  });

  it("prints the path, and help for anything it doesn't know", async () => {
    expect(await runConfig(["path"], ctx())).toBe(0);
    expect(lines[0]).toBe(file());
    expect(await runConfig(["frob"], ctx())).toBe(1);
    expect(out()).toMatch(/"frob" isn't a config command[\s\S]*Usage: sayshape-mcp config/);
    expect(await runConfig(["set", "scene"], ctx())).toBe(1);
  });
});

describe("config listing", () => {
  it("shows every setting in its group, with its value and where it comes from", async () => {
    write(JSON.stringify({ theme: "blue", scene: true, "save-image": false, accent: "nope", extra: 1 }));
    expect(await runConfig([], ctx())).toBe(0);
    const text = out();
    expect(text).toContain(`File: ${file()}`);
    for (const g of ["Look", "Features", "Images", "Buttons"]) expect(lines).toContain(g);
    for (const s of SETTINGS) expect(text).toContain(`  ${s.key} `);
    expect(text).toMatch(/theme +blue +file /);
    expect(text).toMatch(/scene +on +file /);
    expect(text).toMatch(/behavior +off +default /);
    expect(text).toMatch(/save-image +off +file /);
    expect(text).toMatch(/accent +the theme's +ignored /);
    expect(text).toMatch(/Problems [\s\S]*"extra" isn't a setting/);
    expect(text).toMatch(/config set <setting> <value>/);
  });

  it("says when there's no file yet", async () => {
    await runConfig([], ctx());
    expect(out()).toMatch(/no file yet: everything is at its default/);
    expect(out()).toMatch(/image-hosts +well-known sites/);
  });

  it("offers a numbered edit in a terminal", async () => {
    const answers = ["7", "on", "1", "1", ""];
    const asked: string[] = [];
    const ask = async (q: string) => { asked.push(q); return answers.shift() ?? ""; };
    expect(await runConfig([], ctx({ ask }))).toBe(0);
    expect(out()).toMatch(/ 7\. scene/);
    expect(stored()).toEqual({ scene: true, theme: "teal" });
    expect(asked.length).toBe(5);
  });

  it("matches what the server would use", () => {
    write(JSON.stringify({ theme: "blue" }));
    expect(loadSettings(ctx()).used.get("theme")).toEqual(["--theme", "blue"]);
  });
});
