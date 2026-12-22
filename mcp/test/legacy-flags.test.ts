/**
 * Flags that do nothing any more are still accepted, so launch commands written for an
 * earlier version keep starting, and they are no longer listed in --help.
 *
 * The real entry point (src/main.ts) is started through vite-node, as a stdio client would
 * start it, and must answer with its tools. Unknown flags are ignored by the parser, so
 * this is what catches a change that would make a flag fail.
 */
import { describe, expect, it } from "vitest";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const VITE_NODE = fileURLToPath(new URL("../node_modules/vite-node/vite-node.mjs", import.meta.url));
const MAIN = fileURLToPath(new URL("../src/main.ts", import.meta.url));
// --change-chart-shape asked for the chart shape button, which is now on by default.
const LEGACY = ["--adaptive-guides", "--slides", "--change-chart-shape"];

describe("flags that do nothing still start the server", () => {
  for (const flag of LEGACY) {
    it(`${flag} starts the server and lists its tools`, async () => {
      const transport = new StdioClientTransport({ command: process.execPath, args: [VITE_NODE, MAIN, flag] });
      const client = new Client({ name: "legacy-flags-test", version: "0.0.0" });
      try {
        await client.connect(transport);
        const names = (await client.listTools()).tools.map((t) => t.name);
        expect(names).toContain("show_interface");
        expect(names).toContain("sayshape_docs");
      } finally {
        await client.close();
      }
    }, 60_000);
  }
});

describe("--help", () => {
  it("does not list the flags that do nothing", async () => {
    const help = await new Promise<string>((resolve, reject) => {
      execFile(process.execPath, [VITE_NODE, MAIN, "--help"], { timeout: 60_000 }, (err, stdout, stderr) => {
        if (err && !stderr) reject(err);
        else resolve(`${stdout}${stderr}`);
      });
    });
    expect(help).toContain("Usage: sayshape-mcp");
    for (const flag of LEGACY) expect(help).not.toContain(flag);
  }, 60_000);
});
