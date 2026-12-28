/**
 * A stand-in for <canvas> and its 2D context, so the real SayShape engine can run
 * in Node. The context draws nothing; it records every drawing call together
 * with the style that was active, which is what tests need to check colors,
 * fonts and text.
 */

/** A drawing call that put something on screen, with the style in effect. */
export interface DrawOp {
  op: string;
  args: unknown[];
  fillStyle: string;
  strokeStyle: string;
  font: string;
  globalAlpha: number;
  /** Colors used by a CanvasGradient fill or stroke (when applicable). */
  gradientStops?: Array<{ offset: number; color: string }>;
  /** For text: where x is on the text (left, center, right, start or end). */
  textAlign: string;
  /** The rectangle drawing was clipped to (canvas clip() with a rect path), if any. */
  clip?: { x: number; y: number; w: number; h: number };
  /** The canvas filter in effect (blur(…)), when it isn't "none". */
  filter?: string;
  /** The shadow drawn with it, when there is one: a color that isn't transparent and a blur or offset. */
  shadow?: { color: string; blur: number; offsetY: number };
}

/** Calls that mark pixels. Everything else (paths, transforms, state) only prepares. */
const DRAWING_OPS = new Set(["fill", "stroke", "fillRect", "strokeRect", "fillText", "strokeText", "drawImage"]);
const USES_FILL = new Set(["fill", "fillRect", "fillText"]);

interface FakeGradient {
  stops: Array<{ offset: number; color: string }>;
  addColorStop(offset: number, color: string): void;
}

interface Style {
  fillStyle: string | FakeGradient;
  strokeStyle: string;
  font: string;
  globalAlpha: number;
  [key: string]: unknown;
}

/** The shadow a drawing call casts under the current style, or nothing when it casts none. */
function shadowOf(style: Style): { shadow?: NonNullable<DrawOp["shadow"]> } {
  const color = typeof style.shadowColor === "string" ? style.shadowColor : "";
  const blur = Number(style.shadowBlur ?? 0), offsetY = Number(style.shadowOffsetY ?? 0);
  if (!color || color === "transparent" || /^rgba\(.*,\s*0\)$/.test(color) || (!blur && !offsetY)) return {};
  return { shadow: { color, blur, offsetY } };
}

const initialStyle = (): Style => ({ fillStyle: "#000000", strokeStyle: "#000000", font: "10px sans-serif", globalAlpha: 1, filter: "none" });

/** Width of text in a font, with a fixed advance per character (same rule as MonoMeasurer). */
export function monoWidth(text: string, font: string, advance = 0.55): number {
  const size = Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 10);
  return text.length * size * advance;
}

/**
 * Create a recording 2D context. Unknown methods are accepted and recorded,
 * so components can use any canvas API without the stand-in needing updates.
 */
export function createRecordingContext(): { context: CanvasRenderingContext2D; take(): DrawOp[] } {
  let style = initialStyle();
  const stack: Style[] = [];
  let log: DrawOp[] = [];
  // The current path when it's a single rectangle, so clip() can be recorded.
  let pathRect: { x: number; y: number; w: number; h: number } | null = null;
  let pathParts = 0;

  const createGradient = (): FakeGradient => {
    const stops: FakeGradient["stops"] = [];
    return { stops, addColorStop(offset, color) { stops.push({ offset, color }); } };
  };
  const methods: Record<string, (...args: unknown[]) => unknown> = {
    save: () => { stack.push({ ...style }); },
    beginPath: () => { pathRect = null; pathParts = 0; },
    rect: (x, y, w, h) => { pathParts++; pathRect = pathParts === 1 ? { x: Number(x), y: Number(y), w: Number(w), h: Number(h) } : null; },
    clip: () => {
      if (!pathRect) return;
      const c = style.clip as DrawOp["clip"] | undefined;
      const r = pathRect;
      if (!c) { style.clip = r; return; }
      const x = Math.max(c.x, r.x), y = Math.max(c.y, r.y);
      style.clip = { x, y, w: Math.max(0, Math.min(c.x + c.w, r.x + r.w) - x), h: Math.max(0, Math.min(c.y + c.h, r.y + r.h) - y) };
    },
    restore: () => { style = stack.pop() ?? style; },
    measureText: (text) => ({ width: monoWidth(String(text), style.font) }),
    isPointInPath: () => false,
    isPointInStroke: () => false,
    getLineDash: () => [],
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    createLinearGradient: createGradient,
    createRadialGradient: createGradient,
  };

  const target = {} as Record<string, unknown>;
  const context = new Proxy(target, {
    get(_t, prop) {
      if (typeof prop !== "string") return undefined;
      if (prop in methods) return methods[prop];
      if (prop in style) return style[prop];
      if (prop === "canvas") return undefined;
      return (...args: unknown[]) => {
        if (["moveTo", "lineTo", "arc", "arcTo", "bezierCurveTo", "quadraticCurveTo", "ellipse", "roundRect"].includes(prop)) { pathParts++; pathRect = null; }
        if (!DRAWING_OPS.has(prop)) return undefined;
        const fill = USES_FILL.has(prop);
        const colored = prop !== "drawImage";
        const paint = (fill ? style.fillStyle : style.strokeStyle) as string | FakeGradient;
        const gradient = colored && typeof paint !== "string" ? paint : null;
        log.push({
          op: prop,
          args,
          // Keep the first stop as the representative color for older tests;
          // expose the entire gradient for the new chart assertions.
          fillStyle: colored && fill ? (gradient ? (gradient.stops[0]?.color ?? "") : style.fillStyle as string) : "",
          ...(gradient ? { gradientStops: gradient.stops.map((stop) => ({ ...stop })) } : {}),
          strokeStyle: colored && !fill ? (gradient ? (gradient.stops[0]?.color ?? "") : style.strokeStyle as string) : "",
          font: prop.endsWith("Text") ? style.font : "",
          globalAlpha: style.globalAlpha,
          textAlign: prop.endsWith("Text") ? String(style.textAlign ?? "start") : "",
          ...(style.clip ? { clip: style.clip as DrawOp["clip"] } : {}),
          ...(style.filter !== "none" ? { filter: String(style.filter) } : {}),
          ...shadowOf(style),
        });
        return undefined;
      };
    },
    set(_t, prop, value) {
      if (typeof prop === "string" && typeof value === "function") {
        // A method put in place of the stand-in's own (the engine's text layer wraps fillText).
        methods[prop] = value as (...args: unknown[]) => unknown;
      } else if ((prop === "fillStyle" || prop === "strokeStyle") && value && typeof value === "object" && "addColorStop" in value) {
        (style as Record<string, unknown>)[prop] = value;
      } else if (typeof prop === "string") {
        style[prop] = typeof value === "number" || typeof value === "string" ? value : String(value);
      }
      return true;
    },
    has(_t, prop) {
      return typeof prop === "string" && prop in style;
    },
  }) as unknown as CanvasRenderingContext2D;

  return {
    context,
    take() {
      const out = log;
      log = [];
      return out;
    },
  };
}

type Listener = (event: unknown) => void;

/** The parts of HTMLCanvasElement the engine uses, plus a way to send it events. */
export class FakeCanvas {
  width = 300;
  height = 150;
  tabIndex = -1;
  readonly style: Record<string, string> = {};
  readonly parentElement = null;
  private attrs = new Map<string, string>();
  private listeners = new Map<string, Set<Listener>>();
  private recorder = createRecordingContext();

  getContext(kind: string): CanvasRenderingContext2D | null {
    return kind === "2d" ? this.recorder.context : null;
  }

  /** Drawing calls since the last call to take(). */
  takeDrawOps(): DrawOp[] {
    return this.recorder.take();
  }

  setAttribute(name: string, value: string): void { this.attrs.set(name, value); }
  getAttribute(name: string): string | null { return this.attrs.get(name) ?? null; }

  addEventListener(type: string, fn: Listener): void {
    let set = this.listeners.get(type);
    if (!set) this.listeners.set(type, (set = new Set()));
    set.add(fn);
  }

  removeEventListener(type: string, fn: Listener): void {
    this.listeners.get(type)?.delete(fn);
  }

  /** Deliver an event to the engine's listeners. Returns true if a listener called preventDefault. */
  dispatch(type: string, init: Record<string, unknown> = {}): boolean {
    let prevented = false;
    const event = { type, ...init, preventDefault: () => { prevented = true; } };
    for (const fn of [...(this.listeners.get(type) ?? [])]) fn(event);
    return prevented;
  }

  setPointerCapture(_id: number): void {}

  /** Whether the canvas itself has keyboard focus (rather than a text box over a field). */
  focused = false;
  focus(): void { this.focused = true; }
  blur(): void { this.focused = false; }
  releasePointerCapture(_id: number): void {}

  getBoundingClientRect() {
    return { left: 0, top: 0, x: 0, y: 0, right: this.width, bottom: this.height, width: this.width, height: this.height };
  }
}

/**
 * Path2D doesn't exist in Node, so install an inert stand-in when it's missing.
 * Point tests (`isPointInPath`) always miss.
 */
export function ensurePath2D(): void {
  const g = globalThis as { Path2D?: unknown };
  if (typeof g.Path2D === "undefined") {
    g.Path2D = class Path2D {
      constructor(_d?: unknown) {}
      addPath(): void {}
      closePath(): void {}
      moveTo(): void {}
      lineTo(): void {}
      arc(): void {}
      rect(): void {}
    };
  }
}
