import { afterEach, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { UI_CLIENT } from "./clients";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import { createServer, checkSpec, ICONS, docsText, guideText, imageCsp, interfaceKey, NO_EMIT, quickStart, REPEAT_TEXT, REPEAT_WINDOW_MS, setAdaptiveGuides, setImageHosts, UI_URI, MAX_SPEC_CHARS } from "../src/server";

// A few tests read the quick start and per-element docs, which setAdaptiveGuides(false) still gives.
afterEach(() => setAdaptiveGuides(true));
import { PRESSES_SAVED } from "../src/widget-file";
import { lookGuide } from "../../src/look";
import { motionGuide, picturesGuide } from "../../src/prompt";

async function connect(now?: () => number) {
  const server = createServer({ uiHtml: () => "<!doctype html><title>view</title>", now });
  const client = new Client({ name: "test", version: "1.0.0" }, UI_CLIENT);
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
  return client;
}

const GOOD = `state days=2
card
  text "Weekend hike" style=title
  stat label="Days" value={days}
  button "Add day" on=inc:days
`;

const text = (r: Record<string, unknown>) => ((r.content as Array<{ type: string; text?: string }>)[0]?.text ?? "");

describe("SayShape MCP server", () => {
  it("lists both tools, and show_interface points at the view", async () => {
    const client = await connect();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(["sayshape_docs", "show_interface"]);
    const show = tools.find((t) => t.name === "show_interface")!;
    expect((show._meta as { ui?: { resourceUri?: string } }).ui?.resourceUri).toBe(UI_URI);
    expect(show.inputSchema.required).toEqual(["spec"]);
    expect(show.annotations?.readOnlyHint).toBe(true);
  });

  it("describes what it does without steering away from other tools, as Claude's connector directory requires", async () => {
    const client = await connect();
    const { tools } = await client.listTools();
    const texts = [client.getInstructions() ?? "", ...tools.map((t) => t.description ?? "")];
    for (const text of texts) expect(text).not.toMatch(/rather than writing|artifact|\bHTML\b|\bReact\b|Whenever they ask/i);
  });

  it("names every tool in its annotations too, as Claude's connector directory asks", async () => {
    const client = await connect();
    const { tools } = await client.listTools();
    for (const t of tools) {
      expect(t.annotations?.title, t.name).toBe(t.title);
      expect(t.annotations?.readOnlyHint, t.name).toBe(true);
      if (t.name === "show_interface" || t.name === "sayshape_docs") {
        expect(t.annotations?.openWorldHint, t.name).toBe(false);
        expect(t.annotations?.destructiveHint, t.name).toBe(false);
      }
    }
  });

  it("names its icons, so clients and directories can show the logo", async () => {
    const client = await connect();
    expect(client.getServerVersion()?.icons).toEqual(ICONS);
  });

  it("tells the model when to use it, through the server instructions", async () => {
    const client = await connect();
    expect(client.getInstructions()).toMatch(/show_interface/);
  });

  it("says restyle requests don't change an interface, and that the interface's words are for the person", async () => {
    const client = await connect();
    expect(client.getInstructions()).toMatch(/theme and sizes come from the chat app, so a request to restyle one \(dark mode, bigger text\) doesn't change it/);
    expect(docsText([], ["chat"])).toMatch(/never how you made or checked it/);
    expect(guideText()).toMatch(/never how you made or checked it/);
  });

  it("carries a short quick start in show_interface: the syntax, every element's name and which to pick for what", async () => {
    setAdaptiveGuides(false);
    const client = await connect();
    const show = (await client.listTools()).tools.find((t) => t.name === "show_interface")!;
    expect(show.description).toContain(quickStart());
    for (const element of ["card", "table", "chart", "button", "each", "stepper", "date-picker"]) expect(show.description).toMatch(new RegExp(`\\b${element}\\b`));
    expect(show.description).toMatch(/sayshape_docs/);
    // Small enough to send with every call: about 1,350 tokens at most, against about 11,500 for the whole guide.
    // About half is the picks list, which is what lets a model choose kind=bullet or details unprompted.
    // (5,350 until range, map, has, is, contains, starts and ends joined the function names it lists: +46,
    // then 5,550 for the one line that teaches map(range(…)): +125, so models build rows from a formula.)
    expect(quickStart().length).toBeLessThan(5_550);
    // The longest, with data and MCP tools, too.
    expect(quickStart(true, true).length).toBeLessThan(5_550);
    expect(show.description).toMatch(/PICK BY WHAT YOU'RE SHOWING[\s\S]*against their targets[^\n]*: chart kind=bullet target=goal/);
    expect(guideText().length).toBeGreaterThan(20_000);
  });

  it("gives docs for just the elements and topics asked for, generated from the component definitions", async () => {
    const client = await connect();
    const docs = text(await client.callTool({ name: "sayshape_docs", arguments: { elements: ["table"], topics: ["actions"] } }));
    // A table brings its table-column along; nothing else comes with it.
    expect(docs).toMatch(/^ {2}table "<text>"/m);
    expect(docs).toMatch(/^ {2}table-column "<text>"/m);
    expect(docs).not.toMatch(/^ {2}stepper/m);
    expect(docs).toMatch(/ACTIONS/);
    expect(docs.length).toBeLessThan(guideText().length / 5);
  });

  it("says so when an element or topic doesn't exist, and lists the real ones", async () => {
    setAdaptiveGuides(false);
    const client = await connect();
    const docs = text(await client.callTool({ name: "sayshape_docs", arguments: { elements: ["piechart"], topics: ["css"] } }));
    expect(docs).toMatch(/No element called piechart\. The elements are:/);
    expect(docs).toMatch(/No topic called css\. Topics: expressions, actions, lists/);
  });

  it("gives the look, motion and pictures topics on demand, from the guide's own generators", () => {
    setAdaptiveGuides(false);
    expect(docsText([], ["look"])).toBe(lookGuide("full"));
    expect(docsText([], ["motion"])).toBe(motionGuide("full"));
    expect(docsText([], ["pictures"])).toBe(picturesGuide("full"));
    // The quick start only names them: their text costs nothing until a model asks.
    expect(quickStart()).toMatch(/Topics: [^\n]*look, motion, pictures/);
    expect(quickStart()).not.toContain("LOOK (optional)");
    // A widget file carries this server's engine and draws them; the CDN page's older engine doesn't.
    expect(docsText([], ["look"], false, false, true, true)).toBe(lookGuide("full"));
    expect(docsText([], ["look"], false, false, true, false)).toMatch(/^No topic called look\./);
    expect(quickStart(false, false, true)).not.toMatch(/\blook\b/);
  });

  it("returns the quick start when nothing is named", async () => {
    setAdaptiveGuides(false);
    const client = await connect();
    expect(text(await client.callTool({ name: "sayshape_docs", arguments: {} }))).toBe(quickStart());
  });

  it("sends the docs for an element along with the lines that went wrong", async () => {
    const client = await connect();
    const r = await client.callTool({ name: "show_interface", arguments: { spec: `card
  chart "Sales" kind=radar items=[] x=a y=b
` } });
    const t = text(r);
    expect(t).toMatch(/line 2/);
    expect(t).toMatch(/Docs for chart:/);
    expect(t).toMatch(/kind=<bar\|hbar\|line/);
  });

  it("accepts a valid spec and reports no problems", async () => {
    const client = await connect();
    const r = await client.callTool({ name: "show_interface", arguments: { spec: GOOD, title: "Hike" } });
    expect(r.isError).toBeFalsy();
    expect(text(r)).toMatch(/no problems/);
    expect(r.structuredContent).toMatchObject({ title: "Hike", errors: 0, warnings: 0 });
  });

  it("reports skipped lines with line numbers, so the model can fix them", async () => {
    const client = await connect();
    const spec = `card\n  button "Go" colour=red\n  sparkle "nope"\n`;
    const r = await client.callTool({ name: "show_interface", arguments: { spec } });
    const t = text(r);
    expect(t).toMatch(/line 3 \(error\)/);
    expect(t).toMatch(/sparkle/);
    expect(t).toMatch(/call show_interface again/);
    expect(r.structuredContent).toMatchObject({ errors: 1 });
  });

  it("says when there's nothing to fix, so the model doesn't call again over an ignored prop", async () => {
    const client = await connect();
    const r = await client.callTool({ name: "show_interface", arguments: { spec: `card\n  button "Go" colour=red on=inc:n\n` } });
    const t = text(r);
    expect(t).toMatch(/showing correctly/);
    expect(t).toMatch(/no need to call show_interface again/);
    expect(t).toMatch(/line 2 \(ignored\)/);
    expect(t).not.toMatch(/Docs for/);
    expect(r.structuredContent).toMatchObject({ toFix: 0 });
  });

  it("asks for a fix when a warning leaves the interface wrong: an unknown function or a bad choice", async () => {
    const client = await connect();
    const spec = `state rows=[{m: "Jan", v: 3}]\ncard\n  text "Best: {argmax(rows).m}"\n  chart "Sales" kind=radar items=rows x=m y=v\n`;
    const r = await client.callTool({ name: "show_interface", arguments: { spec } });
    const t = text(r);
    expect(t).toMatch(/2 problems leave part of this interface wrong/);
    expect(t).toMatch(/"being fixed" note/);
    expect(t).toMatch(/call show_interface again/);
    expect(t).toMatch(/Use first\(sort\(list, 'field', 'desc'\)\)/);
    expect(r.structuredContent).toMatchObject({ toFix: 2 });
  });

  it("tidies fences and typographic quotes instead of reporting them", async () => {
    const client = await connect();
    const r = await client.callTool({ name: "show_interface", arguments: { spec: "```sayshape\ncard\n  text “Hello”\n```" } });
    expect(text(r)).toMatch(/no problems/);
  });

  it("lists every expression function in the quick start, with the best-row pattern", () => {
    expect(quickStart()).toMatch(/Functions \(no others exist\): .*\bfirst\b.*\btake\b/);
    expect(quickStart()).toMatch(/first\(sort\(rows, 'revenue', 'desc'\)\)\.month/);
  });

  it("refuses an empty or oversized spec", async () => {
    const client = await connect();
    const empty = await client.callTool({ name: "show_interface", arguments: { spec: "" } });
    expect(empty.isError).toBe(true);
    const huge = await client.callTool({ name: "show_interface", arguments: { spec: "text \"x\"\n".repeat(MAX_SPEC_CHARS) } });
    expect(huge.isError).toBe(true);
  });

  it("serves the view as an MCP Apps HTML resource", async () => {
    const client = await connect();
    const { resources } = await client.listResources();
    expect(resources.map((r) => r.uri)).toContain(UI_URI);
    const { contents } = await client.readResource({ uri: UI_URI });
    expect(contents[0]).toMatchObject({ uri: UI_URI, mimeType: RESOURCE_MIME_TYPE });
    expect((contents[0] as { text: string }).text).toMatch(/<!doctype html>/);
    // The view's settings travel with it; without flags, no picker, Save image and Copy text on, and reports drawn.
    expect((contents[0] as { text: string }).text).toContain('<meta name="sayshape-view" content="picker=0&theme=system&save=1&copy=1&presets=1">');
    // It asks for clipboard writes, for Copy text; nothing else.
    expect(contents[0]?._meta).toMatchObject({ ui: { permissions: { clipboardWrite: {} } } });
    expect(Object.keys((contents[0]?._meta as { ui: { permissions: object } }).ui.permissions)).toEqual(["clipboardWrite"]);
    // No image hosts, so no CSP domains: the chat app's sandbox stays closed.
    expect((contents[0]?._meta as { ui: Record<string, unknown> }).ui.csp).toBeUndefined();
  });

  it("passes the view the flags it was started with", async () => {
    const server = createServer({ uiHtml: () => "<!doctype html><head></head>", view: { themePicker: true, theme: "neutral", saveImage: false, copyText: false } });
    const client = new Client({ name: "test", version: "1.0.0" }, UI_CLIENT);
    const [a, b] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(a), client.connect(b)]);
    const { contents } = await client.readResource({ uri: UI_URI });
    expect((contents[0] as { text: string }).text).toContain('content="picker=1&theme=neutral&save=0&copy=0&presets=1"');
  });

  it("passes the view its brand colors: one as accent=, a list as colors=", async () => {
    for (const [colors, tag] of [[["#e4572e"], "accent=e4572e"], [["#e4572e", "#2e86ab", "#f2c14e"], "colors=e4572e,2e86ab,f2c14e"]] as const) {
      const server = createServer({ uiHtml: () => "<!doctype html><head></head>", view: { themePicker: false, theme: "teal", colors: [...colors], saveImage: true, copyText: true } });
      const client = new Client({ name: "test", version: "1.0.0" }, UI_CLIENT);
      const [a, b] = InMemoryTransport.createLinkedPair();
      await Promise.all([server.connect(a), client.connect(b)]);
      const { contents } = await client.readResource({ uri: UI_URI });
      expect((contents[0] as { text: string }).text).toContain(`content="picker=0&theme=teal&${tag}&save=1&copy=1&presets=1"`);
    }
  });

  describe("--image-hosts", () => {
    const HOSTS =["images.unsplash.com", "*.img.example.com"];

    it("asks the chat app to allow images from just those hosts, and tells the view", async () => {
      const server = createServer({ uiHtml: () => "<!doctype html><head></head>", view: { themePicker: false, theme: "teal", saveImage: true, copyText: true, imageHosts: HOSTS } });
      const client = new Client({ name: "test", version: "1.0.0" }, UI_CLIENT);
      const [a, b] = InMemoryTransport.createLinkedPair();
      await Promise.all([server.connect(a), client.connect(b)]);
      const { contents } = await client.readResource({ uri: UI_URI });
      expect((contents[0] as { text: string }).text).toContain("&images=images.unsplash.com,*.img.example.com");
      expect((contents[0]?._meta as { ui: Record<string, unknown> }).ui.csp).toEqual({ resourceDomains: ["https://images.unsplash.com", "https://*.img.example.com"] });
      expect(imageCsp([])).toBeUndefined();
    });

    it("tells the model which hosts work, only once they're set", () => {
      try {
        expect(guideText()).not.toMatch(/Images only load from these hosts/);
        expect(docsText(["image"], [])).not.toMatch(/Images only load from these hosts/);
        setImageHosts(HOSTS);
        expect(guideText()).toMatch(/Images only load from these hosts: images\.unsplash\.com, \*\.img\.example\.com\./);
        expect(docsText(["image"], [])).toMatch(/^- Images only load from these hosts: images\.unsplash\.com/m);
        // Docs for other elements stay as they were.
        expect(docsText(["chart"], [])).not.toMatch(/Images only load from these hosts/);
      } finally {
        setImageHosts([]);
      }
    });
  });

  it("never throws on hostile input", () => {
    for (const spec of ["\u0000", "card\n".repeat(200) + "  ".repeat(500) + "text", "{constructor.constructor('x')()}", "state a={b}\nderive b={a}\n"]) {
      expect(() => checkSpec(spec)).not.toThrow();
    }
  });

  describe("the same interface twice", () => {
    const show = (client: Client, spec: string) => client.callTool({ name: "show_interface", arguments: { spec } });

    it("tells the model a repeat is already showing, and marks it so the view hides it", async () => {
      const client = await connect();
      expect((await show(client, GOOD)).structuredContent).toMatchObject({ repeat: false });
      const again = await show(client, GOOD);
      expect(again.isError).toBeFalsy();
      expect(text(again)).toBe(REPEAT_TEXT);
      expect(again.structuredContent).toMatchObject({ repeat: true, toFix: 0 });
    });

    it("counts blank lines and trailing spaces as the same interface", async () => {
      const client = await connect();
      await show(client, GOOD);
      const spaced = GOOD.split("\n").map((l) => l + "  ").join("\n\n");
      expect((await show(client, spaced)).structuredContent).toMatchObject({ repeat: true });
    });

    it("shows a changed interface as usual", async () => {
      const client = await connect();
      await show(client, GOOD);
      const r = await show(client, GOOD.replace("Weekend hike", "Weekend trip"));
      expect(r.structuredContent).toMatchObject({ repeat: false });
      expect(text(r)).toMatch(/no problems/);
    });

    it("shows a corrected interface after one that needed fixing", async () => {
      const client = await connect();
      const broken = `card\n  sparkle "nope"\n  text "Hi"\n`;
      expect((await show(client, broken)).structuredContent).toMatchObject({ toFix: 1, repeat: false });
      // The same flawed spec again isn't hidden: it still needs fixing.
      expect((await show(client, broken)).structuredContent).toMatchObject({ toFix: 1, repeat: false });
      expect((await show(client, `card\n  text "Hi"\n`)).structuredContent).toMatchObject({ toFix: 0, repeat: false });
    });

    it("shows it again once enough time has passed", async () => {
      let t = 1_000;
      const client = await connect(() => t);
      await show(client, GOOD);
      t += REPEAT_WINDOW_MS + 1;
      expect((await show(client, GOOD)).structuredContent).toMatchObject({ repeat: false });
    });

    it("keeps each server's last interface to itself", async () => {
      const a = await connect(), b = await connect();
      await show(a, GOOD);
      expect((await show(b, GOOD)).structuredContent).toMatchObject({ repeat: false });
    });

    it("counts a repeat only within the same turn, since one stdio server serves every chat", async () => {
      // A model repeating itself does so within seconds; another chat asking for the same interface a few
      // minutes later must see it, not "already showing".
      expect(REPEAT_WINDOW_MS).toBeLessThanOrEqual(2 * 60_000);
      let t = 1_000;
      const client = await connect(() => t);
      await show(client, GOOD);
      t += 30_000;
      expect((await show(client, GOOD)).structuredContent).toMatchObject({ repeat: true });
      t += 3 * 60_000;
      expect((await show(client, GOOD)).structuredContent).toMatchObject({ repeat: false });
    });

    it("treats different datasets as different interfaces", () => {
      expect(interfaceKey("table items=s\n", { s: "d1" })).not.toBe(interfaceKey("table items=s\n", { s: "d2" }));
      expect(interfaceKey("a\n\n  b  \n", {})).toBe(interfaceKey("a\n  b\n", {}));
    });
  });
});

// Slack draws a view only when the call's result names it; the tool definition isn't enough there.
describe("the view named on the result", () => {
  const show = async (client: Client, spec: string) => (await client.callTool({ name: "show_interface", arguments: { spec } }))._meta;

  it("names it on a drawn interface", async () => {
    expect(await show(await connect(), GOOD)).toEqual({ ui: { resourceUri: UI_URI } });
  });

  it("leaves it off results the view folds away (a repeat, problems to fix) and off refusals", async () => {
    const client = await connect();
    await show(client, GOOD);
    expect(await show(client, GOOD)).toBeUndefined();
    expect(await show(client, `card\n  sparkle "nope"\n`)).toBeUndefined();
    expect(await show(client, "")).toBeUndefined();
  });

  it("leaves it off a text-only client's result", async () => {
    const server = createServer({ uiHtml: () => "" });
    const client = new Client({ name: "text-only", version: "1.0.0" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(a), client.connect(b)]);
    expect(await show(client, GOOD)).toBeUndefined();
  });
});

describe("the chat topic and emit:", () => {
  const SENT_NOW = /you also receive the exact action name/;

  it("says a press reaches the model, for clients that draw views", () => {
    expect(docsText([], ["chat"])).toMatch(SENT_NOW);
  });

  it("says not to use emit: for a client that can't draw views", () => {
    const chat = docsText([], ["chat"], false, false, true);
    expect(chat).toContain(NO_EMIT);
    expect(chat).not.toMatch(SENT_NOW);
    // The rest of the topic is unchanged.
    expect(chat).toContain("Output only the spec");
  });

  it("says a press is saved for the next turn, with a host adapter", () => {
    const chat = docsText([], ["chat"], false, false, true, true, true);
    expect(chat).toContain(PRESSES_SAVED);
    expect(chat).not.toContain(NO_EMIT);
    expect(chat).not.toMatch(SENT_NOW);
  });
});
