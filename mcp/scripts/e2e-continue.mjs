// End-to-end check of continue_interface with the built server over stdio and the built view in
// Chromium, inside sandboxed iframes driven by the MCP Apps host bridge (test/host/host.ts):
// show an interface, move its slider, read it with read_interface, continue it with an added chart
// and the values read, and draw the continuation in a second view from the result's _meta alone.
// A result without _meta says so on screen; a refused continuation folds away; the first view is
// left as it is when views don't share browser storage, and folds to "Continued below" when they
// do (also when shown again, as after reopening a chat). --no-continue-interface turns it all off.
//
//   npm run build && node scripts/e2e-continue.mjs     screenshots go to e2e-output/
import { mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { build } from "vite";
import { chromium } from "@playwright/test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const out = here("../e2e-output/");
mkdirSync(out, { recursive: true });
const dist = process.env.SAYSHAPE_MCP_DIST ?? here("../dist/");
const serverJs = join(dist, "server.js");

await build({
  logLevel: "warn",
  configFile: false,
  build: { outDir: out + "host-continue", emptyOutDir: true, lib: { entry: here("../test/host/host.ts"), name: "TestHost", formats: ["iife"], fileName: () => "host.js" } },
});
const hostJs = readFileSync(out + "host-continue/host.js", "utf8");

const failures = [];
const check = (ok, what) => { console.log(`${ok ? "✓" : "✗"} ${what}`); if (!ok) failures.push(what); };
const textOf = (r) => r?.content?.[0]?.text ?? "";
// A client that draws MCP Apps views, as Claude Desktop connects.
const UI = { capabilities: { extensions: { "io.modelcontextprotocol/ui": { mimeTypes: ["text/html;profile=mcp-app"] } } } };
async function connect(extra = []) {
  const client = new Client({ name: "e2e-continue", version: "1.0.0" }, UI);
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [serverJs, "--no-config", ...extra], stderr: "pipe" }));
  return client;
}

const SPEC = `state price=120 deals=[{name: "Fleet", amount: 48}, {name: "Claims", amount: 125}, {name: "Sensors", amount: 36}]
card
  text "Pipeline" style=title
  slider "Up to {price}" bind=price min=20 max=300 step=10
  stat label="Deals" value={len(deals)}
`;
const CHART = { old_text: '  stat label="Deals" value={len(deals)}\n', new_text: '  stat label="Deals" value={len(deals)}\n  chart "Deal size" kind=bar items=deals x=name y=amount\n' };

const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src data:">`;
const listen = `<script>document.addEventListener("securitypolicyviolation", (e) => console.error("Content Security Policy blocked " + e.violatedDirective))</script>`;

const browser = await chromium.launch();
async function newPage() {
  const page = await browser.newPage({ viewport: { width: 680, height: 1400 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.route("https://host.test/", (route) => route.fulfill({ contentType: "text/html", body: `<!doctype html><body style="margin:20px;background:#fff"><script>${hostJs}</script></body>` }));
  await page.goto("https://host.test/");
  return { page, errors };
}
/** Mount a view, send it a call's input and result, and return its index in window.hosts. */
async function view(page, html, input, result, sameOrigin = false) {
  const i = await page.evaluate(({ html, sameOrigin }) => { window.TestHost.mount(html, "light", undefined, true, false, false, sameOrigin); return window.hosts.length - 1; }, { html, sameOrigin });
  await page.evaluate((i) => window.hosts[i].ready, i);
  await page.evaluate(({ i, input }) => window.hosts[i].bridge.sendToolInput({ arguments: input }), { i, input });
  await page.evaluate(({ i, result }) => window.hosts[i].bridge.sendToolResult(result), { i, result });
  await page.waitForTimeout(500);
  return i;
}
const read = (page, i) => page.evaluate((i) => window.hosts[i].bridge.callTool({ name: "read_interface", arguments: {} }), i);
const height = (page, i) => page.evaluate((i) => Math.max(0, ...window.hosts[i].sizes.slice(-1)), i);
const frameOf = (page, i) => page.frames().filter((f) => f !== page.mainFrame())[i];

try {
  const client = await connect();
  const names = (await client.listTools()).tools.map((t) => t.name);
  check(names.includes("continue_interface"), `the local server offers continue_interface (${names.join(", ")})`);
  const viewHtml = (await client.readResource({ uri: "ui://sayshape/interface.html" })).contents[0].text;
  check(/name="sayshape-view" content="[^"]*cont=1/.test(viewHtml), "the view is told continuing is on (cont=1)");
  const html = viewHtml.replace(/<head>/i, `<head>${csp}${listen}`);

  const first = await client.callTool({ name: "show_interface", arguments: { spec: SPEC, title: "Pipeline" } });
  const id = first.structuredContent?.id;
  check(typeof id === "string" && textOf(first).includes(`Interface id: ${id}.`), `show_interface gives the interface an id (${id})`);

  // Views that don't share browser storage (an opaque origin each).
  const { page, errors } = await newPage();
  const a = await view(page, html, { spec: SPEC, title: "Pipeline" }, first);
  await frameOf(page, a).getByRole("slider").focus();
  for (let k = 0; k < 3; k++) await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(100);
  const readA = await read(page, a);
  check(readA.structuredContent?.id === id && readA.structuredContent?.state?.price === 150, `read_interface gives the id and the moved slider (${JSON.stringify(readA.structuredContent?.state?.price)})`);
  const before = await height(page, a);

  const args = { id, edits: [CHART], state: readA.structuredContent.state };
  const next = await client.callTool({ name: "continue_interface", arguments: args });
  const newId = next.structuredContent?.id;
  check(!next.isError && /^Shown below as interface \w+, continued from \w+ with 1 edit\.\nKept the person's values for price, deals\.$/.test(textOf(next)), `continue_interface keeps the values (${textOf(next).replace(/\n/g, " / ")})`);
  check(!textOf(next).includes("slider") && !JSON.stringify(next.structuredContent).includes("slider"), "the new spec is not in the text or structuredContent");
  const b = await view(page, html, args, next);
  const readB = await read(page, b);
  check(readB.structuredContent?.id === newId && readB.structuredContent?.spec.includes('chart "Deal size"'), "the new view draws the continued spec, from _meta");
  check(readB.structuredContent?.state?.price === 150, `and the slider is where the person left it (${readB.structuredContent?.state?.price})`);
  check((await height(page, b)) > before + 100, `the chart is drawn (${before}px → ${await height(page, b)}px)`);
  const stillA = await read(page, a);
  check(stillA.structuredContent?.spec === SPEC, "without shared storage, the first view is left as it is");

  const bare = { ...next, _meta: undefined };
  const c = await view(page, html, args, bare);
  const readC = await read(page, c);
  check(/can't be drawn here/.test(readC.structuredContent?.spec ?? "") && (await height(page, c)) > 40, "a result without _meta says so on screen, not a blank view");

  const refused = await client.callTool({ name: "continue_interface", arguments: { id: "nope2345", edits: [CHART] } });
  check(refused.isError === true && /Send the whole spec with show_interface\.$/.test(textOf(refused)), `an unknown id is refused (${textOf(refused)})`);
  const d = await view(page, html, { id: "nope2345", edits: [CHART] }, refused);
  const readD = await read(page, d);
  check(readD.isError === true && (await height(page, d)) < 20, `a refused continuation folds away (${await height(page, d)}px; read_interface: ${textOf(readD)})`);
  await page.screenshot({ path: out + "continue-1-separate.png", fullPage: true });
  check(errors.length === 0, `no errors in the page${errors.length ? ": " + errors.join(" | ") : ""}`);

  // Views that share browser storage: the first folds to one line, also when shown again (a reopened chat).
  const shared = await newPage();
  const a2 = await view(shared.page, html, { spec: SPEC, title: "Pipeline" }, first, true);
  await view(shared.page, html, args, next, true);
  await shared.page.waitForTimeout(300);
  check(textOf(await read(shared.page, a2)) === `This interface was continued below as ${newId}; read that one.`, "with shared storage, the first view folds to \"Continued below\"");
  check((await height(shared.page, a2)) < 80, `to one line (${await height(shared.page, a2)}px)`);
  const a3 = await view(shared.page, html, { spec: SPEC, title: "Pipeline" }, first, true);
  check(/continued below/.test(textOf(await read(shared.page, a3))), "and stays folded when shown again, as in a reopened chat");
  await shared.page.screenshot({ path: out + "continue-2-shared.png", fullPage: true });
  check(shared.errors.length === 0, `no errors in the shared page${shared.errors.length ? ": " + shared.errors.join(" | ") : ""}`);
  await client.close();

  // --no-continue-interface: no tool, no ids, and the view isn't told.
  const off = await connect(["--no-continue-interface"]);
  const offNames = (await off.listTools()).tools.map((t) => t.name);
  const offShown = await off.callTool({ name: "show_interface", arguments: { spec: SPEC } });
  const offHtml = (await off.readResource({ uri: "ui://sayshape/interface.html" })).contents[0].text;
  check(!offNames.includes("continue_interface") && offShown.structuredContent?.id === undefined && !/cont=1/.test(offHtml), "--no-continue-interface: no tool, no id, no cont=1");
  await off.close();
} finally {
  await browser.close();
}

if (failures.length) {
  console.error(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
console.log(`\nAll checks passed. Screenshots in ${out}`);
