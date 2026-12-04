import { SayShape, COMMON_IMAGE_HOSTS, coreComponents, languageGuide, reviewLayout, type Diagnostic, type SayShapeNode } from "../src";
import { mapComponents } from "../src/components/map";
import { sceneComponents } from "../src/components/scene";
import { deviceComponents } from "../src/components/device";
import { setupAppearance } from "./appearance/panel";
import { setupAsk } from "./ask";
import { samples as coreSamples } from "./samples";
import { sceneSamples } from "./scene-samples";
import { deviceSamples } from "./device-samples";
import { slideSamples } from "./slides-samples";
import { behaviorSamples, behaviorSceneSamples } from "./behavior-samples";
import { playgroundGuide } from "./model-guide";
import { protomapsBasemap } from "./basemap";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const ta = $<HTMLTextAreaElement>("spec");
const gutter = $("gutter");
const canvas = $<HTMLCanvasElement>("cv");

// The samples use real photos from Unsplash; images from any other host are blocked.
// The sites models know image addresses on; the samples' photos are from one of them (images.unsplash.com).
const imageHosts = [...COMMON_IMAGE_HOSTS];
// Experimental scenes are off unless the address asks for them: /playground/index.html?scene=1
const scenes = new URLSearchParams(location.search).get("scene") === "1";
// Experimental behavior (rules that tick, dragging in scenes) is off unless asked for too: ?behavior=1
const behavior = new URLSearchParams(location.search).get("behavior") === "1";
// The experimental device frame (phone and laptop mockups) is off unless asked for too: ?device=1
const devices = new URLSearchParams(location.search).get("device") === "1";
// Street tiles under every map when SAYSHAPE_PROTOMAPS_KEY is set in .env.local.
const basemap = protomapsBasemap();
const sayshape = new SayShape(canvas, { components: [...coreComponents, ...mapComponents, ...(scenes ? sceneComponents : []), ...(devices ? deviceComponents : [])], imageHosts, behavior, ...(basemap ? { basemap } : {}) }).expose("sayshape");
// Scene and behavior samples only work with those on. Slide decks are always on.
const samples = {
  ...coreSamples,
  ...slideSamples,
  ...(scenes ? sceneSamples : {}),
  ...(devices ? deviceSamples : {}),
  ...(behavior ? behaviorSamples : {}),
  ...(behavior && scenes ? behaviorSceneSamples : {}),
};
// Behavior on: Pause motion stops every rule, whatever the spec says (WCAG 2.2.2).
const motion = $<HTMLButtonElement>("motion");
let motionPaused = false;
sayshape.on("rules", ({ count }) => { motion.hidden = count === 0; });
motion.addEventListener("click", () => {
  motionPaused = !motionPaused;
  if (motionPaused) sayshape.pauseRules(); else sayshape.resumeRules();
  motion.textContent = motionPaused ? "Resume motion" : "Pause motion";
  motion.setAttribute("aria-pressed", String(motionPaused));
});
// Style presets, light/dark/system and a custom accent, through sayshape.setTheme.
setupAppearance(sayshape);
// The same guide a model gets from "Ask a model", so copying it into a chat app works the same way.
// Leave room for the request, generated spec and a repair on local 8K models.
// Keep the library default unchanged; this is the playground's configuration.
const guideOptions = { ...playgroundGuide(imageHosts), ...(behavior ? { behavior: true } : {}) };
const guideText = languageGuide(sayshape.registry, guideOptions);
$("guide").textContent = guideText;
$("copyGuide").addEventListener("click", async (e) => {
  e.preventDefault(); // inside <summary>: don't toggle the panel
  const b = e.currentTarget as HTMLButtonElement;
  try {
    await navigator.clipboard.writeText(guideText);
    b.textContent = "Copied";
  } catch {
    b.textContent = "Couldn't copy";
  }
  setTimeout(() => { b.textContent = "Copy guide"; }, 1500);
});

let current = "designShowcase";
let streamId = 0;
let selectedLine = 0;
let diagnostics: Diagnostic[] = [];

// ------------------------------------------------------------ samples + streaming

const nav = $("samples");
for (const [key, s] of Object.entries(samples)) {
  const b = document.createElement("button");
  b.className = "chip";
  b.textContent = s.label;
  b.dataset.key = key;
  b.addEventListener("click", () => stream(key));
  nav.appendChild(b);
}
$("stream").addEventListener("click", () => stream(current));

function setStatus(live: boolean, text: string) {
  $("status").classList.toggle("live", live);
  $("statusText").textContent = text;
}

/** Simulates a model streaming tokens. A real model would call sayshape.push() the same way. */
function stream(key: string) {
  const sample = samples[key]!;
  current = key;
  const id = ++streamId;
  nav.querySelectorAll<HTMLButtonElement>(".chip").forEach((c) => c.setAttribute("aria-pressed", String(c.dataset.key === key)));
  $("promptText").textContent = sample.prompt;
  $("events").innerHTML = "";
  selectedLine = 0;
  sayshape.inspector.selected = null;
  sayshape.beginStream();
  ta.value = "";
  ta.readOnly = true;
  setStatus(true, "Streaming");
  let i = 0;
  const full = sample.spec;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const tick = () => {
    if (id !== streamId) return;
    const n = reduce ? full.length : Math.min(full.length, i + (key === "designShowcase" ? 24 : 2) + Math.floor(Math.random() * 5));
    const chunk = full.slice(i, n);
    i = n;
    sayshape.push(chunk);
    ta.value = full.slice(0, i);
    ta.scrollTop = ta.scrollHeight;
    renderGutter();
    if (i < full.length) setTimeout(tick, 22);
    else {
      sayshape.endStream();
      ta.readOnly = false;
      setStatus(false, "Done. Edit freely");
    }
  };
  tick();
}

// ------------------------------------------------------------ editor

ta.addEventListener("input", () => {
  if (ta.readOnly) return;
  sayshape.setSpec(ta.value);
  renderGutter();
});
ta.addEventListener("scroll", () => { gutter.scrollTop = ta.scrollTop; });
const syncCursorLine = () => {
  if (ta.readOnly) return;
  const line = ta.value.slice(0, ta.selectionStart).split("\n").length;
  if (line !== selectedLine) {
    selectedLine = line;
    sayshape.inspector.selectLine(line);
    renderGutter();
  }
};
ta.addEventListener("click", syncCursorLine);
ta.addEventListener("keyup", syncCursorLine);
ta.addEventListener("keydown", (e) => {
  if (e.key === "Tab") {
    e.preventDefault();
    const s = ta.selectionStart;
    ta.setRangeText("  ", s, ta.selectionEnd, "end");
    ta.dispatchEvent(new Event("input"));
  }
});

function renderGutter() {
  const count = Math.max(1, ta.value.split("\n").length);
  const byLine = new Map<number, string>();
  for (const d of diagnostics) if (byLine.get(d.line) !== "err") byLine.set(d.line, d.severity === "error" ? "err" : "warn");
  let html = "";
  for (let i = 1; i <= count; i++) {
    const cls = [byLine.get(i) ?? "", i === selectedLine ? "sel" : ""].join(" ").trim();
    html += `<div${cls ? ` class="${cls}"` : ""}>${i}</div>`;
  }
  gutter.innerHTML = html;
  gutter.scrollTop = ta.scrollTop;
}

function goToLine(line: number) {
  const lines = ta.value.split("\n");
  const start = lines.slice(0, line - 1).reduce((n, l) => n + l.length + 1, 0);
  ta.focus();
  ta.setSelectionRange(start, start + (lines[line - 1]?.length ?? 0));
  const lineHeight = parseFloat(getComputedStyle(ta).lineHeight) || 20;
  ta.scrollTop = Math.max(0, (line - 4) * lineHeight);
  selectedLine = line;
  renderGutter();
}

// ------------------------------------------------------------ debug tools

$<HTMLInputElement>("tBoxes").addEventListener("change", (e) => sayshape.inspector.setBoxes((e.target as HTMLInputElement).checked));
$<HTMLInputElement>("tHits").addEventListener("change", (e) => sayshape.inspector.setHits((e.target as HTMLInputElement).checked));
$<HTMLInputElement>("tInspect").addEventListener("change", (e) => sayshape.inspector.setInspecting((e.target as HTMLInputElement).checked));

const inspectOut = $("inspect");
function showNode(node: SayShapeNode | null) {
  inspectOut.textContent = node ? JSON.stringify(sayshape.inspector.describe(node), null, 2) : "Nothing selected.";
}
sayshape.on("inspect", (sel) => {
  showNode(sel?.node ?? null);
  if (sel && sayshape.inspector.inspecting) goToLine(sel.node.line);
});

$("capture").addEventListener("click", async () => {
  const calls = await sayshape.inspector.captureFrame();
  const counts = new Map<string, number>();
  for (const c of calls) counts.set(c.op, (counts.get(c.op) ?? 0) + 1);
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  inspectOut.textContent =
    `One frame: ${calls.length} canvas calls\n\n` +
    top.map(([op, n]) => `${String(n).padStart(5)}  ${op}`).join("\n") +
    `\n\nFirst calls:\n` +
    calls.slice(0, 14).map((c) => `${c.op}(${c.args.map((a) => JSON.stringify(a)).join(", ")})`).join("\n") +
    `\n\nFull list: await sayshape.inspector.captureFrame() in the console.`;
});

// ------------------------------------------------------------ panels

sayshape.on("diagnostics", (parsed) => {
  // The layout check's warnings (a card inside a card) join the parser's, as the MCP server sends them to the model.
  const tree = sayshape.tree;
  const d = tree ? [...parsed, ...reviewLayout(tree)].sort((a, b) => a.line - b.line) : parsed;
  diagnostics = d;
  $("diagCount").textContent = String(d.length);
  const list = $("diags");
  list.innerHTML = "";
  if (!d.length) { list.innerHTML = `<li class="empty">No problems.</li>`; }
  for (const item of d) {
    const li = document.createElement("li");
    li.className = item.severity;
    const b = document.createElement("button");
    b.innerHTML = `<span class="ln">L${item.line}</span><span class="msg"></span>`;
    b.querySelector(".msg")!.textContent = item.message;
    b.addEventListener("click", () => goToLine(item.line));
    li.appendChild(b);
    list.appendChild(li);
  }
  renderGutter();
});

const stateBody = $("state").querySelector("tbody")!;
let flashKey = "";
/** State bound to password fields, shown masked: typed passwords shouldn't sit on screen in plain text. */
const passwordKeys = () => new Set(sayshape.find("input").filter((n) => n.props.kind === "password" && n.props.bind).map((n) => n.props.bind!.split(".")[0]!));
function renderState() {
  const snap = sayshape.state.snapshot();
  const secret = passwordKeys();
  stateBody.innerHTML = "";
  for (const [k, v0] of Object.entries(snap)) {
    const v = secret.has(k) && typeof v0 === "string" ? "•".repeat(v0.length) : v0;
    const tr = document.createElement("tr");
    if (k === flashKey) tr.className = "flash";
    tr.innerHTML = `<td></td><td></td>`;
    tr.children[0]!.textContent = k;
    tr.children[1]!.textContent = JSON.stringify(v);
    stateBody.appendChild(tr);
  }
}
sayshape.on("change", ({ key }) => { flashKey = key; queueMicrotask(renderState); });
function logEvent(text: string) {
  const li = document.createElement("li");
  li.textContent = text;
  $("events").prepend(li);
}
sayshape.on("action", ({ name, value }) => logEvent(`emit ${name}${value === undefined ? "" : " → " + JSON.stringify(value)}`));
sayshape.on("navigate", ({ screen, from }) => logEvent(`screen ${from ?? "—"} → ${screen}`));
sayshape.on("notify", ({ text }) => logEvent(`notify "${text}"`));

sayshape.on("render", (m) => {
  $("mNodes").textContent = String(m.nodes);
  $("mParse").textContent = m.parseMs.toFixed(2) + " ms";
  $("mLayout").textContent = m.layoutMs.toFixed(2) + " ms";
  $("mPaint").textContent = m.paintMs.toFixed(2) + " ms";
  $("mPix").textContent = `${m.pixelWidth} × ${m.pixelHeight}`;
  renderState();
});

const fontsReady = document.fonts ? document.fonts.ready : Promise.resolve();
fontsReady.then(() => stream("designShowcase"));

// ------------------------------------------------------------ ask a model

setupAsk({
  sayshape,
  guide: guideOptions,
  stopSample: () => {
    streamId++;
    nav.querySelectorAll<HTMLButtonElement>(".chip").forEach((c) => c.setAttribute("aria-pressed", "false"));
  },
  setEditor: (text, o = {}) => {
    ta.value = o.append ? ta.value + text : text;
    ta.readOnly = !!o.readOnly;
    if (o.append) ta.scrollTop = ta.scrollHeight;
    renderGutter();
  },
  setPrompt: (text) => { $("promptText").textContent = text; },
  setStatus,
});
