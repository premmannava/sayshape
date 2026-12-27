// End-to-end check of the built view in a real browser, inside a sandboxed
// iframe driven by the MCP Apps host bridge, the way Claude or ChatGPT run it:
// handshake, streamed tool input, the final spec, theme changes, resizing, and
// an emit: action arriving back as a message.
//
//   npm run build && npm run test:e2e        screenshots go to e2e-output/
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { build } from "vite";
import { chromium } from "@playwright/test";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const out = here("../e2e-output/");
mkdirSync(out, { recursive: true });

// SAYSHAPE_MCP_DIST points the check at another build, such as the one inside an installed npm package.
const dist = process.env.SAYSHAPE_MCP_DIST ?? here("../dist/");
const uiHtml = readFileSync(join(dist, "ui.html"), "utf8");
if (/\b(src|href)=["']https?:/i.test(uiHtml)) throw new Error("ui.html loads something from another origin");

await build({
  logLevel: "warn",
  configFile: false,
  build: {
    outDir: out + "host",
    emptyOutDir: true,
    lib: { entry: here("../test/host/host.ts"), name: "TestHost", formats: ["iife"], fileName: () => "host.js" },
  },
});
const hostJs = readFileSync(out + "host/host.js", "utf8");

const SPEC = `state hikers=3 days=2
state gear=[{id: 1, item: "Tent", kg: 2.4}, {id: 2, item: "Stove", kg: 0.6}, {id: 3, item: "Water filter", kg: 0.3}]
derive water={hikers * days * 3}
card
  text "Weekend hike planner" style=title
  text "Numbers update as you change the trip." tone=muted
  row
    stepper "Hikers" bind=hikers min=1 max=12
    stepper "Days" bind=days min=1 max=7
  grid min=140 gap=10
    stat label="Water to carry" value="{water} L" tone=accent
    stat label="Gear items" value={len(gear)}
  chart "Gear weight (kg)" kind=bar items=gear x=item y=kg
  button "Plan this trip" on=emit:plan_trip:{hikers}
`;

const failures = [];
const check = (ok, what) => { console.log(`${ok ? "✓" : "✗"} ${what}`); if (!ok) failures.push(what); };
const frameBackground = async (page) => {
  const frame = page.frames().find((f) => f !== page.mainFrame());
  return frame.evaluate(() => getComputedStyle(document.querySelector("#sayshape")).backgroundColor);
};
const colorPixels = (frame, selector, rgb) => frame.evaluate(({ selector, rgb }) => {
  const c = document.querySelector(selector);
  const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
  let count = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i] === rgb[0] && d[i + 1] === rgb[1] && d[i + 2] === rgb[2] && d[i + 3] > 0) count++;
  return count;
}, { selector, rgb });

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 680, height: 900 }, deviceScaleFactor: 2 });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  // Served from an https address, like a real chat app, so the page is a secure context and has a clipboard.
  await page.route("https://host.test/", (route) => route.fulfill({ contentType: "text/html", body: `<!doctype html><body style="margin:20px;font-family:sans-serif;background:#fff"><script>${hostJs}</script></body>` }));
  await page.goto("https://host.test/");
  // The same Content Security Policy chat apps give the view: inline scripts and styles, no eval.
  // A violation is logged as a console error, so "no errors in the page" catches it.
  const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src data:">`;
  const listen = `<script>document.addEventListener("securitypolicyviolation", (e) => console.error("Content Security Policy blocked " + e.violatedDirective))</script>`;
  // Started with --theme-picker, as the server would write it into the view.
  const withPicker = uiHtml.replace(/<head>/i, `<head><meta name="sayshape-view" content="picker=1&theme=teal&save=1">`);
  const strict = withPicker.replace(/<head>/i, `<head>${csp}${listen}`);
  check(strict !== withPicker, "the view runs under a strict Content Security Policy");
  // This host can download files, so the view offers "Save image" beside the theme picker,
  // and it grants the clipboard access the view asks for, so "Copy text" can write.
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.evaluate((html) => window.TestHost.mount(html, "light", undefined, false, true, true), strict);
  await page.evaluate(() => window.host.ready);
  check(true, "the view completed the MCP Apps handshake");

  // Stream the tool input a few lines at a time, the way a client forwards a model's tool call.
  const lines = SPEC.split("\n");
  for (let n = 1; n <= lines.length; n++) {
    const partial = lines.slice(0, n).join("\n") + (n < lines.length ? "\n" : "");
    await page.evaluate((spec) => window.host.bridge.sendToolInputPartial({ arguments: { spec } }), partial);
    await page.waitForTimeout(40);
    if (n === 8) await page.screenshot({ path: out + "1-streaming.png" });
  }
  // Sent with the fences and typographic quotes models slip into; the view tidies them like the server.
  await page.evaluate((spec) => window.host.bridge.sendToolInput({ arguments: { spec } }), "```\n" + SPEC.replace('"Weekend hike planner"', "“Weekend hike planner”") + "```\n");
  await page.evaluate(() => window.host.bridge.sendToolResult({ content: [{ type: "text", text: "The interface is showing in the conversation, with no problems." }] }));
  await page.waitForTimeout(600);
  await page.screenshot({ path: out + "2-final-light.png" });
  // The chat look (B1): once the host says light or dark, nothing is painted behind the interface,
  // so the chat's own background shows through (--no-chat-look paints the theme's surface instead).
  const lightBacking = await frameBackground(page);
  check(lightBacking === "rgba(0, 0, 0, 0)", `light MCP Canvas gutter shows the chat's background (${lightBacking})`);

  const sizes = await page.evaluate(() => window.host.sizes);
  check(sizes.length > 0 && Math.max(...sizes) > 300, `the view reported its height to the host (${Math.max(0, ...sizes)}px)`);

  const frame = page.frames().find((f) => f !== page.mainFrame());
  const painted = await frame.evaluate(() => {
    const c = document.querySelector("#sayshape");
    const g = c.getContext("2d");
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let ink = 0;
    for (let i = 3; i < d.length; i += 4 * 97) if (d[i] > 0) ink++;
    return { w: c.width, h: c.height, ink };
  });
  check(painted.h > 300 && painted.ink > 50, `the engine painted the canvas (${painted.w}×${painted.h}, ${painted.ink} sampled pixels)`);

  // The trusted picker changes the preset without replacing the model's spec or emitting an action.
  // The toolbar is one slim strip at the right: the theme selector, then the download icon.
  const bar = await frame.evaluate(() => {
    const r = document.querySelector("#view-tools").getBoundingClientRect();
    return { x: r.x, w: r.width, h: r.height, page: document.documentElement.clientWidth };
  });
  check(bar.h <= 48 && Math.round(bar.page - (bar.x + bar.w)) === 16, `the toolbar is a slim strip at the right, lined up with the interface (${Math.round(bar.w)}×${Math.round(bar.h)})`);
  await frame.locator("#view-tools").click({ position: { x: 60, y: 24 } });
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(350);
  check(await colorPixels(frame, "#sayshape", [109, 40, 217]) > 0, "selecting Purple updates the chart palette");
  check((await page.evaluate(() => window.host.messages)).length === 0, "theme selection stays local and sends nothing to the model");

  // Press the emit button with the keyboard: focus the canvas, Tab through the controls, Enter.
  await frame.locator("#sayshape").focus();
  let sent = [];
  for (let i = 0; i < 12 && !sent.length; i++) {
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(80);
    sent = await page.evaluate(() => window.host.context.filter((m) => m.includes("plan_trip")));
  }
  const shown = await page.evaluate(() => window.host.messages);
  // A host that takes both gets the details as context and a short line in the chat, which the model answers at once.
  check(sent.length === 1 && shown.length === 1 && /^Plan trip: \d+$/.test(shown[0] ?? ""), `pressing the emit: button sent its details as context and posted a short line in the chat ("${shown[0] ?? ""}")`);
  check(/I pressed "plan_trip" with the value \d+/.test(sent[0] ?? ""), "the model context names the action and its value");
  check(/"hikers":\d+/.test(sent[0] ?? "") && /"gear":\[/.test(sent[0] ?? ""), "the model context carries the interface's state");
  await page.waitForTimeout(300);
  await page.screenshot({ path: out + "3-after-emit.png" });

  // "Save image" hands the host a PNG of the interface as it looks now, and tells the model nothing.
  const before = (await page.evaluate(() => window.host.messages)).length;
  await frame.locator("#view-tools").click({ position: { x: Math.round(bar.w - 19), y: Math.round(bar.h / 2) } });
  await page.waitForTimeout(400);
  const files = await page.evaluate(() => window.host.downloads);
  const png = files[0]?.blob ? Buffer.from(files[0].blob, "base64") : Buffer.alloc(0);
  check(files.length === 1 && files[0].mimeType === "image/png", `Save image asked the host to download one PNG (${files.map((f) => f.uri).join(", ")})`);
  check(files[0]?.uri === "file:///weekend-hike-planner.png", "the image is named after the interface's title");
  check(png.subarray(1, 4).toString() === "PNG" && png.readUInt32BE(16) > 300 && png.readUInt32BE(20) > 300, `the download is a real PNG of the interface (${png.length ? `${png.readUInt32BE(16)}×${png.readUInt32BE(20)}` : "empty"})`);
  writeFileSync(out + "5-saved.png", png);
  check((await page.evaluate(() => window.host.messages)).length === before, "saving sends nothing to the model");

  // "Copy text" sits just left of Save image: it puts the interface's words on the clipboard,
  // fields as "Label: value" and the chart's data as tab-separated rows, and tells the model nothing.
  await page.evaluate(() => navigator.clipboard.writeText(""));
  await frame.locator("#view-tools").click({ position: { x: Math.round(bar.w - 4 - 30 - 8 - 15), y: Math.round(bar.h / 2) } });
  await page.waitForTimeout(300);
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  writeFileSync(out + "6-copied.txt", copied);
  check(copied.startsWith("Weekend hike planner\n"), `Copy text put the interface's text on the clipboard ("${copied.split("\n")[0]}")`);
  check(/^Hikers: \d+$/m.test(copied) && /^Water to carry: \d+ L$/m.test(copied), "fields and stats copy as \"Label: value\"");
  check(copied.includes("Tent\t2.4") && !copied.includes("Plan this trip"), "the chart copies as tab-separated data, and buttons are left out");
  check((await page.evaluate(() => window.host.messages)).length === before, "copying sends nothing to the model");
  // Ctrl+C on the interface does the same.
  await page.evaluate(() => navigator.clipboard.writeText(""));
  await frame.locator("#sayshape").focus();
  await page.keyboard.press("Control+c");
  await page.waitForTimeout(300);
  check((await page.evaluate(() => navigator.clipboard.readText())) === copied, "Ctrl+C on the interface copies the same text");

  await page.evaluate(() => { document.body.style.background = "#1f1f1e"; window.host.bridge.setHostContext({ theme: "dark" }); });
  await page.waitForTimeout(400);
  await page.screenshot({ path: out + "4-dark.png" });
  check(await frame.evaluate(() => document.documentElement.dataset.theme === "dark"), "the view follows the host's dark theme");
  const darkBacking = await frameBackground(page);
  check(darkBacking === "rgba(0, 0, 0, 0)", `Canvas gutter still shows the chat's background after the switch to dark (${darkBacking})`);
  check(await colorPixels(frame, "#sayshape", [182, 156, 247]) > 0, "the selected Purple preset follows the host's dark palette");

  
  // VS Code can cap an MCP App's iframe height. A tall canvas then extends
  // past the iframe viewport. If the app document uses overflow:hidden, VS
  // Code's wheel-boundary logic sees the extra scrollHeight but the iframe
  // itself cannot move, trapping trackpad/mouse-wheel scrolling over the UI.
  // Keep this as a browser regression using the real, built MCP App view.
  // 200 px: well under the interface's own height in every theme, so it clearly overflows.
  await page.addStyleTag({ content: "iframe { max-height: 200px !important; }" });
  // Wait for the frame to be laid out at the capped height before measuring inside it.
  await frame.waitForFunction(() => innerHeight <= 202, undefined, { timeout: 2000 }).catch(() => {});
  const constrained = await frame.evaluate(() => ({
    scrollable: document.documentElement.scrollHeight - document.documentElement.clientHeight,
    overflow: getComputedStyle(document.body).overflowY,
  }));
  check(constrained.scrollable > 100, `a constrained MCP App has overflowing content (${constrained.scrollable}px)`);
  check(constrained.overflow === "auto", "the MCP view allows vertical scrolling inside a constrained host");
  await page.mouse.move(150, 120); // inside the canvas and the constrained iframe
  await page.mouse.wheel(0, 350);
  await page.waitForTimeout(120);
  const scrolled = await frame.evaluate(() => window.scrollY);
  check(scrolled > 50, `wheel scrolling over the canvas moves the iframe document (${scrolled}px)`);
  await page.mouse.wheel(0, -350);
  await page.waitForTimeout(120);
  check((await frame.evaluate(() => window.scrollY)) < scrolled, "wheel scrolling over the canvas works in reverse");
  await page.addStyleTag({ content: "iframe { max-height: none !important; }" });


  // On a phone, a finger swipe over the interface must scroll the chat around it. A swipe belongs to the first
  // thing that can scroll, for the whole gesture, so a frame with even a few hidden pixels to scroll traps it.
  const phonePage = await (await browser.newContext({ viewport: { width: 390, height: 700 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })).newPage();
  phonePage.on("pageerror", (e) => errors.push(e.message));
  await phonePage.setContent(`<!doctype html><meta name="viewport" content="width=device-width"><style>iframe { width: 356px !important }</style><body style="margin:16px"><script>${hostJs}</script></body>`);
  await phonePage.evaluate((html) => window.TestHost.mount(html, "light"), uiHtml);
  await phonePage.evaluate(() => window.host.ready);
  await phonePage.evaluate((spec) => window.host.bridge.sendToolInput({ arguments: { spec } }), `${SPEC}text "Weights are what the makers list for each item, so weigh your own gear before you pack, and add a little for food, fuel and wet clothes on the way back." tone=muted\n`);
  await phonePage.waitForTimeout(700);
  await phonePage.evaluate(() => { const rest = document.createElement("div"); rest.style.height = "1500px"; document.body.append(rest); });
  const phoneFrame = phonePage.frames().find((f) => f !== phonePage.mainFrame());
  const hiddenScroll = await phoneFrame.evaluate(() => document.documentElement.scrollHeight - document.documentElement.clientHeight);
  check(hiddenScroll === 0, `at its reported height the view has nothing left to scroll (${hiddenScroll}px)`);
  const layersOff = await phoneFrame.evaluate(() => {
    const at = document.querySelector("#sayshape").getBoundingClientRect();
    return Math.max(...[...document.querySelectorAll("#screen > div")].map((d) => Math.abs(d.getBoundingClientRect().top - at.top)));
  });
  check(layersOff < 1, `the invisible layers sit exactly over the interface (${layersOff}px off)`);
  console.log("TEMP uncut:", await phoneFrame.evaluate(() => { const d = document.querySelector("#screen > [data-sayshape-a11y]"), was = d.style.overflow; d.style.overflow = "visible"; const px = document.documentElement.scrollHeight - document.documentElement.clientHeight; d.style.overflow = was; return `${px}px, cut is ${was}`; }));
  const finger = await phonePage.context().newCDPSession(phonePage);
  await finger.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 190, y: 400 }] });
  for (let y = 380; y >= 200; y -= 20) {
    await finger.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 190, y }] });
    await phonePage.waitForTimeout(16);
  }
  await finger.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await phonePage.waitForTimeout(300);
  const chatMoved = await phonePage.evaluate(() => window.scrollY);
  check(chatMoved > 100, `a finger swipe over the interface scrolls the chat around it (${chatMoved}px)`);
  await phonePage.context().close();

  // A host that sends its own design tokens, as Claude and ChatGPT do, with light-dark() values.
  const styled = await browser.newPage({ viewport: { width: 680, height: 900 }, deviceScaleFactor: 2 });
  styled.on("pageerror", (e) => errors.push(e.message));
  await styled.setContent(`<!doctype html><body style="margin:20px;background:#262624"><script>${hostJs}</script></body>`);
  await styled.evaluate((html) => window.TestHost.mount(html, "dark", {
    "--color-background-primary": "light-dark(rgb(255, 255, 255), rgb(48, 48, 46))",
    "--color-text-primary": "light-dark(rgb(20, 20, 19), rgb(250, 249, 245))",
    "--color-text-secondary": "rgb(194, 192, 182)",
    "--color-border-primary": "rgba(222, 220, 209, 0.3)",
    "--font-sans": "Georgia, serif",
    "--border-radius-lg": "4px",
  }), uiHtml);
  await styled.evaluate(() => window.host.ready);
  await styled.evaluate((spec) => window.host.bridge.sendToolInput({ arguments: { spec } }), SPEC);
  await styled.waitForTimeout(700);
  await styled.screenshot({ path: out + "5-host-styles.png" });
  const styledFrame = styled.frames().find((f) => f !== styled.mainFrame());
  const hostBacking = await styledFrame.evaluate(() => getComputedStyle(document.querySelector("#sayshape")).backgroundColor);
  check(hostBacking === "rgba(0, 0, 0, 0)" || hostBacking === "rgb(48, 48, 46)", `Canvas gutter shows the host's background, or its custom surface color when it hasn't said light or dark (${hostBacking})`);
  // Started without flags, in a chat app that can't download: no theme picker and no download, so only Copy text.
  const plainBar = await styledFrame.evaluate(() => ({ hidden: document.querySelector("#bar").hidden, w: document.querySelector("#view-tools").getBoundingClientRect().width }));
  check(!plainBar.hidden && Math.round(plainBar.w) === 38, `without flags or downloads the toolbar holds only Copy text (${Math.round(plainBar.w)}px wide)`);
  // With --no-copy-text as well, there's nothing to show, so no toolbar at all.
  const bare = await browser.newPage({ viewport: { width: 680, height: 600 } });
  await bare.setContent(`<!doctype html><body><script>${hostJs}</script></body>`);
  await bare.evaluate((html) => window.TestHost.mount(html, "light"), uiHtml.replace(/<head>/i, `<head><meta name="sayshape-view" content="picker=0&theme=teal&save=1&copy=0">`));
  await bare.evaluate(() => window.host.ready);
  const bareFrame = bare.frames().find((f) => f !== bare.mainFrame());
  check(await bareFrame.evaluate(() => document.querySelector("#bar").hidden), "with --no-copy-text and no downloads the view shows no toolbar");
  await bare.close();
  // Started with --accent "#d93025": the button and the chart's bars take the brand color in light
  // mode, and dark mode uses the lighter #df4f45 so text in it stays readable there.
  const branded = await browser.newPage({ viewport: { width: 680, height: 700 }, deviceScaleFactor: 2 });
  await branded.setContent(`<!doctype html><body><script>${hostJs}</script></body>`);
  await branded.evaluate((html) => window.TestHost.mount(html, "light"), uiHtml.replace(/<head>/i, `<head><meta name="sayshape-view" content="picker=0&theme=teal&accent=d93025&save=1&copy=1">`));
  await branded.evaluate(() => window.host.ready);
  await branded.evaluate((spec) => window.host.bridge.sendToolInput({ arguments: { spec } }), SPEC);
  await branded.waitForTimeout(500);
  const brandedFrame = branded.frames().find((f) => f !== branded.mainFrame());
  await branded.screenshot({ path: out + "9-accent-light.png" });
  check(await colorPixels(brandedFrame, "#sayshape", [217, 48, 37]) > 500, "--accent colors the button and chart in light mode");
  await branded.evaluate(() => { document.body.style.background = "#1f1f1e"; window.host.bridge.setHostContext({ theme: "dark" }); });
  await branded.waitForTimeout(400);
  await branded.screenshot({ path: out + "9-accent-dark.png" });
  check(await colorPixels(brandedFrame, "#sayshape", [223, 79, 69]) > 500, "--accent is lightened to stay readable in dark mode");
  await branded.close();
  // show_interface's colors argument, streamed before the spec (it's declared first): the first lines
  // already draw in it, over the operator's --accent "#2e86ab". With --no-model-colors (model=0) the
  // view ignores colors a chat app passes on anyway, and the operator's accent stays.
  const colorsPage = async (meta) => {
    const p = await browser.newPage({ viewport: { width: 680, height: 700 }, deviceScaleFactor: 2 });
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    await p.setContent(`<!doctype html><body><script>${hostJs}</script></body>`);
    await p.evaluate((html) => window.TestHost.mount(html, "light"), uiHtml.replace(/<head>/i, `<head><meta name="sayshape-view" content="${meta}">`));
    await p.evaluate(() => window.host.ready);
    const f = p.frames().find((x) => x !== p.mainFrame());
    // A tool call whose colors arrive whole before any of the spec, then the spec a line at a time.
    await p.evaluate(() => window.host.bridge.sendToolInputPartial({ arguments: { colors: ["#d93025"] } }));
    const lines = SPEC.split("\n");
    // Up to the stat in tone=accent, the first line drawn in the accent.
    const upTo = lines.findIndex((l) => l.includes("tone=accent")) + 1;
    for (let n = 1; n <= upTo; n++) {
      await p.evaluate((spec) => window.host.bridge.sendToolInputPartial({ arguments: { colors: ["#d93025"], spec } }), lines.slice(0, n).join("\n") + "\n");
      await p.waitForTimeout(40);
    }
    // Streamed lines draw in over a short animation and paint on the next frame, so how long that takes
    // depends on the machine: wait for the pixels (still before the call is complete), not a fixed time.
    // A page that ignores the colors never reaches the threshold, so it just waits out the time.
    const settle = async (atLeast) => {
      const until = Date.now() + 4000;
      let n = await colorPixels(f, "#sayshape", [217, 48, 37]);
      while (n <= atLeast && Date.now() < until) { await p.waitForTimeout(50); n = await colorPixels(f, "#sayshape", [217, 48, 37]); }
      return n;
    };
    const early = await settle(50);
    await p.evaluate((spec) => window.host.bridge.sendToolInput({ arguments: { colors: ["#d93025"], spec } }), SPEC);
    return { p, early, final: await settle(500) };
  };
  const conversation = await colorsPage("picker=0&theme=teal&accent=2e86ab&save=1&copy=1");
  await conversation.p.screenshot({ path: out + "10-colors-argument.png" });
  check(conversation.early > 50, `the colors argument colors the first streamed lines, over the operator's --accent (${conversation.early} pixels)`);
  check(conversation.final > 500, `and the whole interface once the call is complete (${conversation.final} pixels)`);
  await conversation.p.close();
  const lockedPage = await colorsPage("picker=0&theme=teal&accent=2e86ab&save=1&copy=1&model=0");
  check(lockedPage.early === 0 && lockedPage.final === 0, `with --no-model-colors the view ignores colors sent anyway (${lockedPage.final} pixels)`);
  await lockedPage.p.close();
  // A pixel at a point in CSS pixels, read from the canvas bitmap.
  const pixelAt = (frame, x, y) => frame.evaluate(({ x, y }) => {
    const c = document.querySelector("#sayshape");
    const dpr = c.width / c.clientWidth;
    const d = c.getContext("2d").getImageData(Math.round(x * dpr), Math.round(y * dpr), 1, 1).data;
    return [d[0], d[1], d[2], d[3]];
  }, { x, y });
  // The spec's only top-level element is a card, and the chat app already frames the view, so
  // the card draws no fill of its own: beside the title the host surface shows through.
  const bareCard = await pixelAt(styledFrame, 600, 30);
  check(bareCard[3] === 0, `a card that is the whole interface draws no frame of its own (alpha ${bareCard[3]} beside the title)`);
  // With another top-level element the card keeps its frame. Host-token pages have Hairline
  // surfaces: the card draws no fill, only a 1px line, so the host's page shows through inside it.
  await styled.evaluate((spec) => window.host.bridge.sendToolInput({ arguments: { spec } }), SPEC + 'text "Plans save to your trip list." tone=muted\n');
  await styled.waitForTimeout(500);
  // Inside the card's padding, 6px in from its top-left corner (the card starts at the 20px root padding).
  const cardPixel = await pixelAt(styledFrame, 26, 26);
  check(cardPixel[3] === 0, `a framed card on a host-token page draws no fill inside its line (alpha ${cardPixel[3]})`);
  // Its line: a pixel drawn somewhere along a row through the card's left side, outside the padding.
  const edge = await Promise.all(Array.from({ length: 26 }, (_, x) => pixelAt(styledFrame, x, 40)));
  check(edge.some((px) => px[3] > 0), `and the card keeps its 1px line (max alpha ${Math.max(...edge.map((px) => px[3]))} along the row to its left edge)`);

  // A view whose result says the spec needs fixing folds into a short note, and comes back on request;
  // one whose result says it repeats the interface above folds into a single line.
  const foldPage = async (structuredContent) => {
    const p = await browser.newPage({ viewport: { width: 680, height: 900 }, deviceScaleFactor: 2 });
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    await p.setContent(`<!doctype html><body style="margin:20px;background:#fff"><script>${hostJs}</script></body>`);
    await p.evaluate((html) => window.TestHost.mount(html, "light"), uiHtml);
    await p.evaluate(() => window.host.ready);
    await p.evaluate((spec) => window.host.bridge.sendToolInput({ arguments: { spec } }), SPEC);
    await p.waitForTimeout(500);
    const full = await p.evaluate(() => window.host.sizes.at(-1));
    await p.evaluate((sc) => window.host.bridge.sendToolResult({ content: [{ type: "text", text: "result" }], structuredContent: sc }), structuredContent);
    await p.waitForTimeout(500);
    return { p, full, folded: await p.evaluate(() => window.host.sizes.at(-1)) };
  };
  const fixing = await foldPage({ toFix: 2, repeat: false });
  await fixing.p.screenshot({ path: out + "7-fixing.png" });
  check(fixing.folded < 20 && fixing.full > 300, `a view whose spec needs fixing hides completely (${fixing.full}px → ${fixing.folded}px)`);
  const repeat = await foldPage({ toFix: 0, repeat: true });
  await repeat.p.screenshot({ path: out + "8-repeat.png" });
  check(repeat.folded < 20, `a repeat of the interface above hides completely (${repeat.folded}px)`);
  const kept = await foldPage({ toFix: 0, repeat: false });
  check(kept.folded > 300, `a good interface stays as it is (${kept.folded}px)`);

  check(errors.length === 0, `no errors in the page${errors.length ? ": " + errors.join(" | ") : ""}`);
  writeFileSync(out + "messages.json", JSON.stringify(await page.evaluate(() => window.host.messages), null, 2));
} finally {
  await browser.close();
}

if (failures.length) {
  console.error(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
console.log(`\nAll checks passed. Screenshots in ${out}`);
