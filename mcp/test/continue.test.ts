/**
 * continue_interface (src/continue.ts, server.ts): a shown interface changed by edits and drawn
 * again below, with the person's values carried over. Offered by the local server only (main.ts
 * gives it an InterfaceStore); the spec and values reach the new view in the result's _meta.
 * The view's side is in src/ui/continued.ts and scripts/e2e-continue.mjs.
 */
import { describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { UI_CLIENT } from "./clients";
import { CONTINUE_DESCRIPTION, createServer, parseFor, UI_URI } from "../src/server";
import { carryValues, CONTINUE_META, InterfaceStore, MAX_INTERFACES } from "../src/continue";
import { continuation, continuedOf, MISSING_SPEC } from "../src/ui/continued";
import { decodeViewOptions, encodeViewOptions, DEFAULT_VIEW_OPTIONS } from "../src/ui/view-options";
import { parse } from "../../src/parser";
import { Registry } from "../../src/registry";
import { coreComponents } from "../../src/components";

const SPEC = `state price=120 mode="list" tags=["a"]
card
  text "Pipeline" style=title
  slider "Up to {price}" bind=price min=20 max=300 step=10
  text "Mode: {mode}, {len(tags)} tags"
`;

type Result = { content: Array<{ type: string; text?: string }>; isError?: boolean; structuredContent?: Record<string, unknown>; _meta?: Record<string, unknown> };
const textOf = (r: Result) => r.content[0]?.text ?? "";

async function connect(store: InterfaceStore | undefined = new InterfaceStore(), ui = true) {
  const server = createServer({ uiHtml: () => "<!doctype html><head></head>", ...(store ? { interfaces: store } : {}) });
  const client = new Client({ name: "test", version: "1.0.0" }, ui ? UI_CLIENT : undefined);
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
  const call = (name: string, args: Record<string, unknown>) => client.callTool({ name, arguments: args }) as Promise<Result>;
  return { client, call };
}

async function shown(call: (n: string, a: Record<string, unknown>) => Promise<Result>, spec = SPEC): Promise<string> {
  const r = await call("show_interface", { spec, title: "Deals" });
  const id = r.structuredContent?.id;
  expect(typeof id).toBe("string");
  expect(textOf(r)).toContain(`Interface id: ${id as string}.`);
  return id as string;
}

describe("show_interface ids", () => {
  it("gives a good interface a short random id, and one with problems none", async () => {
    const { call } = await connect();
    const a = await shown(call), b = await shown(call, SPEC.replace("Pipeline", "Deals"));
    expect(a).toMatch(/^[a-z2-9]{8}$/);
    expect(a).not.toBe(b);
    const bad = await call("show_interface", { spec: 'card\n  txet "Typo"\n' });
    expect(bad.structuredContent?.id).toBeUndefined();
    expect(textOf(bad)).not.toContain("Interface id");
  });

  it("without the store (HTTP, --no-continue-interface) there's no id and no continue_interface", async () => {
    const { client, call } = await connect(null as unknown as undefined);
    const r = await call("show_interface", { spec: SPEC });
    expect(r.structuredContent?.id).toBeUndefined();
    expect(textOf(r)).not.toContain("Interface id");
    expect((await client.listTools()).tools.map((t) => t.name)).not.toContain("continue_interface");
  });

  it("isn't offered to clients that can't draw views", async () => {
    const { client } = await connect(new InterfaceStore(), false);
    expect((await client.listTools()).tools.map((t) => t.name)).not.toContain("continue_interface");
  });

  it("the store keeps the latest interfaces only", () => {
    const store = new InterfaceStore(3);
    const ids = [1, 2, 3, 4].map((n) => store.add({ spec: `text "${n}"\n`, data: {}, colors: [] }));
    expect(store.get(ids[0]!)).toBeUndefined();
    expect(store.get(ids[3]!)?.spec).toBe(`text "4"\n`);
    expect(store.size).toBe(3);
    expect(MAX_INTERFACES).toBe(200);
  });
});

describe("continue_interface", () => {
  const chart = { old_text: '  text "Mode', new_text: '  chart "Deal size" kind=bar items={[{n: "A", v: 1}]} x=n y=v\n  text "Mode' };

  it("names no view on a refusal", async () => {
    const { call } = await connect();
    const r = await call("continue_interface", { id: "nothere", edits: [chart] });
    expect(r.isError).toBe(true);
    expect(r._meta).toBeUndefined();
  });

  it("is described by what it does", async () => {
    const { client } = await connect();
    const tool = (await client.listTools()).tools.find((t) => t.name === "continue_interface")!;
    expect(tool.description).toBe(CONTINUE_DESCRIPTION);
    expect(tool.inputSchema.required).toEqual(["id", "edits"]);
    expect(tool.description).not.toMatch(/\b(you should|always|never call|don't|do not)\b/i);
  });

  it("with values: keeps those that fit, starts the rest from their starting values, and says which", async () => {
    const { call } = await connect();
    const id = await shown(call);
    const r = await call("continue_interface", {
      id,
      edits: [chart, { old_text: 'mode="list"', new_text: 'mode="grid"' }],
      state: { price: 150, mode: "list", tags: "not a list", ghost: 1 },
    });
    expect(r.isError).toBeUndefined();
    const meta = continuedOf(r);
    expect(meta?.spec).toContain('chart "Deal size"');
    expect(meta?.spec).toContain('mode="grid"');
    expect(meta?.values).toEqual({ price: 150 });
    expect(meta?.title).toBe("Deals");
    const said = textOf(r);
    const newId = r.structuredContent?.id as string;
    expect(said).toBe(
      `Shown below as interface ${newId}, continued from ${id} with 2 edits.\n` +
        "Kept the person's values for price. Starting values used for mode: their starting value changed. " +
        "Starting values used for tags: the values sent no longer fit. Not in the spec, so ignored: ghost.",
    );
    // The spec never goes through the text the model reads.
    expect(said).not.toContain("slider");
    expect(JSON.stringify(r.structuredContent)).not.toContain("slider");
    expect(continuation(r)).toBe(true);
    // Slack draws a view only when the result names it, beside what continue_interface already sends there.
    expect(r._meta?.ui).toEqual({ resourceUri: UI_URI });
    expect(r.structuredContent).toMatchObject({ from: id, continued: true, toFix: 0, repeat: false });
  });

  it("without values: starts from the starting values and says so", async () => {
    const { call } = await connect();
    const r = await call("continue_interface", { id: await shown(call), edits: [chart] });
    expect(continuedOf(r)?.values).toEqual({});
    expect(textOf(r).split("\n")[1]).toBe("No values were sent, so it starts from its starting values.");
  });

  it("after a continuation, showing the first interface again draws it: it isn't a repeat of what's showing", async () => {
    const { call } = await connect();
    const id = await shown(call);
    // The first view may have folded to "Continued below": hiding A again would leave nothing showing.
    expect((await call("continue_interface", { id, edits: [chart] })).isError).toBeFalsy();
    const again = await call("show_interface", { spec: SPEC, title: "Deals" });
    expect(again.structuredContent).toMatchObject({ repeat: false, toFix: 0 });
  });

  it("a refused continuation leaves the repeat check as it was", async () => {
    const { call } = await connect();
    await shown(call);
    expect((await call("continue_interface", { id: "nope2345", edits: [chart] })).isError).toBe(true);
    expect((await call("show_interface", { spec: SPEC, title: "Deals" })).structuredContent).toMatchObject({ repeat: true });
  });

  it("an unknown id is refused, asking for the whole spec through show_interface", async () => {
    const { call } = await connect();
    const r = await call("continue_interface", { id: "nope2345", edits: [chart] });
    expect(r.isError).toBe(true);
    expect(textOf(r)).toBe('There\'s no interface "nope2345" to continue: this server keeps the latest 200 it showed, only while it runs. Nothing was shown. Send the whole spec with show_interface.');
    expect(continuation(r)).toBe(false);
    expect(r._meta?.[CONTINUE_META]).toBeUndefined();
  });

  it("reuses edit-spec's refusals: text not found, and an edit that adds an error", async () => {
    const { call } = await connect();
    const id = await shown(call);
    const missing = await call("continue_interface", { id, edits: [{ old_text: "kind=line", new_text: "" }] });
    expect(textOf(missing)).toMatch(/^Edit 1: old_text isn't in the spec\. .*Nothing was shown\.$/);
    const broken = await call("continue_interface", { id, edits: [{ old_text: "card\n", new_text: 'card\n  buton "Go"\n' }] });
    expect(textOf(broken)).toMatch(/^The edited spec has errors the current one doesn't .*Nothing was shown\.\nline 3: /);
    expect(continuation(broken)).toBe(false);
  });

  it("a continued interface can be continued again, and so can the one before it", async () => {
    const { call } = await connect();
    const first = await shown(call);
    const second = (await call("continue_interface", { id: first, edits: [chart] })).structuredContent?.id as string;
    const third = await call("continue_interface", { id: second, edits: [{ old_text: '"Deal size"', new_text: '"Sizes"' }] });
    expect(continuedOf(third)?.spec).toContain('chart "Sizes"');
    const again = await call("continue_interface", { id: first, edits: [{ old_text: "Pipeline", new_text: "Leads" }] });
    expect(continuedOf(again)?.spec).not.toContain("chart");
  });

  it("refuses values too large to send", async () => {
    const { call } = await connect();
    const r = await call("continue_interface", { id: await shown(call), edits: [chart], state: { price: "x".repeat(100_001) } });
    expect(textOf(r)).toMatch(/^The values sent take 100,0\d\d characters as JSON; the most is 100,000\./);
  });
});

describe("carryValues", () => {
  const read = (s: string) => parse(s, new Registry(coreComponents));
  it("keeps any kind of value where the starting value is null, and none for derived names", () => {
    const before = read(`state pick=null n=1\nderive twice={n * 2}\ntext "{twice}"\n`);
    const c = carryValues(before, before, { pick: { id: 3 }, twice: 9 });
    expect(c.values).toEqual({ pick: { id: 3 } });
    expect(c.unknown).toEqual(["twice"]);
  });
  it("parses with the same options as show_interface's check", () => {
    expect(parseFor(`state x=1\ntable items=rows\n  table-column "A" field=a\n`, ["rows"]).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });
});

describe("the view's side", () => {
  it("reads a continuation from _meta only, and knows a continue_interface result without one", () => {
    expect(continuedOf({ _meta: { [CONTINUE_META]: { spec: 'text "Hi"\n', values: { a: 1 }, data: { sales: "d1", bad: 2 }, colors: ["#e4572e", 3], title: "T" } } })).toEqual({
      spec: 'text "Hi"\n', values: { a: 1 }, data: { sales: "d1" }, colors: ["#e4572e"], title: "T",
    });
    expect(continuedOf({})).toBeNull();
    expect(continuedOf({ _meta: { [CONTINUE_META]: { spec: 3 } } })).toBeNull();
    expect(continuation({ structuredContent: { continued: true } })).toBe(true);
    expect(continuation({ structuredContent: { id: "x" } })).toBeNull();
    // The note for a missing spec is itself a clean spec.
    expect(parse(MISSING_SPEC, new Registry(coreComponents)).diagnostics).toEqual([]);
  });

  it("the server tells the view continue_interface is on, and only then (cont=1)", () => {
    expect(decodeViewOptions(encodeViewOptions({ ...DEFAULT_VIEW_OPTIONS, continueInterface: true })).continueInterface).toBe(true);
    expect(encodeViewOptions(DEFAULT_VIEW_OPTIONS)).not.toContain("cont");
  });
});
