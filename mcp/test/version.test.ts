import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ICONS, VERSION } from "../src/server";

// The server and its view name their version in code; a release bumps package.json, so check
// they agree here rather than finding out from verify:pack after the release is merged.
const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string; mcpName: string };
// server.json is what the official MCP Registry lists (mcp-publisher publish): it names the same version and package.
const registry = JSON.parse(readFileSync(new URL("../server.json", import.meta.url), "utf8")) as {
  name: string;
  icons: unknown;
  version: string;
  packages: { identifier: string; version: string }[];
};

describe("version", () => {
  it("the server reports the package's version", () => {
    expect(VERSION).toBe(pkg.version);
  });
  it("the registry entry names the same version, package and name", () => {
    expect(registry.version).toBe(pkg.version);
    expect(registry.packages.map((p) => [p.identifier, p.version])).toEqual([["sayshape-mcp", pkg.version]]);
    // The registry checks the published package's mcpName against server.json's name.
    expect(registry.name).toBe(pkg.mcpName);
  });
  it("the registry entry lists the same icons the server reports", () => {
    expect(registry.icons).toEqual(ICONS);
  });
  it("the view inside chat apps reports it too", () => {
    const ui = readFileSync(new URL("../src/ui/main.ts", import.meta.url), "utf8");
    expect(ui).toContain(`version: "${pkg.version}"`);
  });
});
