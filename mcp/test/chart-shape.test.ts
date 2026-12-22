/**
 * The chart shape button in the view: on by default (no flag, so the view
 * keeps the engine's default), off with --no-change-chart-shape, and the old
 * --change-chart-shape still accepted. The stdio and HTTP modes build their
 * servers with the same view options (main.ts), so both get the same view.
 */
import { describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { UI_CLIENT } from "./clients";
import { createServer } from "../src/server";
import { decodeViewOptions, parseViewArgs } from "../src/ui/view-options";

async function viewOptions(args: string[]) {
  const server = createServer({ uiHtml: () => "<!doctype html><title>view</title>", view: parseViewArgs(args) });
  const c = new Client({ name: "test", version: "1.0.0" }, UI_CLIENT);
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), c.connect(b)]);
  const html = ((await c.readResource({ uri: "ui://sayshape/interface.html" })).contents[0] as { text: string }).text;
  await c.close();
  return decodeViewOptions(/<meta name="sayshape-view" content="([^"]*)">/.exec(html)?.[1]);
}

describe("the chart shape button in the view", () => {
  it("is on with no flag: the view leaves the engine's default alone", async () => {
    expect((await viewOptions([])).changeChartShape).toBeUndefined();
  });

  it("is off with --no-change-chart-shape", async () => {
    expect((await viewOptions(["--no-change-chart-shape"])).changeChartShape).toBe(false);
  });

  it("stays on with the old --change-chart-shape, which changes nothing", async () => {
    expect((await viewOptions(["--change-chart-shape"])).changeChartShape).toBeUndefined();
  });
});
