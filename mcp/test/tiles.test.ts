import { describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { UI_CLIENT } from "./clients";
import { createServer } from "../src/server";
import { decodeViewOptions, encodeViewOptions, DEFAULT_VIEW_OPTIONS } from "../src/ui/view-options";
import { fetchStreetTile, MAX_TILE_BYTES, tileInRange, TILE_ORIGIN, type StreetTiles } from "../src/tiles";

const KEY = "secret-key-123";
const TILE = new Uint8Array([0x1a, 0x02, 0x08, 0x01]);

/** A tile server that never touches the network, and the addresses it was asked for. */
function fakeTiles(answer: (url: string) => Response | Promise<Response> = () => new Response(TILE)): StreetTiles & { asked: string[] } {
  const asked: string[] = [];
  return { key: KEY, asked, fetch: (async (input: string | URL | Request) => { asked.push(String(input)); return answer(String(input)); }) as typeof fetch };
}

async function connect(streets?: StreetTiles): Promise<Client> {
  const server = createServer({ uiHtml: () => "<!doctype html><html><head></head><body></body></html>", ...(streets ? { streets } : {}) });
  const client = new Client({ name: "test", version: "1.0.0" }, UI_CLIENT);
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
  return client;
}

const viewOf = async (client: Client) => {
  const html = ((await client.readResource({ uri: "ui://sayshape/interface.html" })).contents[0] as { text: string }).text;
  return decodeViewOptions(/<meta name="sayshape-view" content="([^"]*)">/.exec(html)?.[1]);
};

describe("street tiles", () => {
  it("are off without a key: no fetch_tile and no streets in the view", async () => {
    const client = await connect();
    expect((await client.listTools()).tools.map((t) => t.name)).not.toContain("fetch_tile");
    expect((await viewOf(client)).streets).toBeUndefined();
  });

  it("with a key: fetch_tile for the interface only, and the view told to draw streets", async () => {
    const client = await connect(fakeTiles());
    const tool = (await client.listTools()).tools.find((t) => t.name === "fetch_tile");
    expect((tool!._meta as { ui: { visibility: string[] } }).ui.visibility).toEqual(["app"]);
    expect((await viewOf(client)).streets).toBe(true);
  });

  it("fetches from the fixed origin with the key, and returns the bytes without it", async () => {
    const tiles = fakeTiles();
    const r = await (await connect(tiles)).callTool({ name: "fetch_tile", arguments: { z: 14, x: 3070, y: 6544 } });
    expect(r.isError).toBeFalsy();
    expect(tiles.asked).toEqual([`${TILE_ORIGIN}/14/3070/6544.mvt?key=${KEY}`]);
    const tile = (r.structuredContent as { tile: string }).tile;
    expect(new Uint8Array(Buffer.from(tile, "base64"))).toEqual(TILE);
    expect(JSON.stringify(r)).not.toContain(KEY);
  });

  it("reads 204 and 404 as empty tiles", async () => {
    for (const status of [204, 404]) {
      const r = await (await connect(fakeTiles(() => new Response(null, { status })))).callTool({ name: "fetch_tile", arguments: { z: 3, x: 1, y: 1 } });
      expect(r.isError).toBeFalsy();
      expect((r.structuredContent as { tile: unknown }).tile).toBeNull();
    }
  });

  it("refuses tiles out of range before asking the tile server", async () => {
    const tiles = fakeTiles();
    const client = await connect(tiles);
    for (const args of [{ z: 16, x: 0, y: 0 }, { z: 2, x: 4, y: 0 }, { z: 2, x: 0, y: -1 }, { z: 1.5, x: 0, y: 0 }]) {
      const r = await client.callTool({ name: "fetch_tile", arguments: args });
      expect(r.isError).toBe(true);
    }
    expect(tiles.asked).toEqual([]);
    expect(tileInRange(0, 0, 0)).toBe(true);
    expect(tileInRange(15, 2 ** 15 - 1, 0)).toBe(true);
  });

  it("never puts the key in an error", async () => {
    const cases: Array<() => Response | Promise<Response>> = [
      () => new Response("no", { status: 403 }),
      () => Promise.reject(new Error(`failed ${TILE_ORIGIN}/1/0/0.mvt?key=${KEY}`)),
      () => new Response(new Uint8Array(MAX_TILE_BYTES + 1)),
    ];
    for (const answer of cases) {
      const r = await (await connect(fakeTiles(answer))).callTool({ name: "fetch_tile", arguments: { z: 1, x: 0, y: 0 } });
      expect(r.isError).toBe(true);
      expect(JSON.stringify(r)).not.toContain(KEY);
    }
    await expect(fetchStreetTile(fakeTiles(() => new Response("", { status: 500 })), 1, 0, 0)).rejects.toThrow("answered 500");
  });

  it("round-trips the view option", () => {
    expect(encodeViewOptions({ ...DEFAULT_VIEW_OPTIONS, streets: true })).toContain("&streets=1");
    expect(decodeViewOptions(encodeViewOptions({ ...DEFAULT_VIEW_OPTIONS, streets: true })).streets).toBe(true);
    expect(decodeViewOptions(encodeViewOptions(DEFAULT_VIEW_OPTIONS)).streets).toBeUndefined();
  });
});
