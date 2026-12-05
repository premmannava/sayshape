import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { VERSION } from "../src/server";

// The server and its view name their version in code; a release bumps package.json, so check
// they agree here rather than finding out from verify:pack after the release is merged.
const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };

describe("version", () => {
  it("the server reports the package's version", () => {
    expect(VERSION).toBe(pkg.version);
  });
  it("the view inside chat apps reports it too", () => {
    const ui = readFileSync(new URL("../src/ui/main.ts", import.meta.url), "utf8");
    expect(ui).toContain(`version: "${pkg.version}"`);
  });
});
