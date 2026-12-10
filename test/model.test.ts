import { render } from "../src/testing";
import { describe, expect, it } from "vitest";
import { coreComponents } from "../src/components";
import { generateSpec, sayShapeLineTest, ModelError, streamChat, tidySpec, type ChatMessage } from "../src/model";
import { SpecFilter } from "../src/model/clean";
import { Registry } from "../src/registry";
import { fakeModel, type Reply } from "./fake-model";

const registry = new Registry(coreComponents);
const config = { url: "http://model.test/v1", model: "test-model" };

const good = `card\n  text "Cabin" style=title\n  button "Book" on=emit:book\n`;

describe("SpecFilter", () => {
  const isSayShape = sayShapeLineTest((n) => registry.has(n));
  const run = (chunks: string[]) => {
    const f = new SpecFilter(isSayShape);
    let text = "", resets = 0;
    for (const c of chunks) { const o = f.push(c); if (o.reset) { resets++; text = ""; } text += o.text; }
    const o = f.end();
    if (o.reset) { resets++; text = ""; }
    return { text: text + o.text, resets, thinking: f.thinkingChars };
  };

  it("passes plain SayShape through, line by line", () => {
    expect(run([good]).text).toBe(good);
    expect(run(good.split("")).text).toBe(good);
  });

  it("drops thinking blocks, even split across chunks", () => {
    const raw = `<think>\nThe user wants a card.\nI'll add a button.\n</think>\n\n${good}`;
    for (const size of [1, 3, 8, 1000]) {
      const chunks = raw.match(new RegExp(`[\\s\\S]{1,${size}}`, "g"))!;
      const r = run(chunks);
      expect(r.text, `chunks of ${size}`).toBe(good);
      expect(r.thinking).toBeGreaterThan(20);
    }
  });

  it("starts over when thinking only closes (no opening tag)", () => {
    const r = run(["text \"maybe this\"\nhmm, better a card\n</think>\n", good]);
    expect(r.text).toBe(good);
    expect(r.resets).toBe(1);
  });

  it("drops code fences and chatter before the spec", () => {
    expect(run([`Here's your interface:\n\n\`\`\`sayshape\n${good}\`\`\`\n`]).text).toBe(good);
  });

  it("keeps the last line without a newline", () => {
    expect(run(["card\n  text \"Hi\""]).text).toBe(`card\n  text "Hi"\n`);
  });

  it("preserves a leading derived declaration, including across chunks", () => {
    const spec = 'derive total={2 * 3}\ntext "{total}"\n';
    expect(run(spec.split("")).text).toBe(spec);
    expect(render(run([spec]).text).text()).toEqual(["6"]);
  });

  it("joins a state value spread over several lines, as models write long lists", () => {
    const raw = `state picked="" trails=[
    {name: "Four Peaks", miles: 12, note: "a ] in text"},

    {name: "Papago", miles: 3}
]
card
  each items=trails as=t
    text "{t.name}"
`;
    const joined = `state picked="" trails=[ {name: "Four Peaks", miles: 12, note: "a ] in text"},  {name: "Papago", miles: 3} ]\ncard\n  each items=trails as=t\n    text "{t.name}"\n`;
    for (const size of [1, 5, 1000]) {
      const chunks = raw.match(new RegExp(`[\\s\\S]{1,${size}}`, "g"))!;
      expect(run(chunks).text, `chunks of ${size}`).toBe(joined);
    }
    const ui = render(joined);
    expect(ui.diagnostics).toEqual([]);
    expect(ui.text()).toEqual(["Four Peaks", "Papago"]);
  });

  it("passes an unclosed state value on unchanged when it never closes", () => {
    expect(run(["state xs=[1,\n2,\n"]).text).toBe("state xs=[1,\n2,\n");
  });

  it("recognises how a spec can start", () => {
    expect(["state n=0", "derive total={2 * 3}", "# comment", "card", 'text "Hi"', "screen name=a"].every(isSayShape)).toBe(true);
    expect(["Here is", "Card for you:", "stated plainly", "texts", ""].some(isSayShape)).toBe(false);
  });
});

describe("streamChat", () => {
  it("posts an OpenAI-style streaming request with the key", async () => {
    const m = fakeModel([{ content: ["hi"] }]);
    const parts = [];
    for await (const p of streamChat({ ...config, apiKey: "sk-test" }, [{ role: "user", content: "x" }], { fetch: m.fetch })) parts.push(p);
    expect(parts).toEqual([{ kind: "content", text: "hi" }]);
    expect(m.requests[0]!.url).toBe("http://model.test/v1/chat/completions");
    expect(m.requests[0]!.headers.Authorization).toBe("Bearer sk-test");
    expect(m.requests[0]!.body).toMatchObject({ model: "test-model", stream: true });
  });

  it("sends no Authorization header without a key", async () => {
    const m = fakeModel([{ content: ["hi"] }]);
    for await (const _ of streamChat(config, [], { fetch: m.fetch })) { /* drain */ }
    expect(m.requests[0]!.headers.Authorization).toBeUndefined();
  });

  it("separates reasoning sent in its own field, and records usage", async () => {
    const m = fakeModel([{ reasoning: ["thinking…"], content: ["card\n"], usage: { prompt_tokens: 900, completion_tokens: 12 } }]);
    const usage = {};
    const parts = [];
    for await (const p of streamChat(config, [], { fetch: m.fetch, usage })) parts.push(p);
    expect(parts).toEqual([{ kind: "reasoning", text: "thinking…" }, { kind: "content", text: "card\n" }]);
    expect(usage).toEqual({ promptTokens: 900, completionTokens: 12 });
  });

  it("marks the system prompt for caching only when asked", async () => {
    const messages: ChatMessage[] = [{ role: "system", content: "GUIDE" }, { role: "user", content: "a form" }];
    const drain = async (cache?: true | "1h") => {
      const m = fakeModel([{ content: ["card\n"] }]);
      for await (const _ of streamChat({ ...config, cache }, messages, { fetch: m.fetch })) { /* drain */ }
      return m.requests[0]!.body.messages as unknown[];
    };
    expect(await drain()).toEqual(messages);
    expect(await drain(true)).toEqual([
      { role: "system", content: [{ type: "text", text: "GUIDE", cache_control: { type: "ephemeral" } }] },
      { role: "user", content: "a form" },
    ]);
    expect((await drain("1h"))[0]).toEqual({ role: "system", content: [{ type: "text", text: "GUIDE", cache_control: { type: "ephemeral", ttl: "1h" } }] });
  });

  it("records cache reads and writes in any of the shapes servers use", async () => {
    const read = async (u: Record<string, unknown>) => {
      const m = fakeModel([{ content: ["card\n"], usage: u }]);
      const usage = {};
      for await (const _ of streamChat(config, [], { fetch: m.fetch, usage })) { /* drain */ }
      return usage;
    };
    // OpenAI: reads only.
    expect(await read({ prompt_tokens: 11000, completion_tokens: 150, prompt_tokens_details: { cached_tokens: 10496 } }))
      .toEqual({ promptTokens: 11000, completionTokens: 150, cachedTokens: 10496 });
    // OpenRouter: reads and writes.
    expect(await read({ prompt_tokens: 11000, completion_tokens: 150, prompt_tokens_details: { cached_tokens: 0, cache_write_tokens: 10500 } }))
      .toEqual({ promptTokens: 11000, completionTokens: 150, cachedTokens: 0, cacheWriteTokens: 10500 });
    // Anthropic's own field names.
    expect(await read({ prompt_tokens: 11000, completion_tokens: 150, cache_read_input_tokens: 10500, cache_creation_input_tokens: 0 }))
      .toEqual({ promptTokens: 11000, completionTokens: 150, cachedTokens: 10500, cacheWriteTokens: 0 });
    // Not reported: unknown, not zero.
    expect(await read({ prompt_tokens: 11000, completion_tokens: 150 })).toEqual({ promptTokens: 11000, completionTokens: 150 });
  });

  it("explains server errors and unreachable servers", async () => {
    const failing = (async () => new Response("model not loaded", { status: 404, statusText: "Not Found" })) as unknown as typeof fetch;
    await expect(streamChat(config, [], { fetch: failing }).next()).rejects.toThrow(/answered 404 Not Found: model not loaded/);
    const down = (async () => { throw new TypeError("fetch failed"); }) as unknown as typeof fetch;
    await expect(streamChat(config, [], { fetch: down }).next()).rejects.toThrow(/Couldn't reach the model at http:\/\/model\.test\/v1\/chat\/completions\. Is the server running\?/);
    const err = await streamChat(config, [], { fetch: failing }).next().catch((e) => e);
    expect(err).toBeInstanceOf(ModelError);
  });
});

describe("generateSpec", () => {
  it("finds the spec inside thinking that was never closed, when the answer is empty", async () => {
    const spec = `card\n  text "Tents" style=title\n`;
    for (const reply of [
      { reasoning: ["The user wants tents.\n", spec], content: [] },
      { content: [`<think>\nShort plan.\n${spec}`] },
    ] as Reply[]) {
      const { fetch } = fakeModel([reply]);
      const shown: string[] = [];
      const r = await generateSpec({ config, registry, request: "tents", fetch, onText: (t) => shown.push(t) });
      expect(r.spec).toBe(spec);
      expect(r.first.recovered).toBe(true);
      expect(shown.join("")).toBe(spec);
    }
  });

  it("doesn't recover anything when there was a real answer", async () => {
    const { fetch } = fakeModel([{ reasoning: ["card\n"], content: [good] }]);
    const r = await generateSpec({ config, registry, request: "x", fetch });
    expect(r.spec).toBe(good);
    expect(r.first.recovered).toBe(false);
  });

  it("streams clean lines and returns a valid spec without repairing", async () => {
    const m = fakeModel([{ content: ["<think>plan</think>\n", "card\n  text \"Ca", "bin\" style=title\n", "  button \"Book\" on=emit:book\n"] }]);
    const texts: string[] = [];
    const r = await generateSpec({ config, registry, request: "a cabin booking card", fetch: m.fetch, onText: (t) => texts.push(t) });
    expect(r.spec).toBe(good);
    expect(texts.join("")).toBe(good);
    expect(r.diagnostics).toEqual([]);
    expect(r.repair).toBeUndefined();
    expect(m.requests).toHaveLength(1);
    expect(r.first.thinkingChars).toBeGreaterThan(0);
  });

  it("sends the guide as the system message and the request as the user message", async () => {
    const m = fakeModel([{ content: [good] }]);
    await generateSpec({ config, registry, request: "a card", userSuffix: "/no_think", guide: { notes: "A cabin rental site." }, fetch: m.fetch });
    const [system, user] = m.requests[0]!.body.messages;
    expect(system!.role).toBe("system");
    expect(system!.content).toMatch(/^You write user interfaces in SayShape/);
    expect(system!.content).toContain("A cabin rental site.");
    expect(user).toEqual({ role: "user", content: "a card\n\n/no_think" });
  });

  it("asks once for a fix, listing the problems, and uses the fixed spec", async () => {
    const m = fakeModel([
      { content: [`card\n  button "Buy" color=red\n  sparkle "x"\n`] },
      { content: [`card\n  button "Buy" variant=danger\n`] },
    ]);
    const phases: string[] = [];
    const resets: string[] = [];
    const r = await generateSpec({ config, registry, request: "a red buy button", fetch: m.fetch, onPhase: (p) => phases.push(p), onReset: (why) => resets.push(why) });
    expect(r.first.diagnostics.length).toBe(2);
    expect(r.spec).toBe(`card\n  button "Buy" variant=danger\n`);
    expect(r.diagnostics).toEqual([]);
    expect(resets).toEqual(["repair"]);
    expect(phases).toContain("repairing");
    const fixMsg = m.requests[1]!.body.messages.at(-1)!;
    expect(fixMsg.content).toMatch(/Line 2 \(warning\): "button" has no prop "color"/);
    expect(fixMsg.content).toMatch(/Line 3 \(error\): Unknown element "sparkle"/);
    expect(m.requests[1]!.body.messages.at(-2)).toEqual({ role: "assistant", content: `card\n  button "Buy" color=red\n  sparkle "x"\n` });
  });

  it("keeps the first spec if the fix is worse", async () => {
    const m = fakeModel([{ content: [`card\n  button "Buy" color=red\n`] }, { content: [`nonsense\nmore nonsense\n`] }]);
    const r = await generateSpec({ config, registry, request: "x", fetch: m.fetch });
    expect(r.spec).toBe(`card\n  button "Buy" color=red\n`);
    expect(r.repair).toBeDefined();
  });

  it("can repair only on errors, or never", async () => {
    const warnOnly = [{ content: [`button "Buy" color=red\n`] }, { content: [good] }];
    let m = fakeModel(warnOnly);
    await generateSpec({ config, registry, request: "x", fetch: m.fetch, repairOn: "errors" });
    expect(m.requests).toHaveLength(1);
    m = fakeModel([{ content: [`sparkle\n`] }]);
    await generateSpec({ config, registry, request: "x", fetch: m.fetch, repairOn: "never" });
    expect(m.requests).toHaveLength(1);
  });

  it("adds the app's own checks to the parser's, and repairs on them with their message", async () => {
    const noData = (spec: string) => (/\bdata\b/.test(spec) ? [] : [{ line: 1, severity: "error" as const, message: "Read the spreadsheet as data" }]);
    const m = fakeModel([{ content: [`text "Hello"\n`] }, { content: [`text "{len(data)} rows"\n`] }]);
    const r = await generateSpec({ config, registry, request: "x", fetch: m.fetch, stateNames: ["data"], check: noData, repairOn: "errors" });
    expect(m.requests).toHaveLength(2);
    expect(m.requests[1]!.body.messages.at(-1)!.content).toContain("Read the spreadsheet as data");
    expect(r.first.diagnostics).toEqual([{ line: 1, severity: "error", message: "Read the spreadsheet as data" }]);
    expect(r.spec).toBe(`text "{len(data)} rows"\n`);
    expect(r.diagnostics).toEqual([]);
  });

  it("measures time to the first token and the first SayShape line", async () => {
    let t = 0;
    const m = fakeModel([{ reasoning: ["hmm"], content: ["card\n"] }]);
    const r = await generateSpec({ config, registry, request: "x", fetch: m.fetch, now: () => (t += 10) });
    expect(r.timings.firstTokenMs).toBeGreaterThan(0);
    expect(r.timings.firstLineMs).toBeGreaterThan(r.timings.firstTokenMs!);
    expect(r.timings.totalMs).toBeGreaterThanOrEqual(r.timings.firstLineMs!);
  });

  it("passes the server's thinking on as it streams, and never draws it", async () => {
    const m = fakeModel([{ reasoning: ["The user wants ", "a card."], content: ["card\n"] }]);
    const thoughts: string[] = [];
    const text: string[] = [];
    const r = await generateSpec({ config, registry, request: "x", fetch: m.fetch, onThinking: (t) => thoughts.push(t), onText: (t) => text.push(t) });
    expect(thoughts).toEqual(["The user wants ", "a card."]);
    expect(text.join("")).toBe("card\n");
    expect(r.spec).toBe("card\n");
  });

  it("carries history for follow-up requests", async () => {
    const m = fakeModel([{ content: [good] }, { content: [good] }]);
    const first = await generateSpec({ config, registry, request: "a card", fetch: m.fetch });
    await generateSpec({ config, registry, request: "make it shorter", history: first.messages.slice(1), fetch: m.fetch });
    const msgs = m.requests[1]!.body.messages.map((x) => [x.role, x.content.split("\n")[0]]);
    expect(msgs).toEqual([
      // No guide given: adaptive guides, so the map is the system prompt and the history follows it.
      ["system", expect.stringMatching(/^HOW SAYSHAPE FITS TOGETHER/)],
      ["user", "a card"],
      ["assistant", "card"],
      ["user", "make it shorter"],
    ]);
  });
});

describe("tidySpec", () => {
  it("drops fence lines and straightens typographic quotes used as delimiters", () => {
    expect(tidySpec("```sayshape\ncard\n  text “Hi”\n```\n")).toBe('card\n  text "Hi"\n');
  });

  it("keeps typographic quotes inside straight-quoted text", () => {
    expect(tidySpec('text "He said “hi”"\n')).toBe('text "He said “hi”"\n');
  });

  it("works line by line, so the complete lines of a stream tidy to a prefix of the whole", () => {
    const whole = "```\ncard\n  text “A”\n  text “B”\n```\n";
    for (let cut = 0; cut <= whole.length; cut++) {
      const done = whole.slice(0, whole.lastIndexOf("\n", cut - 1) + 1);
      expect(tidySpec(whole).startsWith(tidySpec(done))).toBe(true);
    }
  });
});
