/**
 * Working ```sayshape blocks inside a rendered Markdown document (the
 * Markdown preview page). The document is rendered again on every edit, so
 * the engines live here, outside it: each is put back into its block after an
 * edit, and what someone changed in one isn't lost by typing elsewhere.
 */
import type { Diagnostic } from "@sayshape/index";
import { matchBlocks } from "./matchBlocks";
import { createSayShape, sayShapeModules, watchSiteTheme, type SayShape } from "./runtime";

/** What the renderer (markdown.ts) writes for a block: this element, holding the block's text. */
export const BLOCK_CLASS = "md-sayshape";

class BlockView {
  readonly root = document.createElement("div");
  spec = "";
  private readonly problems = document.createElement("details");
  private engine: SayShape | null = null;
  private stop: (() => void) | null = null;
  private gone = false;

  constructor() {
    const wrap = document.createElement("div");
    wrap.className = "sayshape-canvas-wrap";
    const canvas = document.createElement("canvas");
    canvas.style.display = "block";
    wrap.append(canvas);
    this.problems.className = "md-problems";
    this.problems.hidden = true;
    this.root.append(wrap, this.problems);
    void this.start(canvas);
  }

  private async start(canvas: HTMLCanvasElement) {
    try {
      const [engine, mods] = await Promise.all([createSayShape(canvas, { scene: true, behavior: true, presets: true, padding: 4 }), sayShapeModules()]);
      if (this.gone) { engine.destroy(); return; }
      this.engine = engine;
      const offs = [
        watchSiteTheme(engine, { light: mods.lightTheme, dark: mods.darkTheme }),
        engine.on("open", ({ url }) => { window.open(url, "_blank", "noopener"); }),
        engine.on("diagnostics", (found) => this.showProblems(found.filter(mods.needsFix))),
      ];
      this.stop = () => offs.forEach((off) => off());
      engine.setSpec(this.spec);
      this.showProblems(engine.diagnostics.filter(mods.needsFix));
    } catch (e) {
      // The block's own text shows instead.
      this.root.closest(`.${BLOCK_CLASS}`)?.classList.remove("drawn");
      console.error("SayShape:", e);
    }
  }

  /** Lines SayShape couldn't read, listed under the interface. The rest is still drawn. */
  private showProblems(found: Diagnostic[]) {
    this.problems.hidden = found.length === 0;
    const lines = new Set(found.map((d) => d.line)).size;
    const summary = document.createElement("summary");
    summary.textContent = lines === 1 ? "1 line needs a fix" : `${lines} lines need a fix`;
    const list = document.createElement("ul");
    for (const d of found) {
      const item = document.createElement("li");
      item.textContent = `Line ${d.line} of this block: ${d.message}`;
      list.append(item);
    }
    this.problems.replaceChildren(summary, list);
  }

  place(host: Element, spec: string) {
    host.append(this.root);
    host.classList.add("drawn");
    if (spec !== this.spec) {
      this.spec = spec;
      this.engine?.setSpec(spec);
    }
    // Its place on the page changed: the selectable text and screen reader layers are measured again.
    this.engine?.invalidate("layout");
  }

  destroy() {
    this.gone = true;
    this.stop?.();
    this.engine?.destroy();
    this.root.remove();
  }
}

export class Blocks {
  private views: BlockView[] = [];

  /** Draw every block in a document that was just rendered. Returns how many there are. */
  update(doc: ParentNode): number {
    const hosts = [...doc.querySelectorAll(`.${BLOCK_CLASS}`)];
    const specs = hosts.map((h) => h.textContent ?? "");
    const old = this.views;
    const from = matchBlocks(old.map((v) => v.spec), specs);
    this.views = hosts.map((host, i) => {
      const view = from[i] === null ? new BlockView() : old[from[i]!]!;
      view.place(host, specs[i]!);
      return view;
    });
    for (const view of old) if (!this.views.includes(view)) view.destroy();
    return hosts.length;
  }

  destroy() {
    this.views.forEach((v) => v.destroy());
    this.views = [];
  }
}
