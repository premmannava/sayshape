// Runs inside the Markdown preview: draws each .sayshape-block with the SayShape engine.
import { SayShape, coreComponents, themeFromTokens, needsFix } from "sayshape";
import { sceneComponents } from "sayshape/scene";

const components = [...coreComponents, ...sceneComponents];

/** The interfaces on the page. Kept between updates, so typing elsewhere in the file doesn't reset them. */
let views = [];

function css(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || undefined;
}

/** SayShape in the colors and font of the reader's VS Code theme. */
function theme() {
  const c = document.body.classList;
  const page = getComputedStyle(document.body);
  return themeFromTokens({
    background: css("--vscode-editor-background"),
    text: css("--vscode-editor-foreground"),
    accent: css("--vscode-button-background") ?? css("--vscode-textLink-foreground"),
    fontFamily: page.fontFamily,
    dark: c.contains("vscode-dark") || (c.contains("vscode-high-contrast") && !c.contains("vscode-high-contrast-light")),
  });
}

function openLink(url) {
  const a = document.createElement("a");
  a.href = url;
  document.body.append(a);
  a.click(); // The preview handles link clicks itself and asks before leaving.
  a.remove();
}

function createView() {
  const root = document.createElement("div");
  root.className = "sayshape-view";
  const frame = document.createElement("div");
  frame.className = "sayshape-frame";
  const canvas = document.createElement("canvas");
  frame.append(canvas);
  const problems = document.createElement("details");
  problems.className = "sayshape-problems";
  problems.hidden = true;
  root.append(frame, problems);
  return { root, canvas, problems, engine: null, spec: null };
}

/** Lines SayShape couldn't read, listed under the interface; the rest is still drawn. */
function showProblems(view) {
  const bad = view.engine.diagnostics.filter(needsFix);
  view.problems.hidden = bad.length === 0;
  const summary = document.createElement("summary");
  const lines = new Set(bad.map((d) => d.line)).size;
  summary.textContent = lines === 1 ? "1 line needs a fix" : `${lines} lines need a fix`;
  const list = document.createElement("ul");
  for (const d of bad) {
    const li = document.createElement("li");
    li.textContent = `Line ${d.line}: ${d.message}`;
    list.append(li);
  }
  view.problems.replaceChildren(summary, list);
}

function draw(view, spec) {
  if (!view.engine) {
    view.engine = new SayShape(view.canvas, {
      components, theme: theme(), presets: true, behavior: true, context: "chat", padding: 4,
    });
    view.engine.on("open", ({ url }) => openLink(url));
    view.engine.on("diagnostics", () => showProblems(view));
  }
  if (view.spec !== spec) {
    view.spec = spec;
    view.engine.setSpec(spec);
    showProblems(view);
  }
}

function update() {
  const blocks = [...document.querySelectorAll(".sayshape-block")].map((el) => {
    const source = el.querySelector(".sayshape-source");
    return { el, source, spec: source?.textContent ?? "" };
  });
  const free = new Set(views);
  const take = (view) => (view && free.delete(view) ? view : undefined);
  // First the interfaces whose text didn't change, wherever they moved to; then the one being edited, by its place.
  const chosen = blocks.map((b) => take(views.find((v) => free.has(v) && v.spec === b.spec)));
  views = blocks.map((b, i) => chosen[i] ?? take(views[i]) ?? createView());

  for (const old of free) {
    old.engine?.destroy();
    old.root.remove();
  }
  blocks.forEach((b, i) => {
    const view = views[i];
    const moved = view.root.parentNode !== b.el;
    if (moved) b.el.append(view.root);
    try {
      draw(view, b.spec);
      if (moved) view.engine.invalidate("layout"); // Brings back the selectable text after the preview rebuilt the page.
      if (b.source) b.source.hidden = true;
    } catch (error) {
      console.error("SayShape:", error);
      view.root.remove();
      if (b.source) b.source.hidden = false;
    }
  });
}

let queued = false;
function restyle() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    const t = theme();
    for (const v of views) v.engine?.setTheme(t);
  });
}

// VS Code may run this script again when the preview refreshes: set up once.
if (!window.__sayshapePreview) {
  window.__sayshapePreview = true;
  window.addEventListener("vscode.markdown.updateContent", update);
  const watch = new MutationObserver(restyle);
  watch.observe(document.body, { attributes: true, attributeFilter: ["class"] });
  watch.observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", update);
  else update();
}
