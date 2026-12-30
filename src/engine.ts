/**
 * The SayShape engine: owns a canvas and runs the pipeline
 *
 *   spec text → parse → tree → layout → boxes → paint → pixels
 *                                  ↑                    │
 *                state ←── actions ←── pointer/keyboard ┘
 *
 * Each stage only re-runs when its inputs change: editing the spec re-parses,
 * changing state re-lays out, hovering only repaints.
 */
import { SharpView, type SharpPart } from "./sharp";
import { SCREEN_MS, SCREEN_SHADOW, screenPose, Swaps, type LeavingScreen } from "./swaps";
import { GLASS_BLUR, GlassCache, platformScratch, POPUP_TINT, popupTheme } from "./glass";
import { MOTION } from "./design";
import { isForcedColors } from "./scrim";
import { paintGlassPanel } from "./glass-panel";
import { capsuleRadius } from "./components/glass-pill";
import { themedRectPath } from "./corners";
import { parseActions, runActions, type Action } from "./actions";
import { fillTint } from "./components/util";
import { MAX_RULE_LIST, realClock, RULE_OPS, RuleRunner, type Clock, type RuleDef } from "./behavior";
import { RULE_FUNCTIONS } from "./math";
import { PropReader, type ChildTransform, type ComponentDef, type DragContext, type ElementView, type LayoutContext, type PaintContext, type PopupContext, type PressContext } from "./component";
import { Emitter } from "./emitter";
import { locateOf, scopeOf } from "./each";
import { domEditorHost } from "./dom-editor";
import { noEditor, valueStamp, type EditorHost, type EditorSpec } from "./editor";
import { isList, makeList } from "./data";
import { findItem, getIn, PATH, placeOf, setIn, type Locate, type Place } from "./paths";
import { applyTransform, composeTransform, createLayoutContext, isVisible, screenBoxes, walkBoxes } from "./layout";
import { Loading, type LoadingView } from "./loading";
import { APPEAR_MS, ENTER_MS, ENTER_ROLES, enterPose, lineShift, MAX_STAGGER_STEPS, movedId, MotionStarts, MotionValues, SIGHT_PX, STAGGER_MS, type EnterPose, type EnterRole } from "./motion";
import { easeInOut, easeOut, paintGenericGhost } from "./ghost";
import { placePopup, POPUP_MARGIN, type PopupState, type Viewport } from "./popup";
import { localToday, parseDate } from "./dates";
import { parse, type ParseResult } from "./parser";
import { Registry } from "./registry";
import { actualScope, Store } from "./state";
import { UNDO, UNDO_LABEL, undoButton, undoNode, type Undoable } from "./components/undo";
import { ListMoves } from "./moves";
import { PUT_BACK, WHAT_IF, whatIfLine, whatIfNode, whatIfText } from "./components/what-if";
import { CanvasMeasurer, ellipsize, font as fontString, wrapText } from "./text";
import { defaultTheme, forcedColorsTheme, isDarkTheme, PHONE_WIDTH, themeFromCSS, type Theme } from "./theme";
import { applyLook, CHAT_DENSITY, lookKey, type AppliedLook, type Look } from "./look";
import { fillGradient } from "./fills";
import { pageOf } from "./palettes";
import { Inspector } from "./inspector";
import { browserImageLoader, ImageCache, type ImageLoader, type ImagePolicy } from "./images";
import { domAccessibilityHost } from "./a11y/dom";
import { noAccessibility, type AccessibilityHost, type MirrorEvents, type MirrorKey } from "./a11y/host";
import { accessibleKey, type AccessibleNode } from "./a11y/semantics";
import { buildAccessibilityTree } from "./a11y/tree";
import { plainText } from "./a11y/text";
import { emittedValue, hideInText, hideSecretsIn, MAX_REMEMBERED, secretValues } from "./secrets";
import { TextCollector } from "./text-layer/collect";
import { domTextLayer } from "./text-layer/dom";
import { noTextLayer, OVERSCAN, SELECTABLE, SETTLE_MS, TEXT_MAX_WAIT_MS, TOUCH_SELECT_DEFAULT, type TextLayerHost } from "./text-layer/host";
import type { Box, Diagnostic, HitRegion, HitTarget, SayShapeNode, Rect, Value } from "./types";
import type { ExpressionFunctions, Scope } from "./expr";
import { numberFromText } from "./text-checks";

export interface Metrics {
  nodes: number;
  parseMs: number;
  layoutMs: number;
  paintMs: number;
  width: number;
  height: number;
  pixelWidth: number;
  pixelHeight: number;
}

export interface SayShapeEvents {
  /** An `emit:` action ran. This is how the host app (or a model) hears about user intent. */
  action: { name: string; value: Value | undefined; node: SayShapeNode };
  /** An `open:` action or a link's href ran: the host should open this https address in a new tab. */
  open: { url: string };
  /** A state value changed. */
  change: { key: string; value: Value };
  /** A frame was painted. */
  render: Metrics;
  /** Parse diagnostics changed. */
  diagnostics: Diagnostic[];
  /** Inspect mode selected (or cleared) a node. */
  inspect: { node: SayShapeNode; box: Box } | null;
  /** A notify: action (or the host) showed a message. */
  notify: { text: string };
  /** The visible screen changed, through go:, back or the host. */
  navigate: { screen: string; from: string | undefined };
  /** Behavior on: the spec's rules, how many are running, or whether they're paused, changed. */
  rules: RuleStatus;
}

/** A spec's rules right now (behavior on). */
export interface RuleStatus {
  /** Rules the spec has. */
  count: number;
  /** Rules whose condition holds, so they tick. */
  running: number;
  /** Paused by the host (pauseRules), a hidden page, the canvas out of sight, reduced motion waiting for a press, or streaming. */
  paused: boolean;
}

export interface SayShapeOptions {
  components: ComponentDef[];
  /** A fixed theme, or "auto" to follow light/dark mode and --sayshape-* CSS variables. */
  theme?: Theme | "auto";
  /** Fixed CSS width. Default: the canvas parent's width, tracked on resize. */
  width?: number;
  minHeight?: number;
  /** Padding around the whole screen. */
  padding?: number;
  /**
   * Motion: new elements fade in, enter= entrances play, values glide. Default
   * true. Reduced motion (the reducedMotion option, else the system setting)
   * turns it off whatever this says: everything is drawn in its final state.
   */
  animate?: boolean;
  /**
   * Hosts images may load from, besides the page's own origin, e.g.
   * ["cdn.example.com", "*.images.example.com"]. Other images are blocked and
   * show their description instead. Default: none.
   */
  imageHosts?: string[];
  /** Custom image loading (server rendering, tests, a CDN signer). Default: an <img> with CORS. */
  loadImage?: ImageLoader;
  /** Problems found while running, like a blocked image. Default: console.warn with a "SayShape:" prefix. */
  onWarning?: (message: string) => void;
  /**
   * Places a real text box over a field while someone types in it. Default:
   * an <input> next to the canvas in browsers, nothing elsewhere.
   * sayshape/testing passes a fake one.
   */
  editor?: EditorHost;
  /**
   * The part of the canvas people can see, in canvas CSS pixels, for placing
   * popups. Default: worked out from the canvas's place in the window (in
   * Node, everything from the top down).
   */
  viewport?: () => Viewport;
  /**
   * Today's date as YYYY-MM-DD, for date pickers. Default: the device's local
   * calendar day. Pass a fixed one in tests and screenshots.
   */
  today?: () => string;
  /**
   * Device pixels per CSS pixel in the canvas bitmap. Default: the window's
   * devicePixelRatio. picture() uses 2, so a saved image is sharp in a slide
   * or an email even when the screen it came from isn't.
   */
  pixelRatio?: number;
  /**
   * Where screen-reader output goes. Default: live regions next to the
   * canvas in browsers, nothing elsewhere. "off" turns it off;
   * sayshape/testing passes a recording host.
   */
  accessibility?: AccessibilityHost | "off";
  /**
   * Make the text on the canvas selectable, copyable and findable (Ctrl/Cmd+F):
   * an invisible layer of real text over the canvas, for text, stat and table
   * elements. The canvas stays the only thing that draws. Default true; false
   * adds nothing to the page. sayshape/testing passes a recording layer.
   */
  selectText?: boolean | TextLayerHost;
  /**
   * With the text layer on: whether a long press on touch screens selects the word under the finger,
   * with the platform's own handles and Copy menu (default off for now, see TOUCH_SELECT_DEFAULT; false keeps mouse and pen selection only).
   */
  selectTouch?: boolean;
  /**
   * Experimental, opt-in behavior: `every` rules that
   * change state on an interval, and dragging in scenes. Default off: the
   * language is exactly what it was.
   */
  behavior?: boolean;
  /**
   * Let people change the shape of a chart (bars to a line, say) by
   * touching it: a small button at the chart's top right opens a list of
   * the shapes that suit its data (src/components/chart-shape.ts). The
   * choice is view state, so the spec and the app's state never change.
   * Default on; false turns it off completely, and charts draw exactly as
   * they did before it existed.
   */
  changeChartShape?: boolean;
  /**
   * For specs written layout first, data last. While a spec streams in
   * (beginStream to endStream), a name an element reads that isn't declared
   * yet draws as a loading placeholder (the same as setAwaiting(true)), and
   * the "isn't state" warning for it waits until the stream ends. Default
   * off: a streamed spec then behaves exactly as before.
   */
  streamPlaceholders?: boolean;
  /**
   * Opt-in presets: `report` blocks (src/presets/report.ts) are expanded into
   * ordinary elements when the spec is read. `expandedSpec` shows what they
   * became. Off (default), `report` is an unknown element, as before.
   */
  presets?: boolean;
  /** Where time comes from: scene motion, fade-ins and rules. Default the real clock; sayshape/testing passes one a test advances. */
  clock?: Clock;
  /**
   * Whether the person prefers reduced motion. Default: the system setting.
   * With it, nothing animates (as with animate: false), and rules don't start
   * until the person first presses or types something here.
   */
  reducedMotion?: boolean;
  /**
   * Whether the person prefers less transparency. Default: the system setting
   * (prefers-reduced-transparency). With it, glass cards are drawn solid.
   */
  reducedTransparency?: boolean;
  /**
   * Show an open list, menu, calendar or dialog as a sheet at the bottom of
   * the screen, which a swipe down closes, wherever it fits there. Default:
   * on a phone (a canvas narrower than 600 px, where touch is the main
   * pointer). Inside a frame taller than a phone's screen, as in some chat
   * apps, the engine can't tell where the bottom of the screen is, so they
   * open beside what opened them as usual.
   */
  sheets?: boolean;
  /**
   * After a press removes something (`remove:`, `clear:`), the message says so with an Undo
   * that puts it back. Default true. Never when the same press also sends an `emit:` or opens
   * a link: your app may have acted on it. false turns it off.
   */
  undo?: boolean;
  /**
   * Draw a card that is the spec's only top-level element without its border,
   * shadow and padding, for hosts that already frame the view (chat apps).
   * Nested cards keep their frame. Default false.
   */
  bareRootCard?: boolean;
  /**
   * Whether a spec's look line (`look mood=bold type=editorial`, src/look.ts)
   * changes the look: tokens laid over this theme, never colors of its own.
   * Default true; false keeps the host's look and reports the line with a warning.
   */
  look?: boolean;
  /**
   * Where the view is shown. "chat": inside a chat app's message, which is
   * the frame and the background. The compact scale is then the default
   * density (tighter type, spacing and controls, list rows on one line where
   * they fit; a spec's own look density= still wins), surfaces are Hairline
   * (cards, lists and tables draw a 1px line in the page's color, with no
   * fill or shadow, whatever density the spec chose) and the screen's padding
   * defaults to CHAT_PADDING. The engine never paints a background of its
   * own (it clears to transparent), so the host leaves its page showing
   * through. Default: none, the look exactly as before. On any host, a
   * canvas narrower than PHONE_WIDTH draws with the theme's phone sizes
   * where it has them (the compact scale does).
   */
  context?: "chat";
}

/** The page gradient runs mostly down, a little across. */
const PAGE_ANGLE = 160;
/** The least room between a painted page\'s edge and what is on it. */
const PAGE_PAD = 20;
/** The padding around the whole screen in a chat (context "chat"): room for focus rings and card shadows, no more. */
export const CHAT_PADDING = 12;

/** The widest picture() draws, in CSS pixels, so a very wide table can't make a huge image. */
export const MAX_PICTURE_WIDTH = 2400;


export class SayShape {
  readonly canvas: HTMLCanvasElement;
  readonly registry: Registry;
  readonly state = new Store();
  readonly inspector: Inspector;
  private images: ImageCache;
  private events = new Emitter<SayShapeEvents>();
  private g: CanvasRenderingContext2D;
  private measurer: CanvasMeasurer;
  private opts: SayShapeOptions;
  theme: Theme;
  /** The spec's look line's choices, laid over the host's theme (null: none). */
  private lookChoice: Look | null = null;
  /** Whether the last layout was narrower than PHONE_WIDTH, so the theme's phone sizes apply. */
  private phone = false;

  private source = "";
  private streaming = false;
  private parsed: ParseResult | null = null;
  private rootBox: Box | null = null;
  private hits: HitRegion[] = [];
  /** Whether a region this frame was grown for fingers (addHit's reach), so trimReach has work to do. */
  private grew = false;
  /** While painting the children of elements that scroll: what each shows, innermost last. */
  private clips: Array<{ rect: Rect; owner: Box }> = [];
  /** While painting inside an element that draws its children scaled (a slide): from there to the screen. */
  private xform: ChildTransform | null = null;
  /** The box trees as they sit on the screen (screenBoxes), worked out once per layout. */
  private screen: { root: Box | null; modal: Box | null; at: { root: Box | null; modal: Box | null } } | null = null;
  /** The open overlay (a dialog), laid out on its own over the screen, or null. */
  private modal: Box | null = null;
  /** Where the open overlay's hit regions start in this.hits (only those take presses and Tab). */
  private modalFrom = -1;
  /** What had focus before the overlay opened, given back when it closes. */
  private beforeModal: HitTarget | null = null;
  private modalKey = "";
  /** Overlays closed by the person (Escape, ×, outside) whose bind= couldn't be written (a derived value): kept closed until it goes false. */
  private dismissed = new Set<string>();
  /** Where the latest press was: an overlay opens near it when nothing bounds what's in sight (a host that grows to fit). */
  private lastPressY: number | null = null;
  /** The focused region last scrolled into sight, so a person's own scrolling isn't undone. */
  private revealed = "";
  /** When each element's fade-in, entrance or long-running motion began, by id; see MotionStarts. */
  private starts = new MotionStarts();
  /** This frame: some entrance is waiting to be scrolled into sight (scrolling then repaints). */
  private waitingForSight = false;
  /** Something painted this frame follows the visible area (a table's sticky header): scrolling repaints. */
  private followsSight = false;
  /** The part of the canvas in sight, read at most once per frame, when an entrance first asks. */
  private sightArea: Viewport | null = null;
  /** Where each element's entrance was in the last frame, by id, for tools and tests. */
  private entrances = new Map<string, { role: EnterRole; progress: number }>();
  private transitions = new MotionValues();
  /** Per-element view state (a table's scroll offset), by element id; see ElementView. */
  private views = new Map<string, ElementView>();
  /** This engine draws a saved picture (picture()'s copy): layout shows everything, with no controls. */
  private drawingPicture = false;
  private loading: Loading;
  /** Screens visited before the current one, for back. */
  private history: string[] = [];
  private toast: { text: string; shownAt: number; ms: number; undo: Undoable | null } | null = null;
  /** Where the message is this frame, and its Undo (also in this.hits). */
  private toastAt: { panel: Rect; lines: string[]; lh: number; undo: Box | null } | null = null;
  private moves = new ListMoves();
  /** While rows slide up, the canvas stays as tall as it was, so nothing on its way is cut off. */
  private heldHeight = 0;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private dirty = { parse: true, layout: true, paint: true };
  /** Glass cards' blurred backdrops (src/glass.ts), kept while nothing behind them changes. */
  private glass = new GlassCache();
  /** While the page is zoomed: what's in sight, drawn again at the zoomed size (src/sharp.ts). */
  private sharp: SharpView | null = null;
  private sharpGlass: GlassCache | null = null;
  /** The part being drawn again, during that second paint. */
  private sharpening: SharpPart | null = null;
  /** Moves on whenever a frame is asked for from outside painting: a kept backdrop from an older one is stale. */
  private backdropGen = 0;
  /** Whether paint is running, and whether something painted so far this frame asked for another (an animation). */
  private painting = false;
  private animatedSoFar = false;
  private frame = 0;
  /** Set by destroy(): late callbacks (fonts loading, images settling) must not draw again. */
  private destroyed = false;
  private width = 0;
  private lastDiagKey = "";
  /** Warnings about the data the last layout showed, on their lines (see diagnostics). */
  private dataDiagnostics: Diagnostic[] = [];
  /** dataDiagnostics as JSON, to tell when a layout's findings changed ("" for none). */
  private dataKey = "";
  private cleanup: Array<() => void> = [];
  private clock: Clock;
  /** Rules (behavior on, and the spec has some), or null: nothing runs and nothing is checked. */
  private rules: RuleRunner | null = null;
  /** Names dialogs bind: rules can't write them (opening one moves focus with no press). */
  private dialogBinds = new Set<string>();
  /** Places written by the drag in progress: rules don't write over them while it's held. */
  private dragHeld: Place[] = [];
  /** Where the current drag last was: a cancelled gesture ends there (a tap that's taken away never moved). */
  private dragAt = { x: 0, y: 0 };
  /** A rule's tick is writing now: its writes aren't the drag's, so they aren't held. */
  private ruleWriting = false;
  /** The screen last changed because of a rule, not the person: screen reader updates are throttled and quiet. */
  private ruleDriven = false;
  private lastQuietUpdate = -Infinity;
  private a11yTimer: unknown = null;
  /** The text layer and what feeds it, or null when the selectText option is off (nothing is recorded or created then). */
  private text: { host: TextLayerHost; collector: TextCollector } | null = null;
  private textTimer: ReturnType<typeof setTimeout> | null = null;
  /** The hash of the last frame seen, and when the layer first fell behind it (null while it is up to date). */
  private textSeen = -1;
  private textSince: number | null = null;
  /** What the layer was last built from: the frame's lines (hash) and the part of the page they were kept for. */
  private textBuilt: { hash: number; from: number; to: number } | null = null;
  /** Whether the person has pressed or typed anything here (reduced motion: rules wait for it). */
  private interacted = false;
  private behaviorBound = false;
  private hostPaused = false;

  hover: HitTarget | null = null;
  /** What hover hooks (ComponentDef.hover) were last told the mouse is over: never a tip, a popup's part or a finger. */
  private hoverSent: HitTarget | null = null;
  /** The pointer resting on the canvas is a mouse or pen (not a finger), so moving parts under it can be hovered. */
  private mouseOver = false;
  /** The element being dragged, while the pointer is held on one that defines drag. */
  private dragging: HitTarget | null = null;
  focus: HitTarget | null = null;
  /** A row was just left out: the next layout moves focus to the what-if line's Put back. */
  private focusPutBack = false;
  pressed: HitTarget | null = null;
  pointer: { x: number; y: number } | null = null;
  /** The element whose tip a tap pinned open, by id, until another press. */
  private tipPinned: string | null = null;
  /** A tip hidden with Escape stays hidden until the pointer or focus moves to something else. */
  private tipHidden: string | null = null;
  /** The tip drawn in the last frame: its element and where it was, so the pointer can move onto it. */
  private tipShown: { target: HitTarget; rect: Rect } | null = null;
  /** What was pinned when the latest pointer press began (undefined outside a press), so a second tap hides it. */
  private tipAtDown: string | null | undefined = undefined;
  /** Where the last press went down, to tell a tap from a drag. */
  private downAt: { x: number; y: number } | null = null;
  /** Whether the latest press was a finger's. */
  private downTouch = false;
  /** The focus and hover last seen by the tip, so moving to something else resets what Escape hid or a tap pinned. */
  private tipLastFocus = "";
  private tipLastHover = "";
  private keyboardMode = false;
  /** Returning focus to the canvas after Escape must not restart the editor. */
  private returningFromEditor = false;
  private warn: (message: string) => void;
  private editorHost: EditorHost;
  private a11y: AccessibilityHost;
  /** Set when layout ran, so the mirror is rebuilt after the next paint (not on every hover). */
  private a11yDirty = true;
  /** The last frame's hit regions, briefly: their keys and a sum of where they are (see noteRegionChanges). */
  private regionKeys: { keys: string; spot: number } | null = null;
  private regionsMovedAt = 0;
  /** Whether the last mirror update was busy (streaming or loading), to say "Ready" when it ends. */
  private wasBusy = false;
  /** The field being typed into, if any. */
  editing: HitTarget | null = null;
  /** What was last typed and the value it wrote, so writing "1." (stored as 1) doesn't rewrite the field to "1". */
  private typed: { text: string; value: Value } | null = null;
  /** In a number field, text typed last that isn't a number (and so wasn't written). */
  private unparsed: string | null = null;
  /** Whether anything was typed since the field was opened: only then does leaving it show what's wrong. */
  private edited = false;
  /** Layout warnings already reported for this spec, so a list problem isn't repeated every frame. */
  private warned = new Set<string>();
  /** The open popup, if any: its owner, its transient state, and where it was placed. */
  private popup: { owner: HitTarget; state: PopupState; area: Rect | null; openedAt: number; /** As a sheet: the whole panel, with the grabber above the list. */ sheet?: Rect | undefined } | null = null;
  /** The open dialog is a sheet at the bottom of the screen. */
  private modalSheet = false;
  /** A finger moving a sheet, or the sheet on its way after it let go: back to its place, or out. */
  private sheetMove: { from: number; dy: number; active: boolean; gone?: { at: number; out: boolean } } | null = null;
  /** The dialog open now and since when, for its entrance. */
  private modalSince: { id: string; at: number } | null = null;
  /** The open popup's hit regions from the latest frame, checked before the screen's. */
  private popupHits: HitRegion[] = [];
  /** Set when a press outside an open popup closed it, so its release does nothing either. */
  private swallowRelease = false;

  metrics: Metrics = { nodes: 0, parseMs: 0, layoutMs: 0, paintMs: 0, width: 0, height: 0, pixelWidth: 0, pixelHeight: 0 };

  constructor(canvas: HTMLCanvasElement, opts: SayShapeOptions) {
    this.canvas = canvas;
    this.opts = opts;
    this.clock = opts.clock ?? realClock;
    this.registry = new Registry(opts.components).internal(whatIfLine).internal(undoButton);
    this.loading = new Loading(this.registry);
    const g = canvas.getContext("2d");
    if (!g) throw new Error("SayShape needs a 2D canvas context");
    this.g = g;
    this.measurer = new CanvasMeasurer(g);
    this.phone = opts.width !== undefined && opts.width < PHONE_WIDTH;
    this.theme = this.resolveTheme();
    this.inspector = new Inspector(this);
    this.editorHost = opts.editor ?? (typeof document !== "undefined" ? domEditorHost(canvas) : noEditor);
    const warn = (this.warn = opts.onWarning ?? ((m: string) => { if (typeof console !== "undefined") console.warn(`SayShape: ${m}`); }));
    this.images = new ImageCache(() => this.imagePolicy(), opts.loadImage ?? browserImageLoader, () => this.invalidate("paint"), () => this.clock.now(), warn);

    canvas.tabIndex = 0;
    canvas.style.outline = "none";
    // Vertical swipes scroll the page and pinches zoom; horizontal drags reach
    // the canvas (sliders). Also removes the tap delay, like "manipulation".
    canvas.style.touchAction = "pan-y pinch-zoom";
    if (!canvas.getAttribute("aria-label")) canvas.setAttribute("aria-label", "Generated interface");
    const a = opts.accessibility;
    this.a11y = a === "off" ? noAccessibility : a ?? (typeof document !== "undefined" ? domAccessibilityHost(canvas) : noAccessibility);

    // A derived value that can't be worked out shows as nothing; say why, once per spec.
    this.state.onDerivedError = (d, error) => this.loadingView().waitsFor(d.name) || this.warnOnce(`derive ${d.name} on line ${d.line} couldn't be worked out, so it shows as nothing: ${error}`);
    this.state.subscribe((key, value) => {
      this.events.emit("change", { key, value });
      // A report names its table's columns from its data: read the spec again when the host's data for it arrives.
      const p = this.parsed;
      if (p?.presets?.reads.includes(key) && !p.state.some((s) => s.key === key)) this.invalidate("parse");
      this.invalidate("layout");
      this.rules?.check();
    });
    this.bindInput();
    this.bindEnvironment();
    this.a11y.connect?.(this.mirrorEvents());
    this.bindTextLayer();
  }

  // ---------------------------------------------------------------- spec

  /** Replace the whole spec. State is kept unless resetState is true. */
  setSpec(src: string, opts: { resetState?: boolean } = {}): void {
    if (opts.resetState) this.resetState();
    // An edit moves lines: what was already shown keeps its place in motion and doesn't play again.
    else if (src !== this.source) this.followLines(lineShift(this.source, src));
    this.closePopup(false);
    // A new spec starts with no tip pinned or hidden (its elements may share ids with the old one's).
    this.tipPinned = null;
    this.tipHidden = null;
    this.source = src;
    // A stream cut short by a whole new spec stops waiting for names too.
    if (this.streaming && this.opts.streamPlaceholders) this.setAwaiting(false);
    this.streaming = false;
    this.invalidate("parse");
  }

  get spec(): string {
    return this.source;
  }

  /** With presets on, the spec as ordinary SayShape, what its reports became; otherwise the spec as written. */
  get expandedSpec(): string {
    return this.parsed?.presets?.expanded ?? this.source;
  }

  /** Start a new streamed spec (e.g. a model response). Clears state by default. */
  beginStream(opts: { keepState?: boolean } = {}): void {
    if (!opts.keepState) this.resetState();
    this.closePopup(false);
    this.source = "";
    this.streaming = true;
    if (this.opts.streamPlaceholders) this.setAwaiting(true);
    this.invalidate("parse");
  }

  /** Append streamed text. Only complete lines are rendered. */
  push(chunk: string): void {
    this.source += chunk;
    if (chunk.includes("\n")) this.invalidate("parse");
  }

  endStream(): void {
    if (this.opts.streamPlaceholders) this.setAwaiting(false);
    this.streaming = false;
    this.invalidate("parse");
  }

  get isStreaming(): boolean {
    return this.streaming;
  }

  get tree(): SayShapeNode | null {
    return this.parsed?.root ?? null;
  }

  /** The laid-out boxes; while an overlay is open, it's the root's last child (drawn on top). */
  get boxes(): Box | null {
    const { root, modal: m } = this.screenTree();
    if (!root || !m) return root;
    return { ...root, h: Math.max(root.h, m.y + m.h), children: [...root.children, m] };
  }

  /**
   * Problems in the spec, by line: the parser's, then warnings about the data
   * the last layout showed (a chart with no numbers, values a total skipped),
   * each on the line that showed it.
   */
  /** The warnings about data alone (see diagnostics): what the last layout found wrong with the values it showed. */
  get dataWarnings(): readonly Diagnostic[] {
    return this.dataDiagnostics;
  }

  get diagnostics(): Diagnostic[] {
    const parsed = this.parsed?.diagnostics ?? [];
    if (!this.dataDiagnostics.length) return parsed;
    return [...parsed, ...this.dataDiagnostics].sort((a, b) => a.line - b.line);
  }

  /** The interactive regions registered while painting the last frame, in paint order. */
  get hitRegions(): readonly HitRegion[] {
    return this.hits;
  }

  /**
   * What the last frame is to a screen reader: each shown element's role,
   * name and state, in reading order (src/a11y). Null before the first frame.
   */
  accessibilityTree(): AccessibleNode | null {
    const screen = this.screenTree();
    if (!screen.root) return null;
    // While an overlay is open, it's all a screen reader (and Copy text) gets: what's behind is inert.
    const undo = this.toastAt?.undo;
    const shown = screen.modal ? [screen.modal] : screen.root.children;
    const root = screen.modal || undo ? { ...screen.root, children: undo ? [...shown, undo] : shown } : screen.root;
    return buildAccessibilityTree({
      root,
      hits: this.hits,
      registry: this.registry,
      scope: this.state.scope,
      label: this.canvas.getAttribute("aria-label") || "Generated interface",
      popupOwner: this.popup?.owner.node.id,
      popupState: this.popup?.state,
      today: this.today,
      view: (n) => this.views.get(n.id),
    });
  }

  /**
   * Every state value, with whatever a password field holds replaced by
   * "[hidden]" wherever it appears (src/secrets.ts). This is what to send a
   * host or a model along with an emit:, never `state.snapshot()`.
   */
  shareableState(): Record<string, Value> {
    return hideSecretsIn(this.state.snapshot(), this.secrets());
  }

  /** Every text a password field held when an action ran, so a copy made and the field cleared still hides. */
  private remembered = new Set<string>();

  /** Notes what password fields hold now (before an action runs: it may copy and clear them). */
  private rememberSecrets(): void {
    for (const v of secretValues(this.parsed?.root ?? null, this.state.scope)) {
      this.remembered.delete(v);
      this.remembered.add(v);
    }
    while (this.remembered.size > MAX_REMEMBERED) this.remembered.delete(this.remembered.values().next().value as string);
  }

  /** The texts password fields hold now, and every one they held when an action ran. */
  private secrets(): Set<string> {
    this.rememberSecrets();
    return new Set(this.remembered);
  }

  /**
   * The screen as plain text, for copying, since nothing on a canvas can be
   * selected: headings, text and values as shown, fields as "Label: value",
   * and tables and chart data as tab-separated rows that paste into a
   * spreadsheet as cells (src/a11y/text.ts). Buttons and other controls are
   * left out, and a password is never included. Empty before the first frame.
   */
  copyText(): string {
    const tree = this.accessibilityTree();
    return tree ? plainText(tree) : "";
  }

  on<K extends keyof SayShapeEvents>(name: K, fn: (p: SayShapeEvents[K]) => void): () => void {
    return this.events.on(name, fn);
  }

  /** @internal used by the inspector */
  emitInspect(p: SayShapeEvents["inspect"]): void {
    this.events.emit("inspect", p);
  }

  setTheme(theme: Theme | "auto"): void {
    this.opts.theme = theme;
    this.theme = this.resolveTheme();
    this.invalidate("layout");
  }

  // ---------------------------------------------------------------- loading

  /**
   * Name the state the host is still fetching (rows from a database, say).
   * Elements that read it, directly or through derive lines, draw a
   * placeholder shaped like themselves until it arrives, then draw in.
   * Call again with the names still loading, or [] when everything is here.
   */
  setLoading(names: Iterable<string>): void {
    if (this.loading.set(names, this.clock.now())) this.invalidate("layout");
  }

  /**
   * While on, any name an element reads that has no value yet counts as
   * loading. For a spec still streaming in, before the host knows which
   * names it will fill: elements wait as placeholders rather than "No data".
   */
  setAwaiting(on: boolean): void {
    if (this.loading.setAwaiting(on)) this.invalidate("layout");
  }

  /** The names setLoading last named. */
  get loadingNames(): readonly string[] {
    return this.loading.loadingNames;
  }

  private loadingView(): LoadingView {
    return this.loading.view(this.parsed?.derived ?? []);
  }

  // ---------------------------------------------------------------- pipeline

  /** Mark a stage (and everything after it) dirty and schedule a frame. */
  invalidate(stage: "parse" | "layout" | "paint" = "paint"): void {
    // A frame asked for while painting is an animation; one asked for from outside may change anything behind a glass card.
    if (this.painting) this.animatedSoFar = true;
    else this.backdropGen++;
    if (stage === "parse") this.dirty.parse = this.dirty.layout = this.dirty.paint = true;
    else if (stage === "layout") this.dirty.layout = this.dirty.paint = true;
    else this.dirty.paint = true;
    if (this.destroyed) return;
    if (!this.frame && typeof requestAnimationFrame !== "undefined") {
      this.frame = requestAnimationFrame(() => { this.frame = 0; this.renderNow(); });
    }
  }

  /** Run any dirty stages synchronously. */
  renderNow(): void {
    // While rules run, every frame counts toward the busy guard, with the tick before it.
    const timed = !!this.rules?.running;
    const began = timed ? this.clock.now() : 0;
    this.renderStages();
    if (timed) this.rules!.frameCost(this.clock.now() - began);
  }

  private renderStages(): void {
    this.runStages();
    // A hovered part that's gone (or now behind a dialog or popup) is left; what that writes shows in this same frame.
    if (this.syncHover()) this.runStages();
  }

  private runStages(): void {
    // An element growing into place (an accordion opening) is laid out again on each frame.
    if (this.growing) { this.growing = false; this.dirty.layout = true; this.dirty.paint = true; }
    if (this.dirty.parse) this.runParse();
    if (this.dirty.layout) this.runLayout();
    if (this.dirty.paint) this.runPaint();
    // Painting can ask for layout once (a scrolling element bringing the focused element into
    // view): do it in the same frame, so the screen never shows the step before.
    for (let pass = 0; pass < 3 && this.dirty.layout && !this.dirty.parse; pass++) {
      this.runLayout();
      this.runPaint();
    }
  }

  private runParse(): void {
    const t = this.clock.now();
    const s = this.theme.space;
    this.parsed = parse(this.source, this.registry, {
      partial: this.streaming,
      ...(this.opts.streamPlaceholders ? { deferUnknownNames: true } : {}),
      rootProps: { pad: String(this.opts.padding ?? (this.opts.context === "chat" ? CHAT_PADDING : 20)), gap: String(s.md) },
      // State the app set itself counts as known, so reading it isn't flagged.
      knownNames: Object.keys(this.state.snapshot()),
      ...(this.opts.behavior ? { behavior: true } : {}),
      ...(this.opts.presets ? { presets: true, presetValue: (n: string) => this.state.get(n) } : {}),
      ...(this.opts.look === false ? { look: false } : {}),
    });
    // A look line that arrived or changed: from the next layout on, the screen draws in it.
    const look = this.parsed.look ?? null;
    if (lookKey(look) !== lookKey(this.lookChoice)) {
      this.lookChoice = look;
      this.theme = this.resolveTheme();
    }
    this.parsed.root.props.gap = String(this.theme.space.md);
    // Nothing touches the edge of a page that's painted.
    if (pageOf(this.theme)) this.parsed.root.props.pad = String(Math.max(PAGE_PAD, Number(this.parsed.root.props.pad) || 0));
    for (const { key, value } of this.parsed.state) this.state.declare(key, value);
    this.warned.clear();
    this.state.derive(this.parsed.derived);
    this.syncScreen();
    if (this.opts.behavior) this.syncRules();
    this.metrics.parseMs = this.clock.now() - t;
    this.metrics.nodes = this.parsed.nodeCount;
    this.dirty.parse = false;
    // A new spec: its data is looked at again by the next layout.
    this.dataDiagnostics = [];
    this.dataKey = "";
    this.emitDiagnostics();
  }

  /** Tell listeners the diagnostics, when they changed. */
  private emitDiagnostics(): void {
    const all = this.diagnostics;
    const key = JSON.stringify(all);
    if (key !== this.lastDiagKey) { this.lastDiagKey = key; this.events.emit("diagnostics", all); }
  }

  /**
   * The data warnings one layout found: what elements noted on their own lines and what derive
   * lines noted, once each. While a spec streams in with placeholders, half-arrived data isn't reported.
   */
  private collectDataDiagnostics(found: ReadonlyArray<{ line: number; message: string }>): void {
    if (!this.parsed) return;
    const quiet = this.streaming && this.opts.streamPlaceholders;
    const seen = new Set<string>();
    const out: Diagnostic[] = [];
    for (const f of quiet ? [] : [...found, ...this.state.derivedNotes()]) {
      const k = `${f.line}\u0000${f.message}`;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({ line: f.line, severity: "warning", message: f.message });
    }
    // Most layouts find what the last one did (or nothing): only a change is told.
    const key = out.length ? JSON.stringify(out) : "";
    if (key === this.dataKey) return;
    this.dataKey = key;
    this.dataDiagnostics = out;
    this.emitDiagnostics();
  }

  /** The screen that go: or back left, while it slides out. */
  private leaving: LeavingScreen | null = null;
  private readonly swaps = new Swaps();
  /** Painting the screen that's sliding in: what's on it comes with it, instead of fading in too. */
  private arriving = false;

  /** Something laid out in the last pass is on its way to its size: the next frame lays out again. */
  private growing = false;

  private runLayout(): void {
    if (!this.parsed) return;
    const t = this.clock.now();
    const width = this.opts.width ?? (this.canvas.parentElement?.clientWidth || 600);
    this.width = width;
    // Crossing PHONE_WIDTH switches the theme's phone sizes on or off, before anything is laid out with them.
    const phone = width < PHONE_WIDTH;
    if (phone !== this.phone) {
      this.phone = phone;
      this.theme = this.resolveTheme();
      this.parsed.root.props.gap = String(this.theme.space.md);
    }
    const lv = this.loadingView();
    const scope = this.state.scope;
    const found: Array<{ line: number; message: string }> = [];
    const ctx = createLayoutContext(this.registry, this.theme, this.measurer, scope, (m) => this.layoutWarning(m), this.today, (n) => lv.isLoading(n, scopeOf(n, scope)), this.viewOf,
      (node, message) => { if (!lv.isLoading(node, scopeOf(node, scope))) found.push({ line: node.line, message }); },
      { changeChartShape: this.opts.changeChartShape !== false && !this.streaming, derived: this.parsed.derived, picture: this.drawingPicture, isLeftOut: this.leftOutCheck() });
    const motion = this.motionOn() && !this.drawingPicture;
    ctx.tween = (node, key, target, duration = MOTION.navigation) => this.transitions.value(node, key, target, t, duration, motion, () => { this.growing = true; });
    if (this.opts.bareRootCard) {
      const root = this.parsed.root;
      const top = ctx.visibleChildren(root).filter((n) => !this.registry.get(n.type)?.overlay);
      const only = top.length === 1 && top[0]!.type === "card" ? top[0]! : null;
      ctx.bare = (n) => n === only;
    }
    // While rows are left out for a what if, a line says so first on the screen (components/what-if.ts).
    const out = this.state.leftOut();
    const root = out.length ? { ...this.parsed.root, children: [whatIfNode(out), ...this.parsed.root.children] } : this.parsed.root;
    this.rootBox = ctx.layout(root, 0, 0, width);
    // Just after a row was taken out, the keyboard goes to the line's Put back, as it went to the chart's own before.
    if (this.focusPutBack) {
      this.focusPutBack = false;
      const line = this.rootBox.children.find((b) => b.node.type === WHAT_IF);
      if (line) this.focus = { node: line.node, box: line, detail: PUT_BACK };
    }
    let height = Math.max(this.rootBox.h, this.opts.minHeight ?? 0);
    const tallBefore = this.metrics.height;
    // An open overlay floats centred in what's in sight. One at a time: if several are open,
    // the first written shows, and the next when it closes.
    this.modal = null;
    for (const node of ctx.overlays ?? []) {
      const def = this.registry.get(node.type)?.overlay;
      if (!def) continue;
      if (!def.open(node, ctx)) { this.dismissed.delete(node.id); continue; }
      if (this.dismissed.has(node.id)) continue;
      const w = Math.max(0, Math.min(width, def.width(node, width, ctx)));
      const region = this.sheetRegion(width, height);
      let box = ctx.layout(node, region ? SHEET_MARGIN : (width - w) / 2, 0, region ? width - SHEET_MARGIN * 2 : w);
      this.modalSheet = !!region && box.h + SHEET_ROOM <= region.bottom - region.top;
      if (this.modalSheet) ctx.shift(box, 0, region!.bottom - SHEET_MARGIN - box.h);
      else {
        // Too tall for a sheet: laid out again at its own width, in the middle.
        if (region) box = ctx.layout(node, (width - w) / 2, 0, w);
        ctx.shift(box, 0, this.overlayTop(box.h, height));
      }
      this.modal = box;
      break;
    }
    if (this.modal) height = Math.max(height, this.modal.y + this.modal.h + (this.modalSheet ? 0 : OVERLAY_MARGIN));
    if (this.moves.laidOut(this.modal ? [this.rootBox, this.modal] : [this.rootBox], this.parsed, width, t, motion)) this.heldHeight = tallBefore;
    if (this.moves.moving(t)) { height = Math.max(height, this.heldHeight); this.invalidate("paint"); }
    else this.heldHeight = 0;
    // A popup that needs more room than the screen has makes the canvas taller while it's open.
    const area = this.placeOpenPopup(ctx, width, height);
    if (area && !this.popup?.sheet) height = Math.max(height, area.y + area.h + POPUP_MARGIN);
    const dpr = this.opts.pixelRatio ?? ((typeof window !== "undefined" && window.devicePixelRatio) || 1);
    const pw = Math.round(width * dpr), ph = Math.round(height * dpr);
    if (this.canvas.width !== pw) this.canvas.width = pw;
    if (this.canvas.height !== ph) this.canvas.height = ph;
    this.canvas.style.width = width + "px";
    this.canvas.style.height = height + "px";
    Object.assign(this.metrics, { width, height, pixelWidth: pw, pixelHeight: ph, layoutMs: this.clock.now() - t });
    this.dirty.layout = false;
    this.collectDataDiagnostics(found);
    if (this.growing) this.invalidate("paint");
    this.a11yDirty = true;
    this.refreshTargets();
  }

  /**
   * When the keyboard moves to something scrolled out of sight inside a
   * scrolling element, have that element bring it into view (once per move,
   * so scrolling away from the focused element afterwards isn't undone).
   */
  private revealFocus(): boolean {
    const f = this.focus;
    if (!f || !this.keyboardMode) { this.revealed = ""; return false; }
    const key = accessibleKey(f.node, f.detail);
    if (key === this.revealed) return false;
    const h = this.hits.find((r) => r.box.node.id === f.node.id && r.detail === f.detail);
    // From the innermost scrolling element out: each brings the part of it in sight into its own view.
    let rect: Rect = h ? { x: h.box.x, y: h.box.y, w: h.box.w, h: h.box.h } : { x: 0, y: 0, w: 0, h: 0 };
    let region = h;
    for (let depth = 0; region?.clip && region.clipOwner && depth < 20; depth++) {
      const c = region.clip, owner = region.clipOwner;
      if (rect.y < c.y - 0.5 || rect.y + rect.h > c.y + c.h + 0.5) {
        const def = this.registry.get(owner.node.type);
        if (def?.revealChild?.(owner, this.viewOf(owner.node), rect)) { this.invalidate("layout"); return true; }
      }
      // The owner itself, as its own parent sees it.
      rect = intersectRect(rect, c);
      if (rect.h <= 0) rect = { x: owner.x, y: owner.y, w: owner.w, h: Math.min(owner.h, h?.box.h ?? owner.h) };
      region = this.hits.find((r) => r.box.node.id === owner.node.id);
    }
    this.revealed = key;
    return false;
  }

  /**
   * Scroll whatever is at (x, y): the element under the point first, then each element under
   * it in turn (a scrolling element under a button inside it), until one uses the movement.
   */
  private scrollAt(x: number, y: number, deltaX: number, deltaY: number, mods: { ctrlKey: boolean; shiftKey: boolean; touch?: boolean }): boolean {
    const first = this.targetAt(x, y);
    const targets: HitTarget[] = first ? [first] : [];
    for (let i = this.hits.length - 1; i >= 0; i--) {
      const h = this.hits[i]!, b = h.box;
      if (x < b.x || x > b.x + b.w || y < b.y || y > b.y + b.h) continue;
      if (h.clip && (x < h.clip.x || x > h.clip.x + h.clip.w || y < h.clip.y || y > h.clip.y + h.clip.h)) continue;
      if (!targets.some((t) => t.node.id === b.node.id)) targets.push({ node: b.node, box: b, detail: h.detail });
    }
    for (const target of targets) {
      const wheel = this.registry.get(target.node.type)?.wheel;
      if (!wheel) continue;
      const [lx, ly] = this.toLocal(target, x, y);
      if (wheel({ ...this.pressContext(target), x: lx, y: ly, deltaY, deltaX, ...mods })) {
        this.invalidate("layout");
        return true;
      }
    }
    return false;
  }

  /**
   * A problem layout ran into. With streamPlaceholders, while the spec is still
   * streaming it may be a list or field that's on its way (a select's items, a
   * chart's data), so it waits: layout runs again when the stream ends, and
   * reports whatever is still wrong then.
   */
  private layoutWarning(m: string): void {
    if (this.streaming && this.opts.streamPlaceholders) return;
    this.warnOnce(m);
  }

  /** Report a problem once per spec, however often layout runs into it. */
  private warnOnce(m: string): void {
    if (!this.warned.has(m)) { this.warned.add(m); this.warn(m); }
  }

  /** A write to a derived name: refused, with a reason. */
  private derivedWrite(path: string, key: string): boolean {
    const d = this.state.derivation(key);
    if (!d) return false;
    const item = path.replace(/^remove:/, "") !== key;
    if (item && path.startsWith("remove:")) {
      this.warn(`Can't do ${path}: ${key} is derived (derive ${key} on line ${d.line}), and its items were made by the expression (extend, map, rank and group make new ones), so they aren't in any list in state. ${REMOVE_FROM_SOURCE}`);
      return true;
    }
    this.warn(`Can't change ${path}: ${key} is derived (derive ${key} on line ${d.line}), so it changes only when what it's computed from changes.${item ? " Its items were built by the expression, not taken from a list in state: filter, sort, search and take keep items that can be changed" : ""}`);
    return true;
  }

  /** The page itself, only for a look with a palette or a backdrop: otherwise the canvas stays clear, and the host's page shows. */
  private paintPage(g: CanvasRenderingContext2D): void {
    const page = pageOf(this.theme);
    if (!page) return;
    const { width: w, height: h } = this.metrics;
    g.fillStyle = (page.fill && fillGradient(g, page.base, page.fill, { x: 0, y: 0, w, h }, PAGE_ANGLE)) || this.theme.colors.surface;
    // In a chat it's a panel among messages; anywhere else it's the whole page.
    if (this.opts.context === "chat") { themedRectPath(g, this.theme, 0, 0, w, h, Math.max(this.theme.radius.lg, 12)); g.fill(); } else g.fillRect(0, 0, w + 1, h + 1); // Past a fraction of a pixel at the edges.
  }

  private runPaint(): void {
    if (!this.rootBox) return;
    // Clear the flag first: painting can ask for another frame (a fade, a pulse),
    // and clearing it afterwards would drop that request and freeze the animation.
    this.dirty.paint = false;
    const t = this.clock.now();
    const g = this.inspector.wrapContext(this.g);
    const dpr = this.canvas.width / Math.max(1, this.metrics.width);
    const part = this.sharpening;
    if (part) g.setTransform(part.scale, 0, 0, part.scale, -part.rect.x * part.scale, -part.rect.y * part.scale);
    else g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, this.metrics.width, this.metrics.height);
    this.paintPage(g);
    this.hits = [];
    this.grew = false;
    this.clips = [];
    this.waitingForSight = false;
    this.followsSight = false;
    this.entrances.clear();
    this.sightArea = null;
    this.text?.collector.begin();
    const ctx = this.paintContext(g);
    this.painting = true;
    this.animatedSoFar = false;
    try { this.paintBox(this.rootBox, ctx, 1); } finally { this.painting = false; }
    this.modalFrom = -1;
    if (!this.modal) this.modalSince = null;
    if (this.modal) {
      // What's behind an open dialog isn't reachable, so its words aren't in the layer either.
      this.text?.collector.discardFrame();
      if (this.modalSince?.id !== this.modal.node.id) this.modalSince = { id: this.modal.node.id, at: t };
      const arrived = this.motionOn() && !this.modalSheet ? Math.min(1, (t - this.modalSince.at) / PANEL_MS) : 1;
      if (arrived < 1) this.invalidate("paint");
      const at = this.modalSheet ? this.sheetPose(this.modal, this.modalSince.at, !this.popup) : null;
      const pose = at ? { alpha: 1, dy: at.dy, scale: 1 } : enterPose("scale", arrived, 0);
      const { width: mw, height: mh } = this.metrics;
      // The page goes softly out of focus behind it. Not a very long one: the copy it's blurred on would be huge.
      if (mh <= MAX_BLURRED_PAGE && !this.reducedTransparency() && !isForcedColors(this.theme)) {
        this.glass.draw(g, "page", { x: 0, y: 0, w: mw, h: mh }, PAGE_BLUR, () => { g.beginPath(); g.rect(0, 0, mw, mh); }, this.backdropGen, !this.animatedSoFar);
      }
      g.save();
      g.globalAlpha = at ? at.shown : pose.alpha;
      // The screen behind is dimmed and inert; only the overlay's regions count from here on.
      g.fillStyle = this.theme.colors.scrim;
      g.fillRect(0, 0, mw, mh);
      g.restore();
      // Nothing behind can be pressed, hovered or reached with Tab while it's open.
      this.hits.length = 0;
      this.modalFrom = 0;
      this.painting = true;
      g.save();
      applyPose(g, this.modal, pose);
      try { this.paintBox(this.modal, ctx, pose.alpha); } finally { this.painting = false; }
      if (at) this.paintGrabber(g, this.modal);
      g.restore();
    }
    if (this.grew) trimReach(this.hits);
    if (this.moves.moving(t)) this.invalidate("paint");
    // The last row has arrived: the canvas takes its new height.
    else if (this.heldHeight) { this.heldHeight = 0; this.invalidate("layout"); }
    this.placeToast(g);
    this.trapFocus();
    this.resolveFocus();
    // Bringing the focused element into view lays out again, in this same frame (renderNow):
    // leave the ring, popup and screen reader for that pass, so nothing follows the old place.
    if (this.revealFocus()) return;
    if (this.focus && this.focus.node.type !== UNDO && this.keyboardMode && !this.inspector.inspecting) {
      const f = this.focus;
      const region = this.hits.find((h) => h.box.node.id === f.node.id && h.detail === f.detail);
      const clip = region?.clip;
      if (clip) { g.save(); g.beginPath(); g.rect(clip.x - 4, clip.y - 4, clip.w + 8, clip.h + 8); g.clip(); }
      // Round what's drawn, not the larger area a finger can press.
      this.paintFocusRing(g, region?.ring ?? f.box, region?.ringRadius);
      if (clip) g.restore();
    }
    this.paintPopup(g, ctx);
    this.paintTip(g, ctx);
    this.paintToast(g);
    if (part) return;
    this.paintSharp();
    this.inspector.paintOverlay(g, this.boxes ?? this.rootBox, this.hits);
    this.inspector.endCapture();
    this.metrics.paintMs = this.clock.now() - t;
    this.noteRegionChanges(t);
    this.syncText();
    this.syncAccessibility();
    this.events.emit("render", { ...this.metrics });
  }

  /** The page is zoomed: paint what's in sight once more, at that size, over the same part of the canvas. */
  private paintSharp(): void {
    const s = this.inspector.inspecting ? null : this.sharp?.begin();
    if (!s) { this.sharpGlass = null; return; }
    const { g, text, glass, hits } = this, r = s.part.rect;
    this.g = s.g;
    this.text = null;
    this.glass = this.sharpGlass ??= new GlassCache();
    this.sharpening = s.part;
    try { this.runPaint(); } finally { this.g = g; this.text = text; this.glass = glass; this.hits = hits; this.sharpening = null; }
    g.clearRect(r.x, r.y, r.w, r.h);
  }

  /**
   * Regions change without layout when an element moves its own parts each
   * frame (a scene's pressable shapes). The mirror is rebuilt when the set of
   * regions changes, and at most a few times a second while they only move,
   * so a screen reader finds them where they are.
   */
  private noteRegionChanges(t: number): void {
    if (!this.a11y.update) return;
    let keys = "", spot = 0;
    for (const h of this.hits) {
      keys += accessibleKey(h.box.node, h.detail) + "|";
      spot += Math.round(h.box.x) * 3 + Math.round(h.box.y) * 7 + Math.round(h.box.w) + Math.round(h.box.h);
    }
    const was = this.regionKeys;
    this.regionKeys = { keys, spot };
    // Rebuilt this frame anyway (layout ran): these regions are the mirror's now.
    if (!was || this.a11yDirty) { this.regionsMovedAt = t; return; }
    if (was.keys !== keys) { this.a11yDirty = true; this.regionsMovedAt = t; }
    else if (was.spot !== spot && t - this.regionsMovedAt > REGION_REFRESH_MS) { this.a11yDirty = true; this.regionsMovedAt = t; }
  }

  // ---------------------------------------------------------------- text layer

  /** Attaches the engine's touch handling to another surface (set by bindInput). */
  private bindTouchSurface: ((el: EventTarget) => void) | null = null;

  /** Set up the text layer from the selectText option: a real one in browsers, none when off or with no document. */
  private bindTextLayer(): void {
    const opt = this.opts.selectText;
    const host = opt === false ? noTextLayer : typeof opt === "object" ? opt : typeof document !== "undefined" ? domTextLayer(this.canvas, { touch: this.opts.selectTouch ?? TOUCH_SELECT_DEFAULT }) : noTextLayer;
    if (host === noTextLayer) return;
    if (host.surface) this.bindTouchSurface?.(host.surface);
    const collector = new TextCollector(this.g, (t, f) => this.measurer.width(t, f), () => this.clips[this.clips.length - 1]?.rect ?? null);
    this.text = { host, collector };
  }

  /**
   * After a frame: when what the canvas drew as text changed, rebuild the layer
   * once drawing has settled (a streamed spec, a number counting up and a
   * table sliding in all keep changing it), never once per frame or per line.
   */
  private syncText(): void {
    const t = this.text;
    if (!t) return;
    t.collector.finish(this.popup?.area ?? null);
    if (this.textBuilt && this.textBuilt.hash === t.collector.hash && this.textInView()) {
      // Nothing changed: a hover or a focus ring repainted. A pending rebuild is for a change that was undone.
      if (this.textTimer !== null) { clearTimeout(this.textTimer); this.textTimer = null; }
      this.textSeen = t.collector.hash;
      return;
    }
    // Drawing that keeps repainting the same words must not keep the timer from running out.
    if (t.collector.hash !== this.textSeen || this.textTimer === null) { this.textSeen = t.collector.hash; this.scheduleText(); }
  }

  /** Wait for drawing to settle, but never longer than TEXT_MAX_WAIT_MS (a ticker that never stops changing). */
  private scheduleText(): void {
    if (!this.text || this.destroyed) return;
    if (this.textTimer !== null) clearTimeout(this.textTimer);
    const now = Date.now();
    if (this.textSince === null) this.textSince = now;
    const wait = Math.max(0, Math.min(SETTLE_MS, this.textSince + TEXT_MAX_WAIT_MS - now));
    this.textTimer = setTimeout(() => { this.textTimer = null; this.buildText(); }, wait);
  }

  /** Build the layer now, if it's out of date, instead of waiting for drawing to settle (for hosts and tests that can't wait). */
  settleText(): void {
    if (this.textTimer !== null) { clearTimeout(this.textTimer); this.textTimer = null; }
    if (this.text && this.textBuilt && this.textBuilt.hash === this.text.collector.hash && this.textInView()) return;
    this.buildText();
  }

  /** Whether the part of the page in sight is still inside what the layer was built for. */
  private textInView(): boolean {
    const b = this.textBuilt;
    if (!b) return false;
    const vp = this.viewport();
    return (b.from <= 0 || vp.top >= b.from + OVERSCAN / 2) && (b.to >= this.metrics.height || vp.bottom <= b.to - OVERSCAN / 2);
  }

  private buildText(): void {
    const t = this.text;
    if (!t || this.destroyed || !this.rootBox) return;
    if (this.dirty.parse || this.dirty.layout) return; // the next frame ends in syncText again
    const vp = this.viewport();
    // Long tables get lines only for rows near what's in sight; scrolling the page brings the rest.
    const from = vp.top - OVERSCAN, to = vp.bottom + OVERSCAN;
    const lines = t.collector.lines.filter((l) => l.y + l.h >= from && l.y <= to);
    t.host.update(lines, {
      width: this.metrics.width,
      height: this.metrics.height,
      accent: this.theme.colors.accent,
      forcedColors: typeof matchMedia !== "undefined" && matchMedia("(forced-colors: active)").matches,
    });
    this.textBuilt = { hash: t.collector.hash, from, to };
    this.textSince = null;
  }

  /**
   * After a frame: rebuild the mirror when layout ran, say "Ready" when a
   * stream or a load has finished, and keep the mirror's DOM focus on the
   * element the keyboard is on.
   */
  private syncAccessibility(): void {
    const busy = this.streaming || this.loading.loadingNames.length > 0 || this.loading.isAwaiting;
    if (this.a11yDirty && this.a11y.update) {
      // Changed by a rule, not the person: at most once a second, and quietly (no status read out per tick).
      const quiet = this.ruleDriven;
      const wait = quiet ? this.lastQuietUpdate + RULE_A11Y_MS - this.clock.now() : 0;
      if (wait > 0) {
        if (this.a11yTimer === null) {
          this.a11yTimer = this.clock.setTimeout(() => { this.a11yTimer = null; this.a11yDirty = true; this.invalidate("paint"); }, wait);
        }
        this.a11yDirty = false;
        if (this.wasBusy && !busy) this.a11y.announce("Ready");
        this.wasBusy = busy;
        this.followFocusInMirror();
        return;
      }
      const tree = this.accessibilityTree();
      if (tree) {
        if (quiet) { this.lastQuietUpdate = this.clock.now(); this.a11y.update(tree, busy, { quiet: true }); }
        else this.a11y.update(tree, busy);
      }
    }
    this.a11yDirty = false;
    if (this.wasBusy && !busy) this.a11y.announce("Ready");
    this.wasBusy = busy;
    this.followFocusInMirror();
  }

  /** While the keyboard is in use, keep DOM focus on the focused element's mirror node (never taking it from the rest of the page). */
  private followFocusInMirror(): void {
    if (this.keyboardMode && this.focus && !this.editing) this.a11y.focus?.(accessibleKey(this.focus.node, this.focus.detail));
  }

  /** Move DOM focus to the focused element's mirror node, or to the canvas when there's no mirror for it. */
  private focusDom(): void {
    const f = this.focus;
    if (f && this.a11y.focus?.(accessibleKey(f.node, f.detail), true)) return;
    this.canvas.focus();
  }

  /** The hit region a mirror node stands for, from the latest frame. */
  private targetByKey(key: string): HitTarget | null {
    const h = this.hits.find((r) => accessibleKey(r.box.node, r.detail) === key);
    if (h) return { node: h.box.node, box: h.box, detail: h.detail };
    // An option in an open popup (a screen reader activating it directly).
    const p = this.popupHits.find((r) => accessibleKey(r.box.node, r.detail) === key);
    return p ? { node: p.box.node, box: p.box, detail: p.detail, layer: "popup" } : null;
  }

  /** What the engine does when a screen reader or the keyboard acts on the mirror. */
  private mirrorEvents(): MirrorEvents {
    return {
      focus: (key) => {
        const t = this.targetByKey(key);
        if (!t) return;
        this.keyboardMode = true;
        // An option or item in an open popup: focus stays on its owner, and the popup highlights it.
        if (t.layer === "popup") {
          if (this.popup) this.registry.get(this.popup.owner.node.type)?.popup?.point?.(this.popupContext(this.popup.owner), t.detail);
          this.invalidate("paint");
          return;
        }
        if (this.registry.get(t.node.type)?.editor) this.beginEdit(t);
        else this.focus = t;
        this.invalidate("paint");
      },
      activate: (key) => {
        this.personActed();
        const t = this.targetByKey(key);
        if (!t) return;
        this.keyboardMode = true;
        // Focus stays on a popup's owner while one of its options is chosen.
        if (t.layer !== "popup") this.focus = t;
        this.activate(t);
        this.invalidate("paint");
      },
      key: (e) => this.onKeyDown(e),
      step: (key, direction) => {
        this.personActed();
        const t = this.targetByKey(key);
        if (!t) return;
        this.keyboardMode = true;
        this.focus = t;
        this.keyToFocus(direction > 0 ? "ArrowUp" : "ArrowDown");
        this.invalidate("paint");
      },
      // Opening a field's text box moves DOM focus out of the mirror on purpose.
      blur: () => { if (!this.editing) this.lostFocus(); },
    };
  }

  /**
   * Point focus at the hit region painted for it this frame (which may be a
   * part of an element, like one star of a rating). If nothing was painted
   * for it, because it was disabled or hidden, drop focus so the keyboard
   * can't activate it.
   */
  private resolveFocus(): void {
    if (!this.focus) return;
    const h = this.hits.find((r) => (r.focusable || r.ground) && sameRegion(r, this.focus!));
    this.focus = h ? { node: h.box.node, box: h.box, detail: h.detail } : null;
  }

  private paintContext(g: CanvasRenderingContext2D): PaintContext {
    const theme = this.theme;
    const readers = new WeakMap<SayShapeNode, PropReader>();
    const scope = this.state.scope;
    const animate = this.motionOn();
    const t = this.clock.now();
    const lv = this.loadingView();
    const same = (a: HitTarget | null, n: SayShapeNode, detail?: unknown) =>
      !!a && a.node.id === n.id && (detail === undefined || a.detail === detail);
    return {
      g,
      theme,
      scope,
      now: t,
      hover: this.hover,
      pointer: this.pointer,
      focus: this.focus,
      pressed: this.pressed,
      props: (node) => {
        let r = readers.get(node);
        if (!r) readers.set(node, (r = new PropReader(node, scopeOf(node, scope))));
        return r;
      },
      font: (w, s) => fontString(w, s, theme.font.family),
      roundRect: (x, y, w, h, r) => themedRectPath(g, theme, x, y, w, h, r),
      addHit: (laid, o = {}) => {
        const focusable = o.focusable ?? true;
        const clip = this.clips[this.clips.length - 1];
        const xf = this.xform;
        const box = xf ? applyTransform(laid, xf) : laid;
        // Draw small, hit big: on a phone, a region asking for reach is grown to it (trimmed after paint).
        const grown = this.phone && o.reach ? reachOut(box, o.reach) : null;
        if (grown) this.grew = true;
        this.hits.push({ box: grown ?? (focusable ? atLeastTarget(box) : box), ...(grown ? { ring: box } : {}), detail: o.detail, focusable, ...(xf ? { local: { box: laid, transform: xf } } : {}), ...(clip ? { clip: clip.rect, clipOwner: clip.owner } : {}), ...(o.drags === false ? { drags: false } : {}), ...(o.claimsSwipe ? { claimsSwipe: true } : {}), ...(o.ground ? { ground: true } : {}), ...(o.ringRadius !== undefined ? { ringRadius: o.ringRadius * (xf?.scale ?? 1) } : {}) });
      },
      isHovered: (n, d) => same(this.hover, n, d),
      isFocused: (n, d) => this.keyboardMode && same(this.focus, n, d),
      isPressed: (n, d) => same(this.pressed, n, d),
      isEditing: (n) => !!this.editing && this.editing.node.id === n.id,
      isPopupOpen: (n) => !!this.popup && this.popup.owner.node.id === n.id,
      today: this.today,
      motion: animate,
      ...(this.opts.behavior ? { behavior: true } : {}),
      appear: (n) => {
        if (!animate || n.id === "root") return 1;
        let first = this.starts.get(n.id, "appear");
        if (first === undefined) this.starts.set(n.id, "appear", (first = this.arriving ? t - APPEAR_MS : t));
        const a = Math.min(1, (t - first) / APPEAR_MS);
        if (a < 1) this.invalidate("paint");
        return a;
      },
      progress: (box, key, ms, ease = "inOut") => {
        if (!animate || !(ms > 0)) return 1;
        const name = `progress:${key}`;
        let start = this.starts.get(box.node.id, name);
        if (start === undefined) {
          if (!this.inSight(box)) { this.waitingForSight = true; return 0; }
          this.starts.set(box.node.id, name, (start = t));
        }
        const p = Math.max(0, Math.min(1, (t - start) / ms));
        if (p < 1) this.invalidate("paint");
        return ease === "linear" ? p : ease === "out" ? easeOut(p) : easeInOut(p);
      },
      sight: () => {
        this.followsSight = true;
        const area = (this.sightArea ??= this.viewport());
        const clip = this.clips[this.clips.length - 1]?.rect;
        return { top: Math.max(area.top, clip ? clip.y : -Infinity), bottom: Math.min(area.bottom, clip ? clip.y + clip.h : Infinity) };
      },
      requestFrame: () => this.invalidate("paint"),
      backdrop: (box, path, blur) => this.glass.draw(g, box.node.id, box, blur, path, this.backdropGen, !this.animatedSoFar),
      ...(this.reducedTransparency() ? { reducedTransparency: true } : {}),
      tween: (node, key, target, duration = 220) =>
        this.transitions.value(node, key, target, t, duration, animate, () => this.invalidate("paint")),
      isLoading: (n) => lv.isLoading(n, scopeOf(n, scope)),
      reveal: (n) => {
        if (!animate) return 1;
        const r = lv.reveal(n, t);
        if (r < 1) this.invalidate("paint");
        return r;
      },
      image: (src) => this.images.get(src),
      view: this.viewOf,
    };
  }

  /** Paint an element and what's in it, on its way to its new place if a list around or above it changed (src/moves.ts). */
  private paintBox(box: Box, ctx: PaintContext, parentAlpha: number, cue?: StaggerCue): void {
    if (this.leaving && box.node.type === "screen" && this.paintArriving(box, ctx, parentAlpha)) return;
    const m = this.moves.pose(box.node.id, ctx.now);
    if (!m) { this.paintInPlace(box, ctx, parentAlpha, 0, cue); return; }
    this.animatedSoFar = true;
    ctx.g.save();
    ctx.g.translate(m.dx, m.dy);
    this.paintInPlace(box, ctx, parentAlpha * m.alpha, box.children.length ? m.dh : 0, cue);
    ctx.g.restore();
  }

  /** `taller`: how much taller to draw a container than it is, while its rows close or open a gap. */
  private paintInPlace(box: Box, outerCtx: PaintContext, parentAlpha: number, taller: number, cue?: StaggerCue): void {
    const def = this.registry.get(box.node.type);
    const own = def?.theme?.(outerCtx.theme, box.node);
    const ctx = own && own !== outerCtx.theme ? { ...outerCtx, theme: own } : outerCtx;
    // A leaf without its own draw-in fades in when its data arrives; containers leave it to their children.
    const leaf = !def?.paintLoading && !box.children.length;
    const drawIn = leaf ? easeOut(ctx.reveal(box.node) * 2) : 1;
    // An entrance (enter=, or a staggering parent's turn) takes the place of the plain fade-in.
    const role = this.enterRole(box.node, def, ctx) ?? cue?.role ?? null;
    const entrance = role ? this.entrancePose(box, role, ctx, cue) : null;
    const alpha = parentAlpha * (entrance ? entrance.pose.alpha : ctx.appear(box.node)) * drawIn;
    // stagger=true: the children come in by turns, so the element's own entrance moves only itself.
    const staggers = box.node.props.stagger !== undefined && !!def && !def.props.stagger && box.children.length > 0 && ctx.props(box.node).bool("stagger");
    const kids: StaggerCue | undefined = staggers ? { role: role ?? "fade", base: entrance?.start ?? ctx.now, slot: 0 } : undefined;
    const pose = entrance && (entrance.pose.dy !== 0 || entrance.pose.scale !== 1) ? entrance.pose : null;
    // Motion changes only the drawing: boxes, hit regions, clips and the text layer stay where layout put them.
    if (pose && !staggers) { ctx.g.save(); applyPose(ctx.g, box, pose); }
    ctx.g.save();
    if (pose && staggers) applyPose(ctx.g, box, pose);
    ctx.g.globalAlpha = alpha;
    const loading = !!def && ctx.isLoading(box.node);
    const before = this.hits.length;
    // The words a selectable element draws go to the text layer (never inside a scaled slide, which it can't follow).
    const collector = this.text && !this.xform && SELECTABLE.has(box.node.type) ? this.text.collector : null;
    const outer = collector?.enter(box);
    // Data on its way: the element's own placeholder, or a plain one for a leaf.
    if (loading && def.paintLoading) def.paintLoading(box, ctx);
    else if (loading && !box.children.length) paintGenericGhost(ctx, box);
    else if (taller) { const h = box.h; box.h = Math.max(0, h + taller); try { def?.paint?.(box, ctx); } finally { box.h = h; } }
    else def?.paint?.(box, ctx);
    collector?.enter(outer ?? null);
    ctx.g.restore();
    const clipHere = this.clips[this.clips.length - 1];
    const under = def?.surface?.(box, ctx);
    let inner = under && under !== ctx.theme.colors.raised ? { ...ctx, theme: { ...ctx.theme, colors: { ...ctx.theme.colors, raised: under } } } : ctx;
    // An element that scrolls its children shows them through its own box only.
    const clip = def?.clipChildren?.(box) ?? null;
    const xf = this.xform;
    if (clip) {
      // Clips are kept in screen pixels, for the pointer; drawn in the space being painted.
      const outer = this.clips[this.clips.length - 1]?.rect;
      const onScreen = xf ? applyTransform(clip, xf) : clip;
      const rect = outer ? intersectRect(onScreen, outer) : onScreen;
      const drawn = xf ? { x: (rect.x - xf.dx) / xf.scale, y: (rect.y - xf.dy) / xf.scale, w: rect.w / xf.scale, h: rect.h / xf.scale } : rect;
      ctx.g.save();
      ctx.g.beginPath();
      ctx.g.rect(drawn.x, drawn.y, drawn.w, drawn.h);
      ctx.g.clip();
      this.clips.push({ rect, owner: box });
    }
    // An element that draws its children scaled (a slide): paint them through its transform.
    const tr = box.children.length ? def?.childTransform?.(box) ?? null : null;
    if (tr) {
      ctx.g.save();
      ctx.g.transform(tr.scale, 0, 0, tr.scale, tr.dx, tr.dy);
      this.xform = xf ? composeTransform(xf, tr) : tr;
      const p = inner.pointer;
      if (p) inner = { ...inner, pointer: { x: (p.x - tr.dx) / tr.scale, y: (p.y - tr.dy) / tr.scale } };
    }
    const kidsAlpha = staggers ? parentAlpha * drawIn : alpha;
    // Another of its children is showing (a tab): it eases in from the side it's on.
    const now = def?.showing?.(box), swap = now ? this.swaps.pose(box.node.id, now, ctx.now, ctx.motion) : null;
    if (swap) { this.animatedSoFar = true; this.invalidate("paint"); ctx.g.save(); ctx.g.translate(swap.dx, 0); }
    for (const k of box.children) this.paintBox(k, inner, swap ? kidsAlpha * swap.alpha : kidsAlpha, kids);
    if (swap) ctx.g.restore();
    if (tr) { this.xform = xf; ctx.g.restore(); }
    if (clip) { this.clips.pop(); ctx.g.restore(); }
    if (def?.paintOver && !(loading && (def.paintLoading || !box.children.length))) {
      ctx.g.save();
      if (pose && staggers) applyPose(ctx.g, box, pose);
      ctx.g.globalAlpha = alpha;
      const over = collector?.enter(box);
      def.paintOver(box, ctx);
      collector?.enter(over ?? null);
      ctx.g.restore();
    }
    if (pose && !staggers) ctx.g.restore();
    // An element with a tip gets a region for it under its children's and its own parts, so the
    // pointer shows the tip anywhere on it. When it isn't pressable on its own, the region is a
    // Tab stop too, so the keyboard and a tap reach it. (A scene draws its shapes' tips itself.)
    if ((box.node.props.tip !== undefined || def?.ownTip) && !loading && !def?.provides && this.tipOf(box.node)) {
      // Parts there only for a child's tip ("tip:…") don't count: the element's own tip still needs its stop.
      const own = this.hits.slice(before).some((h) => h.box.node.id === box.node.id && !isTipPart(h.detail));
      const placed = xf ? applyTransform(box, xf) : box;
      this.hits.splice(before, 0, { box: own ? placed : atLeastTarget(placed), detail: TIP, focusable: !own, ...(xf ? { local: { box, transform: xf } } : {}), ...(clipHere ? { clip: clipHere.rect, clipOwner: clipHere.owner } : {}) });
    }
  }

  /** An element's own enter= role, or null (none, a component's own enter prop, or the root). */
  private enterRole(node: SayShapeNode, def: ComponentDef | undefined, ctx: PaintContext): EnterRole | null {
    if (node.props.enter === undefined || node.id === "root" || !def || def.props.enter) return null;
    const v = ctx.props(node).str("enter");
    return (ENTER_ROLES as readonly string[]).includes(v) ? (v as EnterRole) : null;
  }

  /**
   * Where an element's entrance is this frame. It starts the first time the
   * element is painted in sight (a staggering parent's children a step apart),
   * and is remembered by id, so it plays once. Until then the element is drawn
   * at its starting pose, invisible. With motion off it's at rest.
   */
  private entrancePose(box: Box, role: EnterRole, ctx: PaintContext, cue?: StaggerCue): { pose: EnterPose; start: number } | null {
    const id = box.node.id;
    const rise = ctx.theme.space.md;
    if (!ctx.motion) { this.entrances.set(id, { role, progress: 1 }); return null; }
    const t = ctx.now;
    let start = this.starts.get(id, "enter");
    if (start === undefined) {
      if (!this.inSight(box)) {
        this.waitingForSight = true;
        this.entrances.set(id, { role, progress: 0 });
        return { pose: enterPose(role, 0, rise), start: t };
      }
      start = cue ? Math.max(t, cue.base) + Math.min(cue.slot++, MAX_STAGGER_STEPS) * STAGGER_MS : t;
      this.starts.set(id, "enter", start);
    }
    const p = Math.max(0, Math.min(1, (t - start) / ENTER_MS));
    if (p < 1) this.invalidate("paint");
    this.entrances.set(id, { role, progress: p });
    return { pose: enterPose(role, p, rise), start };
  }

  /**
   * Whether enough of a box is in sight to play its entrance: inside the part
   * of the canvas people can see and the scrolling element around it, if any.
   * Where that isn't known (Node, a host without a window), everything is.
   */
  private inSight(laid: Box): boolean {
    const r = this.xform ? applyTransform(laid, this.xform) : laid;
    const area = (this.sightArea ??= this.viewport());
    const clip = this.clips[this.clips.length - 1]?.rect;
    const top = Math.max(area.top, clip ? clip.y : -Infinity), bottom = Math.min(area.bottom, clip ? clip.y + clip.h : Infinity);
    const left = clip ? clip.x : -Infinity, right = clip ? clip.x + clip.w : Infinity;
    if (r.w <= 0 || r.h <= 0) return r.y >= top && r.y <= bottom && r.x >= left && r.x <= right;
    const seenH = Math.min(r.y + r.h, bottom) - Math.max(r.y, top);
    const seenW = Math.min(r.x + r.w, right) - Math.max(r.x, left);
    // Half a pixel of slack: an element wholly in sight works out a hair short in floating point.
    return seenW > 0 && seenH > 0 && seenH >= Math.min(r.h, SIGHT_PX) - 0.5;
  }

  /** The system's prefers-reduced-transparency query, read once when the engine starts watching the page. */
  private transparencyQuery: MediaQueryList | null = null;

  private reducedTransparency(): boolean {
    return this.opts.reducedTransparency ?? this.transparencyQuery?.matches ?? false;
  }

  /** Motion is on: the animate option isn't false and the person doesn't prefer reduced motion. */
  private motionOn(): boolean {
    return this.opts.animate !== false && !(this.opts.reducedMotion ?? prefersReducedMotion());
  }

  /** Where an element's entrance was in the last frame (role, and progress 0..1), or null when it has no enter= and no staggering parent. */
  entranceOf(id: string): { role: EnterRole; progress: number } | null {
    return this.entrances.get(id) ?? null;
  }

  // ---------------------------------------------------------------- images

  private imagePolicy(): ImagePolicy {
    const hasLocation = typeof location !== "undefined" && /^https?:$/.test(location.protocol);
    const origin = hasLocation ? location.origin : "http://localhost";
    const base = typeof document !== "undefined" && document.baseURI ? document.baseURI : origin + "/";
    return { origin, base, hosts: this.opts.imageHosts ?? [] };
  }

  /** Resolves once every image requested so far has loaded or failed (then repaints). */
  async imagesLoaded(): Promise<void> {
    await this.images.settled();
    this.renderNow();
  }

  /**
   * The screen as it is now, drawn onto a new canvas, for saving as an image:
   * the same spec, state and screen, at pixelRatio device pixels per CSS pixel
   * (default 2), on the theme's surface color (background: false leaves it
   * transparent). Hover, focus, an open popup and notices aren't in it, and
   * nothing animates: it's the screen at rest. Waits for images to settle.
   *
   * An image can't be scrolled, so when an element scrolls sideways at the
   * screen's width (a wide table), the picture is drawn wider, up to
   * MAX_PICTURE_WIDTH, until everything shows. widen: false keeps the
   * screen's width. Browsers only: it needs a document to make the canvas.
   *
   * For saving part of a screen in another state (each slide of a deck):
   * width draws at that width instead of the screen's, state sets values on
   * the copy only, and frame cuts the picture down to the first element it
   * accepts (the whole screen when it accepts none). theme draws the copy
   * in another theme (a deck's slides without their rounded frame).
   */
  async picture(opts: { pixelRatio?: number; background?: boolean; widen?: boolean; width?: number; state?: Record<string, Value>; frame?: (box: Box) => boolean; theme?: Theme } = {}): Promise<HTMLCanvasElement> {
    const theme = opts.theme ? applyLook(opts.theme, this.appliedLook()) : this.theme;
    let width = opts.width ?? (this.metrics.width || this.opts.width || 600);
    let cut: Rect | null = null;
    let out!: HTMLCanvasElement;
    let copy!: SayShape;
    for (let attempt = 0; ; attempt++) {
      out = document.createElement("canvas");
      copy = new SayShape(out, {
        ...this.opts,
        theme,
        width,
        pixelRatio: opts.pixelRatio ?? 2,
        animate: false,
        editor: noEditor,
        selectText: false,
        onWarning: () => {},
        // A saved image shows the shapes people chose, never the button that chose them.
        changeChartShape: false,
      });
      // Laid out as a picture: everything shown, no controls (a long table's every row).
      copy.drawingPicture = true;
      copy.setSpec(this.source);
      // A chosen shape, blocks with any row taken out, and a table's own sorting (never a selection: a picture has no controls).
      for (const [id, v] of this.views) {
        const kept = (["blocks", "blocksFor", "sort:c", "sort:d"] as const).filter((k) => v[k] !== undefined);
        if (v.shape === undefined && !kept.length) continue;
        copy.views.set(id, Object.assign(Object.create(null) as ElementView, v.shape !== undefined ? { shape: v.shape, ...(v.shapeFor !== undefined ? { shapeFor: v.shapeFor } : {}) } : {},
          // Blocks' keys (chart-blocks.ts): chosen, and for which line; a table's column and direction (table.ts).
          ...kept.map((k) => ({ [k]: v[k] }))));
      }
      // Every value, including which screen is showing, before the copy's first frame.
      for (const [key, value] of Object.entries(this.state.snapshot())) copy.state.set(key, value);
      for (const [key, value] of Object.entries(opts.state ?? {})) copy.state.set(key, value);
      // Rows left out for a what if stay out, and the picture says so.
      for (const o of this.state.leftOut()) copy.state.leaveOut(o.list, o.row, o.name);
      // The first frame lays everything out and asks for the images it shows.
      copy.renderNow();
      const more = opts.widen === false ? 0 : copy.hiddenWidth();
      // A few tries: widening a row or grid gives a table only its share of the extra room.
      if (more < 1 || width >= MAX_PICTURE_WIDTH || attempt >= 3) break;
      copy.destroy();
      width = Math.min(MAX_PICTURE_WIDTH, Math.ceil(width + more));
    }
    try {
      // The second frame draws the images once they've settled.
      await copy.imagesLoaded();
      const frame = opts.frame;
      if (frame && copy.rootBox) {
        walkBoxes(copy.rootBox, (b) => { if (!cut && frame(b)) cut = { x: b.x, y: b.y, w: b.w, h: b.h }; });
      }
    } finally {
      copy.destroy();
    }
    if (opts.background !== false) {
      const g = out.getContext("2d");
      if (g) {
        g.save();
        g.setTransform(1, 0, 0, 1, 0, 0);
        // Under what's drawn, so the transparent gutter and gaps take the surface color.
        g.globalCompositeOperation = "destination-over";
        g.fillStyle = theme.colors.surface;
        g.fillRect(0, 0, out.width, out.height);
        g.restore();
      }
    }
    const part = cut as Rect | null;
    if (part) {
      const k = opts.pixelRatio ?? 2;
      const only = document.createElement("canvas");
      only.width = Math.max(1, Math.round(part.w * k));
      only.height = Math.max(1, Math.round(part.h * k));
      only.getContext("2d")?.drawImage(out, Math.round(part.x * k), Math.round(part.y * k), only.width, only.height, 0, 0, only.width, only.height);
      return only;
    }
    return out;
  }

  /** How much wider the screen would have to be for no element to scroll sideways (ComponentDef.fullWidth); 0 when none does. */
  hiddenWidth(): number {
    let more = 0;
    if (this.rootBox) {
      walkBoxes(this.rootBox, (b) => {
        const full = this.registry.get(b.node.type)?.fullWidth?.(b);
        if (full !== undefined && Number.isFinite(full)) more = Math.max(more, full - b.w);
      });
    }
    return more;
  }

  // ---------------------------------------------------------------- notifications

  /**
   * Leave a row of a list out of the screen as a what if (a chart block's Take out): everything that reads
   * the list works without it, the list keeps it, and a line at the top says so, read out to screen readers too.
   */
  private leaveOut(list: string, row: Value, name: string): void {
    if (!this.state.leaveOut(list, row, name)) return;
    this.focusPutBack = true;
    this.invalidate("layout");
    this.a11y.announce(whatIfText(this.state.leftOut()));
  }

  /** Put every row left out back (the line's Put back). */
  private putBack(): void {
    if (!this.state.leftOut().length) return;
    const was = this.focus?.detail === PUT_BACK;
    this.state.putBack();
    this.invalidate("layout");
    this.a11y.announce("Every row is back");
    if (was) this.focus = null;
  }

  /** Whether a record is left out: for elements that show every row and mark those (a table). */
  private leftOutCheck(): ((row: Value) => boolean) | undefined {
    const out = this.state.leftOut();
    return out.length ? (row) => out.some((o) => o.row === row) : undefined;
  }

  /** Show a short message over the screen for a few seconds, replacing any current one. */
  notify(text: string): void {
    this.events.emit("notify", { text });
    this.say(text, null);
  }

  /** Show a message, with an Undo when it's about something removed. */
  private say(text: string, undo: Undoable | null): void {
    const ms = undo ? Math.max(UNDO_MS, toastMs(text)) : toastMs(text);
    this.toast = { text, shownAt: this.clock.now(), ms, undo };
    this.a11y.announce(undo ? `${text}. ${UNDO_LABEL} is available` : text);
    this.expireToast(ms);
  }

  private expireToast(ms: number): void {
    if (this.toastTimer !== null) clearTimeout(this.toastTimer);
    // Repaint once it has expired, so it disappears even without animation.
    this.toastTimer = setTimeout(() => { this.toastTimer = null; this.invalidate("paint"); }, ms + 20);
    this.invalidate("paint");
  }

  /** The message currently shown, if any. */
  get notification(): string | null {
    return this.toast && this.clock.now() - this.toast.shownAt < this.toast.ms ? this.toast.text : null;
  }

  /**
   * Whether the message's Undo still works: nothing it would put back has changed since. A later
   * change to the same list would be lost with it, so then the message goes on without it.
   */
  private canUndo(): boolean {
    const u = this.toast?.undo;
    if (!u) return false;
    for (const [key, value] of u.after) if (this.state.get(key) !== value) return false;
    return true;
  }

  /** Put back what the last removal took (the message's Undo, or Ctrl+Z). */
  private undo(): boolean {
    if (!this.notification || !this.canUndo()) return false;
    const u = this.toast!.undo!;
    this.toast = null;
    if (this.focus?.node.type === UNDO) this.focus = null;
    for (const [key, value] of u.before) this.state.set(key, value);
    this.a11y.announce("Put back");
    this.invalidate("layout");
    return true;
  }

  /** Where the message goes this frame. Its Undo becomes a region like any other, over everything else. */
  private placeToast(g: CanvasRenderingContext2D): void {
    this.toastAt = null;
    if (!this.toast) return;
    const now = this.clock.now();
    const undo = this.canUndo();
    // Someone on the button isn't hurried: the message stays while it's pointed at or has the keyboard.
    const held = undo && (this.hover?.node.type === UNDO || this.pressed?.node.type === UNDO || (this.keyboardMode && this.focus?.node.type === UNDO));
    if (held && this.toast.ms - (now - this.toast.shownAt) < UNDO_HOLD_MS) {
      this.toast.shownAt = now - this.toast.ms + UNDO_HOLD_MS;
      this.expireToast(UNDO_HOLD_MS);
    }
    if (now - this.toast.shownAt >= this.toast.ms) { this.toast = null; return; }
    const t = this.theme;
    // A small line that reads as a status, not a message: the caption size from the theme.
    const font = fontString(500, t.text.caption, t.font.family);
    const width = this.metrics.width;
    const maxW = Math.max(40, Math.min(420, width - 32));
    const undoW = undo ? Math.ceil(this.measurer.width(UNDO_LABEL, fontString(600, t.text.caption, t.font.family))) + 28 : 0;
    const lines = wrapText(this.toast.text, Math.max(20, maxW - 32 - undoW), font, this.measurer).slice(0, 3);
    g.font = font;
    const w = Math.min(maxW, Math.max(...lines.map((l) => g.measureText(l).width)) + 32 + undoW);
    const lh = Math.round(t.text.caption * 1.5);
    const h = Math.max(lines.length * lh + 20, undo ? 44 : 0);
    const x = (width - w) / 2;
    const y = Math.max(8, this.visibleBottom() - h - 16);
    const button: Box | null = undo ? { node: undoNode, x: x + w - undoW - 6, y, w: undoW + 6, h, children: [] } : null;
    if (button) this.hits.push({ box: button, detail: undefined, focusable: true });
    this.toastAt = { panel: { x, y, w, h }, lines, lh, undo: button };
  }

  private paintToast(g: CanvasRenderingContext2D): void {
    const at = this.toastAt;
    if (!this.toast || !at) return;
    const age = this.clock.now() - this.toast.shownAt;
    const ms = this.toast.ms;
    let alpha = 1;
    if (this.motionOn()) {
      alpha = Math.max(0, Math.min(1, age / TOAST_FADE, (ms - age) / TOAST_FADE));
      if (age < TOAST_FADE || age > ms - TOAST_FADE) this.invalidate("paint");
    }
    const t = this.theme;
    const { x, y, w, h } = at.panel;
    const radius = at.lines.length === 1 ? capsuleRadius(t, h) : t.radius.md;
    const textW = w - (at.undo?.w ?? 0);
    g.save();
    // It rises into place as it fades in.
    if (alpha < 1 && age < TOAST_FADE) g.translate(0, (1 - alpha) * 10);
    g.globalAlpha = alpha;
    paintGlassPanel(g, t, at.panel, radius, this.glassPanel(g, "toast", at.panel, 18));
    g.fillStyle = t.colors.ink;
    g.font = fontString(500, t.text.caption, t.font.family);
    g.textAlign = "center";
    g.textBaseline = "middle";
    const top = y + (h - at.lines.length * at.lh) / 2;
    at.lines.forEach((l, i) => g.fillText(l, x + textW / 2, top + at.lh * i + at.lh / 2 + 1, textW - 24));
    if (at.undo) {
      const r = { x: at.undo.x, y: y + 6, w: at.undo.w - 6, h: h - 12 };
      const inset = Math.max(2, radius - 6);
      themedRectPath(g, t, r.x, r.y, r.w, r.h, inset);
      fillTint(g, t.colors.ink, this.pressed?.node.type === UNDO ? 0.16 : this.hover?.node.type === UNDO ? 0.12 : 0.08);
      g.fillStyle = t.colors.ink;
      g.font = fontString(600, t.text.caption, t.font.family);
      g.fillText(UNDO_LABEL, r.x + r.w / 2, r.y + r.h / 2 + 1);
      if (this.keyboardMode && this.focus?.node.type === UNDO) {
        themedRectPath(g, t, r.x - 1, r.y - 1, r.w + 2, r.h + 2, inset + 1);
        g.strokeStyle = t.colors.focus;
        g.lineWidth = 2;
        g.stroke();
      }
    }
    g.restore();
  }

  /** What a floating panel of the engine's own is drawn with: its blur, kept between frames, and how far its shadow reaches. */
  private glassPanel(g: CanvasRenderingContext2D, id: string, r: Rect, shadow: number) {
    return { shadow, least: POPUP_TINT, reduced: this.reducedTransparency(), blur: (path: () => void) => this.glass.draw(g, id, r, GLASS_BLUR, path, this.backdropGen, !this.animatedSoFar) };
  }

  /** The lowest point of the canvas the user can see, so a message isn't drawn off screen. */
  private visibleBottom(): number {
    const h = this.metrics.height;
    if (typeof window === "undefined" || !window.innerHeight) return h;
    const top = this.canvas.getBoundingClientRect().top;
    return Math.max(Math.min(h, 80), Math.min(h, window.innerHeight - top));
  }

  private paintFocusRing(g: CanvasRenderingContext2D, b: Box, radius = this.theme.radius.md): void {
    // A crisp ring with a soft halo outside it: clear on any surface without looking heavy.
    g.save();
    g.strokeStyle = this.theme.colors.focus;
    themedRectPath(g, this.theme, b.x - 3.5, b.y - 3.5, b.w + 7, b.h + 7, radius + 3.5);
    g.globalAlpha = 0.22;
    g.lineWidth = 4;
    g.stroke();
    g.globalAlpha = 1;
    g.lineWidth = 1.75;
    themedRectPath(g, this.theme, b.x - 2.5, b.y - 2.5, b.w + 5, b.h + 5, radius + 2.5);
    g.stroke();
    g.restore();
  }

  // ---------------------------------------------------------------- input

  /** Find the interactive target at a point (CSS pixels relative to the canvas). */
  targetAt(x: number, y: number): HitTarget | null {
    // An open popup is on top: only its regions can be hit, and only inside it.
    if (this.popup) {
      const a = this.popup.area;
      if (!a || x < a.x || x > a.x + a.w || y < a.y || y > a.y + a.h) return null;
      for (let i = this.popupHits.length - 1; i >= 0; i--) {
        const h = this.popupHits[i]!;
        const b = h.box;
        if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return { node: b.node, box: b, detail: h.detail, layer: "popup" };
      }
      return null;
    }
    for (let i = this.hits.length - 1; i >= Math.max(0, this.modalFrom); i--) {
      const h = this.hits[i]!;
      const b = h.box;
      if (x < b.x || x > b.x + b.w || y < b.y || y > b.y + b.h) continue;
      // Scrolled out of its element's sight: not there for the pointer.
      if (h.clip && (x < h.clip.x || x > h.clip.x + h.clip.w || y < h.clip.y || y > h.clip.y + h.clip.h)) continue;
      const def = this.registry.get(b.node.type);
      if (def?.hitTest) {
        const l = h.local;
        const r = l ? def.hitTest(l.box, (x - l.transform.dx) / l.transform.scale, (y - l.transform.dy) / l.transform.scale, h.detail) : def.hitTest(b, x, y, h.detail);
        if (!r) continue;
        return { node: b.node, box: b, detail: r.detail };
      }
      return { node: b.node, box: b, detail: h.detail };
    }
    return null;
  }

  private pressContext(screenTarget: HitTarget): PressContext {
    const readers = new WeakMap<SayShapeNode, PropReader>();
    // Inside a scaled slide, handlers work with the box as it was laid out.
    const region = screenTarget.layer ? undefined : this.hits.find((h) => sameRegion(h, screenTarget));
    const local = region?.local;
    // A region grown for fingers: handlers see the box as drawn.
    const ring = region?.ring;
    const target = local ? { ...screenTarget, box: local.box } : ring ? { ...screenTarget, box: ring } : screenTarget;
    // A press reads what was drawn (a select's options, a board's cards: lists as the screen shows them, so the
    // part pressed is the item drawn there); what it writes and the actions it runs reach the actual data.
    return {
      target,
      scope: scopeOf(target.node, this.state.scope),
      props: (node) => {
        let r = readers.get(node);
        if (!r) readers.set(node, (r = new PropReader(node, scopeOf(node, this.state.scope))));
        return r;
      },
      set: (path, v, own) => this.writePath(target.node, path, v, own),
      run: (actions, own) => this.runActionString(actions, target.node, own),
      runAs: (node, actions) => this.runActionString(actions, node),
      openPopup: (state) => this.openPopup(target, state),
      popupOpen: !!this.popup && this.popup.owner.node.id === target.node.id,
      today: this.today,
      view: this.viewOf,
      inState: (value) => findItem(value, this.state.entries()) !== null,
      warn: (message) => this.warnOnce(message),
      relayout: () => this.invalidate("layout"),
      leaveOut: (list, row, name) => this.leaveOut(list, row, name),
      putBack: () => this.putBack(),
      focusPart: (detail) => {
        const h = this.hits.find((r) => r.box.node.id === target.node.id && r.detail === detail);
        this.focus = { node: target.node, box: h?.box ?? target.box, detail };
        this.keyboardMode = true;
        this.invalidate("paint");
        this.focusDom();
      },
      validate: () => this.validateAround(target.node),
    };
  }

  /**
   * A button with validate=true: every shown field around it (in its nearest card, else the open
   * dialog or the screen) shows what's wrong with it now, as if it had been used and left. The
   * first wrong one takes keyboard focus and is announced. Fields that aren't laid out (if= false,
   * other screens) aren't checked. True when nothing is wrong.
   */
  private validateAround(node: SayShapeNode): boolean {
    this.endEdit();
    const chainTo = (tree: Box | null): Box[] | null => {
      if (!tree) return null;
      if (tree.node.id === node.id) return [tree];
      for (const k of tree.children) {
        const below = chainTo(k);
        if (below) return [tree, ...below];
      }
      return null;
    };
    const chain = chainTo(this.modal) ?? chainTo(this.rootBox);
    if (!chain) return true;
    const form = chain.slice(0, -1).reverse().find((b) => b.node.type === "card") ?? chain[0]!;
    const wrong: { node: SayShapeNode; problem: string }[] = [];
    walkBoxes(form, (b) => {
      const def = this.registry.get(b.node.type);
      if (!def?.validate) return;
      const problem = def.validate(new PropReader(b.node, scopeOf(b.node, this.state.scope)), this.viewOf(b.node));
      if (problem) wrong.push({ node: b.node, problem });
    });
    this.invalidate("layout");
    const first = wrong[0];
    if (!first) return true;
    // Lay out now, so the messages take their room before focus moves to the first field.
    this.renderNow();
    const box = this.boxOf(first.node);
    const hit = this.hits.find((h) => h.focusable && h.box.node.id === first.node.id);
    if (box) {
      const target: HitTarget = hit ? { node: first.node, box: hit.box, detail: hit.detail } : { node: first.node, box };
      this.keyboardMode = true;
      if (this.registry.get(first.node.type)?.editor) this.beginEdit(target);
      else { this.focus = target; this.focusDom(); }
    }
    const p = new PropReader(first.node, scopeOf(first.node, this.state.scope));
    const name = p.text() || p.str("label") || p.str("placeholder");
    const more = wrong.length > 1 ? `${wrong.length} fields need attention. ` : "";
    this.a11y.announce(`${more}${name ? `${name}: ` : ""}${first.problem}`);
    this.invalidate("paint");
    return false;
  }

  // ---------------------------------------------------------------- popups

  /** Today's date as YYYY-MM-DD: the today option, or the device's local day. */
  readonly today = (): string => {
    const t = this.opts.today?.();
    return t && parseDate(t) ? t : localToday();
  };

  /** The open popup, for tools and tests: its owner, where it is, its regions and transient state. */
  get openPopupInfo(): { owner: SayShapeNode; area: Rect | null; regions: readonly HitRegion[]; state: Readonly<PopupState> } | null {
    return this.popup && { owner: this.popup.owner.node, area: this.popup.area, regions: this.popupHits, state: this.popup.state };
  }

  private openPopup(owner: HitTarget, state: PopupState): void {
    if (!this.registry.get(owner.node.type)?.popup) return;
    this.endEdit();
    // A part that opens it (a chart's shape button) keeps focus while it's open, and gets it back after.
    const part = owner.detail !== undefined ? { detail: owner.detail } : {};
    this.popup = { owner: { node: owner.node, box: owner.box, ...part }, state: { ...state }, area: null, openedAt: this.clock.now() };
    this.popupHits = [];
    this.focus = { node: owner.node, box: owner.box, ...part };
    this.invalidate("layout");
  }

  /**
   * Tell hover hooks the mouse is now over target (null: over nothing that has one).
   * Within one element the hook gets both parts; between two, the first hears
   * it was left, then the second that it was entered. Hovering isn't a press:
   * it doesn't count as the person acting.
   */
  private hoverTo(target: HitTarget | null): void {
    const to = target && target.layer !== "popup" && target.detail !== TIP && !isTipPart(target.detail) && this.registry.get(target.node.type)?.hover ? target : null;
    const was = this.hoverSent;
    if (was === to || (was && to && sameTarget(was, to))) return;
    this.hoverSent = to;
    const tell = (t: HitTarget, from: unknown, into: unknown) => this.registry.get(t.node.type)?.hover?.(this.pressContext(t), from, into);
    if (was && to && was.node.id === to.node.id) { tell(to, was.detail, to.detail); return; }
    if (was) tell(was, was.detail, undefined);
    if (to) tell(to, undefined, to.detail);
  }

  /**
   * After a frame: a hovered part that's no longer drawn (its if= turned false,
   * the spec changed) or is now behind a dialog or an open popup is left. The
   * pointer resting where it was isn't hit-tested again; its next move does that.
   * Returns whether anything was left.
   */
  private syncHover(): boolean {
    const s = this.hoverSent;
    // While something animates under a resting mouse (a frame is already asked for), what's under it is
    // found again, once a frame: a planet orbiting away from the pointer is left, one arriving is entered.
    const p = this.pointer;
    if ((this.frame || this.dirty.paint) && p && this.mouseOver && !this.dragging && !this.popup) {
      const t = this.targetAt(p.x, p.y);
      const was = this.hoverSent;
      this.hoverTo(t);
      if (this.hoverSent !== was) { this.hover = t; return true; }
    }
    if (!s) return false;
    const from = Math.max(0, this.modalFrom);
    if (!this.popup && this.hits.some((h, i) => i >= from && sameRegion(h, s))) return false;
    this.hoverTo(null);
    return true;
  }

  /** Close the open popup, sending keyboard focus back to its owner when it's still shown. */
  closePopup(restoreFocus = true): void {
    const p = this.popup;
    if (!p) return;
    this.popup = null;
    this.popupHits = [];
    this.hover = null;
    this.sheetMove = null;
    if (restoreFocus) {
      const box = this.boxOf(p.owner.node);
      if (box) { this.focus = { node: box.node, box, ...(p.owner.detail !== undefined ? { detail: p.owner.detail } : {}) }; this.focusDom(); }
    }
    this.invalidate("layout");
  }

  /** What a popup's handlers get: its owner as the target, its state, and close. */
  private popupContext(target: HitTarget): PopupContext {
    const p = this.popup!;
    return { ...this.pressContext({ ...target, node: p.owner.node }), popup: p.state, area: p.area, close: (restore = true) => this.closePopup(restore) };
  }

  /** The visible part of the canvas, for placing popups. */
  private viewport(): Viewport {
    if (this.opts.viewport) return this.opts.viewport();
    if (typeof window === "undefined" || !window.innerHeight) return { top: 0, bottom: Infinity };
    const top = this.canvas.getBoundingClientRect().top;
    // A phone's keyboard covers the page without making the window shorter: what's left above it is the visual viewport.
    const vv = window.visualViewport;
    const end = vv && Math.abs(vv.scale - 1) < 0.01 ? Math.min(window.innerHeight, vv.offsetTop + vv.height) : window.innerHeight;
    return { top: Math.max(0, -top), bottom: end - top };
  }

  /** Where a bottom sheet can go: the part of the canvas in sight, or null where panels open in place. */
  private sheetRegion(width: number, height: number): Viewport | null {
    const on = this.opts.sheets ?? (width < PHONE_WIDTH && typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches);
    if (!on || this.drawingPicture) return null;
    const vp = this.viewport();
    const top = Math.max(0, vp.top), bottom = Math.min(vp.bottom, height);
    // A chat app's frame is as tall as what's in it, so its bottom may be far below the screen's.
    if (this.opts.sheets === undefined && typeof window !== "undefined" && window.parent !== window && bottom - top > MAX_FRAME_SHEET) return null;
    return { top, bottom };
  }

  /** The open sheet, in front of anything else: what it is and where. */
  private sheet(): { kind: "popup" | "modal"; rect: Rect; since: number } | null {
    if (this.popup) return this.popup.sheet ? { kind: "popup", rect: this.popup.sheet, since: this.popup.openedAt } : null;
    return this.modal && this.modalSheet ? { kind: "modal", rect: this.modal, since: this.modalSince?.at ?? -Infinity } : null;
  }

  /** How far below its place a sheet is drawn this frame, and how much of it is in: sliding up, under a finger, or on its way after. */
  private sheetPose(rect: Rect, since: number, front: boolean): { dy: number; shown: number } {
    const t = this.clock.now(), whole = rect.h + SHEET_MARGIN, motion = this.motionOn();
    const m = front ? this.sheetMove : null;
    let dy = 0;
    if (m?.gone) {
      const p = motion ? Math.min(1, (t - m.gone.at) / SHEET_MS) : 1;
      dy = m.gone.out ? m.dy + (whole - m.dy) * easeOut(p) : m.dy * (1 - easeOut(p));
      if (p < 1) this.invalidate("paint");
      else if (!m.gone.out) this.sheetMove = null;
    } else if (m?.active) dy = m.dy;
    else if (motion && t - since < SHEET_MS) {
      dy = whole * (1 - easeOut(Math.max(0, (t - since) / SHEET_MS)));
      this.invalidate("paint");
    }
    return { dy, shown: 1 - Math.min(1, dy / whole) };
  }

  /** The finger let go of a sheet: far enough down closes it, otherwise it goes back up. */
  private dropSheet(cancelled = false): void {
    const m = this.sheetMove, s = this.sheet();
    if (!m || !s || !m.active) { this.sheetMove = null; return; }
    const out = !cancelled && m.dy > Math.min(SHEET_CLOSE, s.rect.h * 0.35);
    const close = () => { this.sheetMove = null; if (s.kind === "popup") this.closePopup(true); else this.closeModal(); };
    if (out && !this.motionOn()) { close(); return; }
    m.gone = { at: this.clock.now(), out };
    // Closed once it's out of sight, unless something else closed it meanwhile.
    if (out) this.clock.setTimeout(() => { if (this.sheetMove === m && this.sheet()?.kind === s.kind) close(); }, SHEET_MS);
    this.invalidate("paint");
  }

  /** Whether a finger on this part of an open sheet can pull it down: not on what a drag or a swipe moves itself (a slider, a scrolling list). */
  private canPull(target: HitTarget | null): boolean {
    const s = this.sheet();
    if (!s) return false;
    if (s.kind === "popup" || !target) return true;
    const def = this.registry.get(target.node.type);
    return !def?.drag && !def?.wheel;
  }

  /** The short bar at the top of a sheet that says it can be pulled down. */
  private paintGrabber(g: CanvasRenderingContext2D, r: Rect): void {
    themedRectPath(g, this.theme, r.x + r.w / 2 - 18, r.y + 7, 36, 5, 2.5);
    g.fillStyle = this.theme.colors.control;
    g.fill();
  }

  /** After layout: place the open popup by its owner, or close it if the owner is gone. */
  private placeOpenPopup(ctx: LayoutContext, width: number, height: number): Rect | null {
    const p = this.popup;
    if (!p) return null;
    const box = this.boxOf(p.owner.node);
    const def = box && this.registry.get(box.node.type)?.popup;
    const size = box && def && this.isShown(box.node) ? def.measure(box, ctx, p.state) : null;
    if (!box || !size) {
      this.popup = null;
      this.popupHits = [];
      return null;
    }
    p.owner = { ...p.owner, node: box.node, box };
    const region = this.sheetRegion(width, height);
    if (region && size.h + SHEET_GRAB + SHEET_ROOM <= region.bottom - region.top) {
      const y = region.bottom - SHEET_MARGIN - size.h, x = SHEET_MARGIN, w = width - SHEET_MARGIN * 2;
      p.sheet = { x, y: y - SHEET_GRAB, w, h: size.h + SHEET_GRAB };
      p.area = { x, y, w, h: size.h };
      return p.area;
    }
    p.sheet = undefined;
    const placed = placePopup(size.anchor ?? box, size, this.viewport(), width);
    p.area = { x: placed.x, y: placed.y, w: placed.w, h: placed.h };
    return p.area;
  }

  /** Draw the open popup over everything, collecting its hit regions apart from the screen's. */
  private paintPopup(g: CanvasRenderingContext2D, ctx: PaintContext): void {
    const p = this.popup;
    const a = p?.area;
    const def = p && this.registry.get(p.owner.node.type)?.popup;
    if (!p || !a || !def) { this.popupHits = []; return; }
    const t = this.theme;
    const screenHits = this.hits;
    this.hits = [];
    g.save();
    // It grows out of the element that opened it, from the edge nearest to it.
    const own = p.owner.box, below = a.y >= own.y;
    if (p.sheet) {
      const at = this.sheetPose(p.sheet, p.openedAt, true);
      g.save();
      g.globalAlpha *= at.shown;
      g.fillStyle = t.colors.scrim;
      g.fillRect(0, 0, this.metrics.width, this.metrics.height);
      g.restore();
      g.translate(0, at.dy);
    }
    const pose = enterPose("scale", this.motionOn() && !p.sheet ? Math.min(1, (this.clock.now() - p.openedAt) / PANEL_MS) : 1, 0);
    if (pose.scale < 1) {
      this.invalidate("paint");
      const cx = Math.min(a.x + a.w, Math.max(a.x, own.x + own.w / 2)), cy = below ? a.y : a.y + a.h;
      g.translate(cx, cy);
      g.scale(pose.scale, pose.scale);
      g.translate(-cx, -cy);
      g.globalAlpha *= pose.alpha;
    }
    const panel = p.sheet ?? a;
    paintGlassPanel(g, t, panel, p.sheet ? sheetRadius(t) : t.radius.md, this.glassPanel(g, "popup", panel, 24));
    if (p.sheet) this.paintGrabber(g, p.sheet);
    themedRectPath(g, this.theme, a.x, a.y, a.w, a.h, t.radius.md);
    g.clip();
    def.paint(p.owner.box, a, { ...ctx, theme: popupTheme(t) }, p.state);
    g.restore();
    // Only regions inside the panel count.
    this.popupHits = this.hits.filter((h) => h.box.y + h.box.h > a.y && h.box.y < a.y + a.h);
    this.hits = screenHits;
  }

  /** Press a target as if clicked. */
  activate(target: HitTarget): void {
    // A tap (or Enter) on an element that has only its tip shows it, and again hides it.
    // So does a part registered only for its tip ("tip:…", a compare row's label); a part that
    // does more (a sortable header) presses as usual and shows its tip on hover and focus.
    const partTip = isTipPart(target.detail) && !!this.registry.get(target.node.type)?.partTip?.(this.boxOf(target.node) ?? target.box, target.detail);
    if (target.detail === TIP || partTip) {
      const was = this.tipAtDown !== undefined ? this.tipAtDown : this.tipPinned;
      this.tipAtDown = undefined;
      const key = this.tipKey(target);
      this.tipPinned = was === key ? null : key;
      this.tipHidden = null;
      this.invalidate("paint");
      return;
    }
    if (target.node.type === UNDO) { this.undo(); return; }
    const def = this.registry.get(target.node.type);
    if (target.layer === "popup") {
      if (this.popup && def?.popup) def.popup.press(this.popupContext(target));
      return;
    }
    if (def?.editor) { this.beginEdit(target); return; }
    if (def?.press) def.press(this.pressContext(target));
    // Draggable elements act through drag and key; Enter shouldn't fire their on=.
    else if (def?.drag && this.regionOf(target)?.drags !== false) return;
    else if (target.node.props.on) this.runActionString(target.node.props.on, target.node);
  }

  /** The ground (addHit's ground) under a point, if what's there lies on one. */
  private groundAt(p: { x: number; y: number }): HitTarget | null {
    for (let i = this.hits.length - 1; i >= Math.max(0, this.modalFrom); i--) {
      const h = this.hits[i]!;
      if (h.ground && inRect(p, h.box) && (!h.clip || inRect(p, h.clip))) return { node: h.box.node, box: h.box, detail: h.detail };
    }
    return null;
  }

  /** The hit region a target stands for, from the latest frame. */
  private regionOf(target: HitTarget): HitRegion | undefined {
    return this.hits.find((h) => sameRegion(h, target));
  }

  /** Send a drag phase to the dragged element, using its region from the latest frame. */
  private dragTo(phase: DragContext["phase"], x: number, y: number, cancelled = false): void {
    const t = this.dragging;
    if (!t) return;
    const region = this.hits.find((h) => sameRegion(h, t));
    const target = region ? { node: region.box.node, box: region.box, detail: region.detail } : t;
    this.dragging = phase === "end" ? null : target;
    if (phase === "start") this.dragHeld = [];
    this.dragAt = { x, y };
    const def = this.registry.get(target.node.type);
    // Writes in the end phase (putting things back on cancel) still count as held, until it's done.
    if (phase === "end") this.dragging = target;
    const [lx, ly] = this.toLocal(target, x, y);
    const relayout = def?.drag?.({ ...this.pressContext(target), x: lx, y: ly, phase, touch: this.downTouch, ...(cancelled ? { cancelled } : {}) });
    if (phase === "end") { this.dragging = null; this.dragHeld = []; }
    this.invalidate(relayout ? "layout" : "paint");
  }

  /** Let the focused element handle a key. Returns true if it did. */
  private keyToFocus(key: string): boolean {
    if (!this.focus) return false;
    const def = this.registry.get(this.focus.node.type);
    return !!def?.key?.(this.pressContext(this.focus), key);
  }

  /** An element's view state (how far a table is scrolled), by element id, for tools and tests. */
  viewState(id: string): Readonly<ElementView> | undefined {
    return this.views.get(id);
  }

  /** An element's view state, made on first use. */
  private readonly viewOf = (node: SayShapeNode): ElementView => {
    let v = this.views.get(node.id);
    if (!v) this.views.set(node.id, (v = Object.create(null) as ElementView));
    return v;
  };

  /**
   * After a spec edit, move what is kept by element id (ids carry the line) along with its
   * element: entrances already played, view state, focus, hover, the field being typed in and
   * the dialogs. What was on a changed line is dropped, as for a new element.
   */
  private followLines(line: (old: number) => number | null): void {
    this.starts.remap(line);
    const views = new Map<string, ElementView>();
    for (const [id, v] of this.views) {
      const to = movedId(id, line);
      if (to !== null) views.set(to, v);
    }
    this.views = views;
    const move = (t: HitTarget | null): HitTarget | null => {
      if (!t) return null;
      const to = movedId(t.node.id, line);
      return to === null ? null : to === t.node.id ? t : { ...t, node: { ...t.node, id: to } };
    };
    const shownKey = this.focus ? accessibleKey(this.focus.node, this.focus.detail) : "";
    this.focus = move(this.focus);
    // Focus already brought into sight stays so: moving it isn't a move of the keyboard's.
    if (this.revealed && this.revealed === shownKey) this.revealed = this.focus ? accessibleKey(this.focus.node, this.focus.detail) : "";
    this.hover = move(this.hover);
    this.beforeModal = move(this.beforeModal);
    if (this.modalKey) this.modalKey = movedId(this.modalKey, line) ?? "";
    const dismissed = new Set<string>();
    for (const id of this.dismissed) {
      const to = movedId(id, line);
      if (to !== null) dismissed.add(to);
    }
    this.dismissed = dismissed;
    if (this.editing) {
      const t = move(this.editing);
      if (t) this.editing = t;
      else {
        // Its line changed: it is a new element now, with no message about what was typed into the old one.
        this.edited = false;
        this.endEdit();
      }
    }
  }

  private resetState(): void {
    this.state.clear();
    this.starts.clear();
    this.views.clear();
    this.history = [];
  }

  // ---------------------------------------------------------------- screens

  /** Names of the spec's screens, in order. */
  get screens(): string[] {
    return (this.parsed?.root.children ?? []).filter((n) => n.type === "screen").map((n) => n.props.name ?? "");
  }

  /** The visible screen's name, or undefined when the spec has no screens. */
  get currentScreen(): string | undefined {
    const v = this.state.get(SCREEN_KEY);
    return typeof v === "string" && this.screens.includes(v) ? v : undefined;
  }

  /** Show a screen by name, remembering the current one for back(). Unknown names are ignored. */
  go(screen: string): void {
    if (!this.screens.includes(screen)) return;
    const from = this.currentScreen;
    if (from === screen) return;
    if (from !== undefined) this.history.push(from);
    this.leaveScreen(1);
    this.state.set(SCREEN_KEY, screen);
    this.events.emit("navigate", { screen, from });
    this.announceScreen(screen);
  }

  /** Return to the previous screen. Does nothing on the first one. */
  back(): void {
    const from = this.currentScreen;
    let prev = this.history.pop();
    // Skip screens that are no longer in the spec.
    while (prev !== undefined && !this.screens.includes(prev)) prev = this.history.pop();
    if (prev === undefined) return;
    this.leaveScreen(-1);
    this.state.set(SCREEN_KEY, prev);
    this.events.emit("navigate", { screen: prev, from });
    this.announceScreen(prev);
  }

  /** Keep a picture of the screen showing now, to slide out as the next one slides in. */
  private leaveScreen(dir: 1 | -1): void {
    this.leaving = null;
    const box = this.rootBox?.children.find((b) => b.node.type === "screen");
    // A screen left from an open dialog is under its dim page, so the next one just shows.
    if (!box || !this.motionOn() || this.sharp?.active || this.modal || this.popup || this.drawingPicture) return;
    const { width, height } = this.metrics, dpr = this.canvas.width / Math.max(1, width);
    // Card shadows reach a little past the screen's own box.
    const y = Math.max(0, box.y - SCREEN_SHADOW), h = Math.min(height, box.y + box.h + SCREEN_SHADOW) - y;
    const pw = this.canvas.width, ph = Math.round(h * dpr);
    if (!(pw > 0 && ph > 0) || h > MAX_BLURRED_PAGE) return;
    const picture = platformScratch(), g = picture?.getContext("2d");
    if (!picture || !g) return;
    picture.width = pw;
    picture.height = ph;
    g.drawImage(this.g.canvas, 0, Math.round(y * dpr), pw, ph, 0, 0, pw, ph);
    this.leaving = { picture, rect: { x: 0, y, w: width, h }, dir, at: null };
  }

  /** Draw the arriving screen beside the one that's leaving. False when nothing is. */
  private paintArriving(box: Box, ctx: PaintContext, parentAlpha: number): boolean {
    const l = this.leaving;
    if (!l) return false;
    l.at ??= ctx.now;
    const p = (ctx.now - l.at) / SCREEN_MS;
    if (p >= 1 || !this.motionOn()) { this.leaving = null; return false; }
    this.animatedSoFar = true;
    this.invalidate("paint");
    const { g } = ctx, pose = screenPose(p, l.dir, this.width, this.phone);
    // What's under the screen on the page stays put: the old one is drawn only as far as the new one reaches.
    const last = this.rootBox?.children[this.rootBox.children.length - 1] === box;
    g.save();
    g.beginPath();
    g.rect(0, l.rect.y, this.width, (last ? this.metrics.height : box.y + box.h + SCREEN_SHADOW) - l.rect.y);
    g.clip();
    g.save();
    g.globalAlpha = parentAlpha * pose.outAlpha;
    if (pose.outAlpha > 0) g.drawImage(l.picture as unknown as CanvasImageSource, l.rect.x + pose.outDx, l.rect.y, l.rect.w, l.rect.h);
    g.restore();
    g.translate(pose.inDx, 0);
    this.arriving = true;
    try { this.paintInPlace(box, ctx, parentAlpha * pose.inAlpha, 0); } finally { this.arriving = false; }
    g.restore();
    return true;
  }

  /** Tell screen readers a new screen is showing, by its title (or its name when it has none). */
  private announceScreen(name: string): void {
    const node = this.parsed?.root.children.find((n) => n.type === "screen" && n.props.name === name);
    const title = node ? new PropReader(node, this.state.scope).str("title").trim() : "";
    this.a11y.announce(title || name);
  }

  /** Whether back() has somewhere to go. */
  get canGoBack(): boolean {
    return this.history.some((s) => this.screens.includes(s));
  }

  /** Keep the `screen` state on a screen that exists: the first one, until the user moves. */
  private syncScreen(): void {
    const names = this.screens;
    if (!names.length) return;
    const v = this.state.get(SCREEN_KEY);
    if (typeof v !== "string" || !names.includes(v)) this.state.set(SCREEN_KEY, names[0]!);
  }

  // ---------------------------------------------------------------- rules (behavior)

  /** The spec's rules, how many are running, and whether they're paused (behavior on). */
  get ruleStatus(): RuleStatus {
    const r = this.rules;
    return { count: r?.count ?? 0, running: r?.running ?? 0, paused: !!r?.paused };
  }

  /** Pause every rule (a host's Pause button). They continue with no catch-up when resumed. */
  pauseRules(): void {
    this.hostPaused = true;
    this.rules?.pause("host");
  }

  resumeRules(): void {
    this.hostPaused = false;
    this.rules?.resume("host");
  }

  /** After a parse: start the spec's rules once it's complete; while it streams, none run. */
  private syncRules(): void {
    const parsed = this.parsed;
    this.dialogBinds = new Set();
    if (parsed) {
      const walk = (n: SayShapeNode) => {
        if (n.type === "dialog" && n.props.bind) this.dialogBinds.add(n.props.bind.split(".")[0]!);
        n.children.forEach(walk);
      };
      walk(parsed.root);
    }
    const rules = this.streaming ? [] : parsed?.rules ?? [];
    if (!rules.length) {
      if (this.rules?.count) this.rules.clear();
      return;
    }
    if (!this.rules) {
      this.rules = new RuleRunner({
        clock: this.clock,
        scope: this.state.scope,
        tick: (due) => this.runRules(due),
        slowed: (floor, ms) => this.warn(`Rules faster than every ${floor} ms were slowed to it: each tick took about ${Math.round(ms)} ms`),
        changed: () => this.rulesChanged(),
      });
      if (this.hostPaused) this.rules.pause("host");
      this.bindBehaviorEnvironment();
      if (!this.interacted && (this.opts.reducedMotion ?? prefersReducedMotion())) this.rules.pause("waiting");
    }
    this.rules.set(rules);
  }

  /** One tick: each due rule's actions, in order, writing state only, never over what the person holds. */
  private runRules(due: readonly RuleDef[]): void {
    const root = this.parsed?.root;
    if (!root) return;
    this.ruleWriting = true;
    try {
      for (const rule of due) {
        runActions(rule.actions.filter((a) => RULE_OPS.has(a.op)), {
          scope: actualScope(this.state.scope),
          functions: RULE_FUNCTIONS,
          set: (path, v) => { if (this.ruleMayWrite(path, v)) this.writePath(root, path, v); },
          warn: (m) => this.warnOnce(m),
          // Never called: a rule's actions are state writes only. Kept harmless all the same.
          emit: () => {},
        });
      }
    } finally {
      this.ruleWriting = false;
    }
    this.ruleDriven = true;
  }

  /** Whether a rule may write this path now: not the screen, a dialog's bind=, what the person is dragging or typing in, or a list past its limit. */
  private ruleMayWrite(path: string, value: Value): boolean {
    const root = this.parsed?.root;
    const place = root ? this.placeFor(root, path) : null;
    if (!place) return true;
    if (place.key === SCREEN_KEY || this.dialogBinds.has(place.key)) return false;
    const held = [...this.dragHeld];
    if (this.editing) {
      const bind = this.editing.node.props.bind;
      const p = bind ? this.placeFor(this.editing.node, bind) : null;
      if (p) held.push(p);
    }
    if (held.some((h) => overlaps(h, place))) return false;
    if (isList(value) && value.length > MAX_RULE_LIST) {
      const cur = this.state.get(place.key);
      const before = place.steps.length ? undefined : cur;
      if (!isList(before) || value.length > before.length) {
        this.warnOnce(`A rule stopped growing ${path} at ${MAX_RULE_LIST} items. Keep it shorter, like set:${path}:{slice(${path}, 1)} before adding`);
        return false;
      }
    }
    return true;
  }

  private rulesChanged(): void {
    const r = this.rules;
    if (!r) return;
    // A rule stopping (its condition turned false): the screen reader hears where it ended, at once.
    if (!r.running && this.ruleDriven) this.flushRuleA11y();
    this.events.emit("rules", this.ruleStatus);
  }

  /** The person pressed or typed: rules waiting for that (reduced motion) start, and the mirror catches up. */
  private personActed(): void {
    if (!this.interacted) { this.interacted = true; this.rules?.resume("waiting"); }
    if (this.ruleDriven) this.flushRuleA11y();
  }

  private flushRuleA11y(): void {
    this.ruleDriven = false;
    if (this.a11yTimer !== null) { this.clock.clearTimeout(this.a11yTimer); this.a11yTimer = null; }
    this.a11yDirty = true;
    this.invalidate("paint");
  }

  /** Rules run only while they can be seen: not in a hidden tab, not scrolled out of sight. */
  private bindBehaviorEnvironment(): void {
    if (this.behaviorBound) return;
    this.behaviorBound = true;
    if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
      const onVisibility = () => { if (document.hidden) this.rules?.pause("hidden"); else this.rules?.resume("hidden"); };
      onVisibility();
      document.addEventListener("visibilitychange", onVisibility);
      this.cleanup.push(() => document.removeEventListener("visibilitychange", onVisibility));
    }
    if (typeof IntersectionObserver !== "undefined") {
      const io = new IntersectionObserver((entries) => {
        const seen = entries.some((e) => e.isIntersecting);
        if (seen) this.rules?.resume("offscreen"); else this.rules?.pause("offscreen");
      });
      io.observe(this.canvas);
      this.cleanup.push(() => io.disconnect());
    }
  }

  private runActionString(src: string, node: SayShapeNode, own?: OwnCopy): void {
    const parsed = parseActions(src, own?.functions);
    if ("error" in parsed) return;
    this.rememberSecrets();
    const offer = this.undoOffer(parsed.actions);
    const before = offer ? new Map(this.state.entries()) : null;
    let said: string | null = null;
    runActions(parsed.actions, {
      // Inside each, actions read the item's loop variables first; an element's own copies before that.
      scope: this.scopeFor(node, own),
      ...(own?.functions ? { functions: own.functions } : {}),
      set: (path, v) => this.writePath(node, path, v, own),
      removeAt: (path) => this.removeAt(node, path, own),
      warn: (m) => this.warn(m),
      // Passwords inside an emitted record or list are hidden; one named as the whole value (emit:login:{pw}) is sent as written.
      emit: (name, value) => this.events.emit("action", { name, value: emittedValue(value, this.secrets()), node }),
      go: (screen) => this.go(screen),
      back: () => this.back(),
      // A password named in a message is hidden there too: the message reaches the host and screen readers.
      notify: (text) => { said = hideInText(text, this.secrets()); this.notify(said); },
      open: (url) => this.events.emit("open", { url }),
    });
    if (!before) return;
    const undo = this.removedSince(before);
    const text = said ?? offer!.text;
    if (undo && text) this.say(text, undo);
  }

  /**
   * Whether a press that runs these actions may be undone, and the message if the spec gives none.
   * Not once the app has been told (emit:) or a page opened: Undo can't take that back. Without a
   * notify: only a row's own Remove and a plain Clear say something, not lists a game or a form
   * empties as it goes, or an item moved from one list to another.
   */
  private undoOffer(actions: readonly Action[]): { text: string | null } | null {
    if (this.opts.undo === false || !actions.some((a) => a.op === "remove" || a.op === "clear")) return null;
    if (actions.some((a) => a.op === "emit" || a.op === "open")) return null;
    if (actions.every((a) => a.op === "clear")) return { text: "Cleared" };
    const row = actions.some((a) => a.op === "remove" && a.at === undefined) && !actions.some((a) => a.op === "add");
    return { text: row ? "Removed" : null };
  }

  /** What changed in state, to put back, or null when nothing went. The screen and dialogs stay as the person left them. */
  private removedSince(before: ReadonlyMap<string, Value>): Undoable | null {
    const u: Undoable = { before: new Map(), after: new Map() };
    const dialogs = this.dialogNames();
    let removed = false;
    for (const [key, now] of this.state.entries()) {
      const was = before.get(key);
      if (was === undefined || was === now || key === SCREEN_KEY || dialogs.has(key)) continue;
      if (isList(was) && isList(now) && !was.length && !now.length) continue;
      if (typeof was === "object" && was !== null) removed = true;
      u.before.set(key, was);
      u.after.set(key, now);
    }
    return removed ? u : null;
  }

  /** The state names dialogs open and close with. */
  private dialogNames(): Set<string> {
    const names = new Set<string>();
    const walk = (n: SayShapeNode) => {
      if (n.props.bind && this.registry.get(n.type)?.overlay) names.add(n.props.bind);
      n.children.forEach(walk);
    };
    if (this.parsed) walk(this.parsed.root);
    return names;
  }

  /** What a node's actions read through: its own copy's names (a scene's each item), then its each's, then state. */
  private scopeFor(node: SayShapeNode, own?: OwnCopy): Scope {
    // Actions read the actual data: a row left out of the screen is still written, emitted and kept.
    const base = scopeOf(node, actualScope(this.state.scope));
    if (!own) return base;
    return (name) => { const v = own.scope(name); return v === undefined ? base(name) : v; };
  }

  /**
   * Write a value at a path as seen from a node: a state name, or inside each
   * a path through the item (t.done), which rebuilds the list it lives in.
   */
  private writePath(node: SayShapeNode, path: string, value: Value, own?: OwnCopy): void {
    const place = this.placeFor(node, path, own);
    if (!place) {
      this.warn(`Can't change ${path}: it isn't in state. Inside each, items= must be a list in state (like items=todos) or worked out from one (filter, sort, search, take) for its items to change`);
      return;
    }
    if (this.derivedWrite(path, place.key)) return;
    // What a drag writes is held by the person until they let go: rules don't write over it.
    // A rule's own write during a drag isn't the drag's, or every rule would stop while anything is held.
    if (this.dragging && !this.ruleWriting && !this.dragHeld.some((h) => overlaps(h, place) && h.steps.length === place.steps.length)) this.dragHeld.push(place);
    if (!place.steps.length) { this.state.set(place.key, value); return; }
    const r = setIn(this.state.get(place.key), place.steps, value);
    if ("error" in r) this.warn(`Can't change ${path}: ${r.error}`);
    else this.state.set(place.key, r.value);
  }

  /**
   * Where a path as seen from a node lives in state. An item of a list worked
   * out from state (each items=shown with derive shown={filter(tasks, …)}) is
   * found in state by identity, so ticking a filtered task changes tasks.
   */
  private placeFor(node: SayShapeNode, path: string, own?: OwnCopy): Place | null {
    // An element drawing its own copies says where their names live (a scene's each item is item 2 of machines).
    const place = placeOf(path, own?.locate ?? locateOf(node));
    // Through a loop variable only (t.done): a derived name written directly still gets derivedWrite's message.
    if ((place && !(place.steps.length && this.state.isDerived(place.key))) || !PATH.test(path)) return place;
    const [first, ...rest] = path.split(".");
    const found = findItem(this.scopeFor(node, own)(first!), this.state.entries());
    return found ? { key: found.key, steps: [...found.steps, ...rest] } : place;
  }

  /** Remove the list item a path points at, like remove:t inside each as=t. */
  private removeAt(node: SayShapeNode, path: string, own?: OwnCopy): void {
    const place = this.placeFor(node, path, own);
    const at = place?.steps.at(-1);
    const first = path.split(".")[0]!;
    // A loop variable holding an item no list in state has: one extend() or map() made.
    if (!place && PATH.test(path) && !this.state.has(first) && this.scopeFor(node, own)(first) !== undefined) {
      this.warn(`Can't do remove:${path}: ${first} was made by an expression (extend, map, rank and group make new items), so it isn't in any list in state. ${REMOVE_FROM_SOURCE}`);
      return;
    }
    if (!place || typeof at !== "number") {
      this.warn(`remove:${path} needs ${path} to be an item of a list in state, like remove:t inside each items=todos as=t. To remove by position, write remove:list:index`);
      return;
    }
    if (this.derivedWrite(`remove:${path}`, place.key)) return;
    const parent = place.steps.slice(0, -1);
    const root = this.state.get(place.key);
    const list = parent.length ? getIn(root, parent) : root;
    if (!isList(list)) return;
    const next = makeList(list.filter((_, i) => i !== at));
    if (!parent.length) { this.state.set(place.key, next); return; }
    const r = setIn(root, parent, next);
    if (!("error" in r)) this.state.set(place.key, r.value);
  }

  private focusables(): HitRegion[] {
    return this.hits.filter((h, i) => h.focusable && i >= this.modalFrom);
  }

  /**
   * When an overlay opens, focus moves into it (its first stop), and when it closes, back to
   * what had it before, so the keyboard and screen readers always land where the person is.
   */
  private trapFocus(): void {
    const key = this.modal ? this.modal.node.id : "";
    if (key === this.modalKey) return;
    const opening = !!key;
    // One dialog straight after another (the next open one, once the first closes): focus
    // still goes back, when the last closes, to what had it before the first.
    const after = !!this.modalKey;
    this.modalKey = key;
    if (opening) {
      const m = this.modal!;
      const inside = (n: SayShapeNode) => { let f = false; walkBoxes(m, (b) => { if (b.node.id === n.id) f = true; }); return f; };
      if (!after) this.beforeModal = this.focus;
      // Nothing behind keeps the keys or the pointer: a field being typed in, a popup, hover.
      if (this.editing && !inside(this.editing.node)) this.endEdit();
      if (this.popup && !inside(this.popup.owner.node)) this.closePopup(false);
      this.hover = null;
      this.pressed = null;
      const first = this.focusables()[0];
      this.focus = first ? { node: first.box.node, box: first.box, detail: first.detail } : null;
    } else {
      const was = this.beforeModal;
      const box = was && this.boxOf(was.node);
      this.focus = was && box && this.isShown(was.node) ? { ...was, box: this.hits.find((h) => sameRegion(h, was))?.box ?? box } : null;
      this.beforeModal = null;
    }
    if (this.keyboardMode) this.focusDom();
  }

  /** The tip a target shows: a part's own child's (compare's row label), else its element's. */
  private tipFor(t: HitTarget): string {
    if (t.detail !== undefined && t.detail !== TIP) {
      const def = this.registry.get(t.node.type);
      const box = def?.partTip && this.boxOf(t.node);
      const child = box ? def.partTip!(box, t.detail) : undefined;
      // A part whose child has no tip (a sortable header) shows its element's, if it has one.
      const own = child ? this.tipOf(child) : "";
      if (own) return own;
    }
    return this.tipOf(t.node);
  }

  /** A target's key, so a pinned or hidden tip is the one part's, not every part's of its element. */
  private tipKey(t: HitTarget): string {
    return accessibleKey(t.node, t.detail === TIP ? undefined : t.detail);
  }

  /** An element's tip= text, filled in from state, or its own (an icon-only button's label=), or "" without one. */
  private tipOf(node: SayShapeNode): string {
    const own = this.registry.get(node.type)?.ownTip;
    if (node.props.tip === undefined && !own) return "";
    const p = new PropReader(node, scopeOf(node, this.state.scope));
    return node.props.tip !== undefined ? p.str("tip", "").trim() : own!(p);
  }

  /** Whose tip shows now: what's pinned by a tap, focused from the keyboard, or under the pointer (or its tip). */
  private tipTarget(): HitTarget | null {
    // No tip while a popup is open: it would sit over the options being chosen.
    if (this.popup) return null;
    const keyOf = (t: HitTarget | null) => (t ? accessibleKey(t.node, t.detail) : "");
    const fk = this.keyboardMode ? keyOf(this.focus) : "", hk = this.keyboardMode ? "" : keyOf(this.hover);
    // Moving to something else shows tips again (Escape hid one) and lets go of one a tap or Enter pinned.
    if (fk !== this.tipLastFocus || hk !== this.tipLastHover) {
      this.tipHidden = null;
      if (fk !== this.tipLastFocus && fk && this.focus && this.tipKey(this.focus) !== this.tipPinned) this.tipPinned = null;
      this.tipLastFocus = fk;
      this.tipLastHover = hk;
    }
    /** The target as it is in this frame, anchored to what's in sight of it, or null when it has no tip or is out of sight. */
    const live = (t: HitTarget | null | undefined): HitTarget | null => {
      if (!t || !this.tipFor(t) || this.tipHidden === this.tipKey(t) || t.layer === "popup") return null;
      const def = this.registry.get(t.node.type);
      if (def?.provides && t.detail !== undefined && t.detail !== TIP) return null;
      const h = this.hits.find((r) => r.box.node.id === t.node.id && (r.detail === t.detail || (t.detail === undefined && r.detail === TIP)))
        ?? this.hits.find((r) => r.box.node.id === t.node.id);
      if (!h) return null;
      const box = h.clip ? intersectRect(h.box, h.clip) : h.box;
      if (box.w <= 0 || box.h <= 0) return null;
      return { node: h.box.node, box: { ...h.box, ...box }, detail: h.detail };
    };
    if (this.tipPinned) {
      const h = this.hits.find((r) => this.tipKey({ node: r.box.node, box: r.box, detail: r.detail }) === this.tipPinned);
      const t = h ? live({ node: h.box.node, box: h.box, detail: h.detail }) : null;
      if (t) return t;
    }
    if (this.keyboardMode) return live(this.focus);
    // The pointer on a shown tip keeps it, whatever is under the bubble.
    const was = this.tipShown, p = this.pointer;
    if (was && p && inRect(p, was.rect)) { const t = live(was.target); if (t) return t; }
    return live(this.hover);
  }

  /** The tip bubble: inverse colors from the theme, above its element (below when there's no room), drawn last. */
  private paintTip(g: CanvasRenderingContext2D, ctx: PaintContext): void {
    const t = this.tipTarget();
    this.tipShown = null;
    if (!t) return;
    const text = this.tipFor(t);
    const { colors: c, text: sizes, radius } = this.theme;
    const size = sizes.caption + 1;
    const font = ctx.font(500, size);
    const lh = Math.round(size * 1.4);
    const W = this.metrics.width;
    const maxW = Math.max(0, Math.min(TIP_MAX_W, W - 2 * TIP_GAP));
    const all = wrapText(text, Math.max(0, maxW - 2 * TIP_PAD_X), font, this.measurer);
    const lines = all.slice(0, TIP_MAX_LINES);
    if (all.length > TIP_MAX_LINES) lines[TIP_MAX_LINES - 1] = ellipsize(lines[TIP_MAX_LINES - 1]! + "…", maxW - 2 * TIP_PAD_X, font, this.measurer);
    const w = Math.min(maxW, Math.ceil(Math.max(...lines.map((l) => this.measurer.width(l, font)))) + 2 * TIP_PAD_X);
    const h = lines.length * lh + 2 * TIP_PAD_Y;
    const b = t.box;
    // Above when it fits in sight, else below when that fits, else the side with more room, kept on the canvas.
    const vp = this.viewport();
    const top = Math.max(0, vp.top), bottom = Math.min(this.metrics.height, vp.bottom);
    const above = b.y - TIP_GAP - h, below = b.y + b.h + TIP_GAP;
    const y0 = above >= top ? above : below + h <= bottom ? below : b.y - top > bottom - (b.y + b.h) ? above : below;
    const y = Math.max(0, Math.min(y0, this.metrics.height - h));
    const x = Math.max(TIP_GAP, Math.min(b.x + b.w / 2 - w / 2, W - w - TIP_GAP));
    g.save();
    ctx.roundRect(x, y, w, h, radius.sm);
    g.fillStyle = c.ink;
    g.fill();
    g.font = font;
    g.fillStyle = c.surface;
    g.textAlign = "left";
    g.textBaseline = "middle";
    lines.forEach((l, i) => g.fillText(l, x + TIP_PAD_X, y + TIP_PAD_Y + i * lh + lh / 2));
    g.restore();
    this.tipShown = { target: t, rect: { x, y, w, h } };
  }

  /** Close the open overlay (Escape, ×, a press on the backdrop). It stays closed even if its bind= can't be written. */
  private closeModal(): void {
    const m = this.modal;
    const def = m && this.registry.get(m.node.type)?.overlay;
    if (!m || !def) return;
    this.dismissed.add(m.node.id);
    def.close(this.pressContext({ node: m.node, box: m }));
    this.invalidate("layout");
  }

  /**
   * Where an overlay this tall goes: centred in what's in sight. When nothing bounds what's in
   * sight (a host that grows the canvas to fit, or tests), the whole page counts as in sight, so
   * it goes near the latest press (what opened it) instead of the middle of a long page.
   */
  private overlayTop(h: number, height: number): number {
    const vp = this.viewport();
    const top = Math.max(0, vp.top);
    const bounded = Number.isFinite(vp.bottom) && vp.bottom - top < height - 1;
    if (bounded) return Math.max(top + OVERLAY_MARGIN, top + (vp.bottom - top - h) / 2);
    const near = this.lastPressY ?? (this.focus ? this.focus.box.y : null);
    if (near === null) return Math.max(OVERLAY_MARGIN, Math.min((height - h) / 2, OVERLAY_MARGIN * 4));
    return Math.max(OVERLAY_MARGIN, Math.min(near - h / 2, height - h - OVERLAY_MARGIN));
  }

  /** After layout, point hover/focus at the new boxes for the same nodes. */
  private refreshTargets(): void {
    const find = (t: HitTarget | null): HitTarget | null => {
      if (t?.node.type === UNDO) return this.canUndo() ? t : null;
      const screen = this.screenTree();
      if (!t || !screen.root) return null;
      let found: Box | null = null;
      const walk = (b: Box) => { if (found) return; if (b.node.id === t.node.id) found = b; else b.children.forEach(walk); };
      walk(screen.root);
      if (screen.modal) walk(screen.modal);
      if (!found || !this.isShown((found as Box).node)) return null;
      return { node: (found as Box).node, box: found, detail: t.detail };
    };
    this.focus = find(this.focus);
    this.hover = this.pointer ? find(this.hover) : null;
    if (this.editing) {
      const t = find(this.editing);
      const spec = t && this.editorSpec(t.node);
      // A field scrolled out of its scrolling element's sight stops being typed in, so the
      // text box never floats over something else.
      const was = this.editing;
      const clip = this.hits.find((h) => h.box.node.id === was.node.id)?.clip;
      const hidden = !!(t && clip && (t.box.y + t.box.h < clip.y + 2 || t.box.y > clip.y + clip.h - 2));
      if (!t || !spec || hidden) this.endEdit();
      else { this.editing = t; this.editorHost.update(spec); }
    }
  }

  // ---------------------------------------------------------------- typing

  /** The laid-out box of a node, by id (copies inside each have their own). */
  private boxOf(node: SayShapeNode): Box | null {
    let found: Box | null = null;
    const walk = (b: Box) => { if (found) return; if (b.node.id === node.id) found = b; else b.children.forEach(walk); };
    const { root, modal } = this.screenTree();
    if (root) walk(root);
    if (modal) walk(modal);
    return found;
  }

  /** The laid-out boxes as they sit on the screen: the same trees unless something draws its children scaled. */
  private screenTree(): { root: Box | null; modal: Box | null } {
    const s = this.screen;
    if (s && s.at.root === this.rootBox && s.at.modal === this.modal) return s;
    const root = this.rootBox && screenBoxes(this.rootBox, this.registry);
    const modal = this.modal && screenBoxes(this.modal, this.registry);
    this.screen = { root, modal, at: { root: this.rootBox, modal: this.modal } };
    return this.screen;
  }

  /** The theme an element is laid out and painted with: the screen's, or the one an element around it gives (ComponentDef.theme, a slide's). */
  private themeAt(node: SayShapeNode): Theme {
    let found: Theme | null = null;
    const walk = (b: Box, t: Theme) => {
      if (found) return;
      const own = this.registry.get(b.node.type)?.theme?.(t, b.node) ?? t;
      if (b.node.id === node.id) { found = own; return; }
      for (const k of b.children) walk(k, own);
    };
    if (this.rootBox) walk(this.rootBox, this.theme);
    if (!found && this.modal) walk(this.modal, this.theme);
    return found ?? this.theme;
  }

  /** A pointer position in the space the target's element was laid out in (a slide's, when it's inside one). */
  private toLocal(target: HitTarget, x: number, y: number): [number, number] {
    const t = target.layer ? undefined : this.hits.find((h) => sameRegion(h, target))?.local?.transform;
    return t ? [(x - t.dx) / t.scale, (y - t.dy) / t.scale] : [x, y];
  }

  /** How the text box for a field should look, or null if it can't be typed in right now. */
  private editorSpec(node: SayShapeNode): EditorSpec | null {
    const def = this.registry.get(node.type);
    const box = this.boxOf(node);
    if (!def?.editor || !box || !node.props.bind) return null;
    const p = new PropReader(node, scopeOf(node, this.state.scope));
    if (p.cond("disabled")) return null;
    // Inside a scaled slide: worked out as laid out, with the slide's theme, then put where it's drawn.
    const local = this.hits.find((h) => h.box.node.id === node.id && h.local)?.local;
    const spec = local ? scaledEditor(def.editor(local.box, p, this.themeAt(node)), local.transform) : def.editor(box, p, this.theme);
    // Keep what the person typed while the stored value is still what it wrote.
    if (this.typed && p.bound() === this.typed.value) spec.value = this.typed.text;
    return spec;
  }

  /** Start typing in a field: place the text box over it and focus it, during the press itself. */
  beginEdit(target: HitTarget): void {
    this.personActed();
    if (this.editing && this.editing.node.id === target.node.id) return;
    this.endEdit();
    const spec = this.editorSpec(target.node);
    if (!spec) return;
    this.editing = target;
    this.focus = target;
    this.typed = null;
    this.unparsed = null;
    this.edited = false;
    const node = () => this.editing?.node ?? target.node;
    this.editorHost.open(spec, {
      input: (text) => this.typeInto(node(), text),
      key: (key, shift) => this.editorKey(node(), key, shift),
      blur: () => this.endEdit(),
    });
    this.invalidate("paint");
  }

  /** Stop typing; the canvas draws the field's value again. */
  endEdit(): void {
    if (!this.editing) return;
    // A field that's been typed in and left shows what's wrong with it (required, an email's or a
    // number's form): its view state, which its layout reads, so the message takes room under it.
    if (this.edited) {
      const node = this.editing.node;
      const v = this.viewOf(node);
      v.touched = 1;
      v.unparsed = this.unparsed !== null && this.unparsed.trim() !== "" ? 1 : 0;
      // The value it was left with: its message shows only while that's still the value.
      const bound = new PropReader(node, scopeOf(node, this.state.scope)).bound();
      v.stamp = valueStamp(bound === undefined || bound === null || typeof bound === "object" ? "" : String(bound));
      this.invalidate("layout");
    }
    this.unparsed = null;
    this.edited = false;
    this.editing = null;
    this.typed = null;
    this.editorHost.close();
    this.invalidate("paint");
  }

  /** Write what was typed to the field's bind=. */
  private typeInto(node: SayShapeNode, text: string): void {
    const bind = node.props.bind;
    const spec = this.editorSpec(node);
    if (!bind || !spec) return;
    this.edited = true;
    text = text.slice(0, spec.max);
    let value: Value = text;
    if (spec.kind === "number") {
      const t = text.trim();
      if (t === "") value = null;
      else if (numberFromText(t) !== null) value = numberFromText(t);
      else { this.unparsed = text; return; } // "-", "1e" or "1," on the way to a number: wait for more
    }
    this.unparsed = null;
    this.typed = { text, value };
    this.writePath(node, bind, value);
  }

  /** Enter runs on= (in a field of several lines it starts a new line), Tab moves on, Escape stops typing. */
  private editorKey(node: SayShapeNode, key: string, shift: boolean): boolean {
    if (key === "Enter" && (this.editorSpec(node)?.lines ?? 1) > 1) return false;
    if (key === "Enter") {
      if (node.props.on) this.runActionString(node.props.on, node);
      return true;
    }
    if (key === "Escape") {
      this.endEdit();
      this.keyboardMode = true;
      // Focusing the canvas invokes its focus handler synchronously. Without
      // this guard, it immediately calls beginEdit() for the same field.
      this.returningFromEditor = true;
      try { this.focusDom(); }
      finally { this.returningFromEditor = false; }
      return true;
    }
    if (key === "Tab") return this.tabFrom(shift);
    return false;
  }

  /**
   * Move keyboard focus to the next (or previous) interactive element,
   * starting to type when it's a field. Returns false when focus should
   * leave the canvas, so the browser can move it on.
   */
  private tabFrom(back: boolean): boolean {
    const list = this.focusables();
    if (!list.length) return false;
    const idx = this.focus ? list.findIndex((h) => sameRegion(h, this.focus!)) : -1;
    const next = idx < 0 ? (back ? list.length - 1 : 0) : idx + (back ? -1 : 1);
    if (next < 0 || next >= list.length) {
      // An open dialog keeps Tab inside it (it's modal), going round from its last stop to its first.
      if (this.modal) {
        const w = list[(next + list.length) % list.length]!;
        this.focus = { node: w.box.node, box: w.box, detail: w.detail };
        this.keyboardMode = true;
        if (this.registry.get(w.box.node.type)?.editor) this.beginEdit(this.focus);
        else this.focusDom();
        this.invalidate("paint");
        return true;
      }
      this.focus = null;
      this.invalidate("paint");
      return false;
    }
    const h = list[next]!;
    const target = { node: h.box.node, box: h.box, detail: h.detail };
    this.keyboardMode = true;
    if (this.registry.get(target.node.type)?.editor) this.beginEdit(target);
    else {
      this.endEdit();
      this.focus = target;
      this.focusDom();
    }
    this.invalidate("paint");
    return true;
  }

  private isShown(node: SayShapeNode): boolean {
    return isVisible(node, this.state.scope, this.registry);
  }

  /**
   * Keys on the canvas or on a mirror node. Tab moves through the
   * interface's elements; an open popup takes every key; the focused
   * element gets the rest, and Enter or Space presses it.
   */
  private onKeyDown(e: MirrorKey): void {
    this.personActed();
    this.tipAtDown = undefined;
    // A dialog opened from the keyboard goes near what has focus, not the latest press.
    this.lastPressY = null;
    if (e.key === "Escape" && this.inspector.inspecting) { this.inspector.setInspecting(false); return; }
    // Escape hides a shown tip first, without moving focus (WCAG 1.4.13).
    if (e.key === "Escape" && this.tipShown && !this.popup) {
      e.preventDefault();
      this.tipHidden = this.tipKey(this.tipShown.target);
      this.tipPinned = null;
      this.invalidate("paint");
      return;
    }
    // Escape closes an open overlay (unless a popup inside it is open: that closes first).
    if (e.key === "Escape" && this.modal && !this.popup) { e.preventDefault(); this.keyboardMode = true; this.closeModal(); return; }
    // An open popup takes every key. Escape closes it; Tab closes it and moves on as usual.
    if (this.popup) {
      this.keyboardMode = true;
      if (e.key === "Tab") this.closePopup(true);
      else {
        e.preventDefault();
        if (e.key === "Escape") this.closePopup(true);
        else this.registry.get(this.popup.owner.node.type)?.popup?.key(this.popupContext(this.popup.owner), e.key);
        // The highlight moved without a new layout: the mirror still has to say which option is active.
        this.a11yDirty = true;
        this.invalidate("paint");
        return;
      }
    }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z" && this.undo()) { e.preventDefault(); return; }
    if (e.key === "Tab") {
      // Past the last element, let the browser move focus out of the canvas.
      if (this.tabFrom(e.shiftKey)) e.preventDefault();
      else if (e.shiftKey) this.leaveBackwards();
      return;
    }
    if (this.focus && this.keyToFocus(e.key)) {
      e.preventDefault();
      this.keyboardMode = true;
      // What the key changed may live only in view state (a scatter's focused dot), so draw again.
      this.invalidate("paint");
      return;
    }
    if ((e.key === "Enter" || e.key === " ") && this.focus) {
      e.preventDefault();
      this.keyboardMode = true;
      this.activate(this.focus);
    }
  }

  /**
   * Shift+Tab past the first element: let the browser move focus to what's
   * before the canvas. From a mirror node the previous stop would be the
   * canvas itself, which would send focus straight back in, so the canvas
   * leaves the Tab order until the browser has moved on.
   */
  private leaveBackwards(): void {
    if (typeof document === "undefined" || !this.a11y.owns?.(document.activeElement)) return;
    const c = this.canvas;
    const was = c.tabIndex;
    c.tabIndex = -1;
    setTimeout(() => { c.tabIndex = was; }, 0);
  }

  /** Focus went elsewhere on the page (or another window): keyboard mode ends and an open list goes with it. */
  private lostFocus(): void {
    this.keyboardMode = false;
    this.closePopup(false);
    this.invalidate("paint");
  }

  private bindInput(): void {
    const c = this.canvas;
    const local = (e: PointerEvent | MouseEvent) => {
      const r = c.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const onMove = (e: PointerEvent) => {
      this.pointer = local(e);
      // A drag that began on text selects it: the press (or the element's own drag, like a table's
      // sideways scroll) under it is given up, so releasing doesn't press anything.
      if (this.text?.host.pointerMove?.(this.pointer.x, this.pointer.y)) {
        // The element's drag is dropped without its end (a table's end is a press); it starts afresh next time.
        if (this.dragging) { this.dragging = null; this.dragHeld = []; }
        this.pressed = null;
        this.hover = null;
        this.hoverTo(null);
        this.invalidate("paint");
        c.style.cursor = "text";
        return;
      }
      const pull = this.sheetMove;
      if (pull && !pull.gone) {
        const dy = this.pointer.y - pull.from;
        // Past a few pixels down it's a pull, not a press: what was under the finger is let go.
        if (!pull.active && dy > TOUCH_LOCK && this.sheet()) { pull.active = true; this.pressed = null; this.hover = null; }
        if (pull.active) { pull.dy = Math.max(0, dy - TOUCH_LOCK); this.invalidate("paint"); return; }
      }
      // A sideways swipe that began on something with no drag of its own (a chart on a slide) moves the page under it.
      const from = this.downAt;
      if (this.pressed && !this.dragging && from && this.pressed.layer !== "popup") {
        const dx = Math.abs(this.pointer.x - from.x), dy = Math.abs(this.pointer.y - from.y);
        const ground = dx > GROUND_SLOP && dx > dy * 1.5 ? this.groundAt(from) : null;
        if (ground) {
          try { c.setPointerCapture?.(e.pointerId); } catch { /* not capturable; moves outside are missed */ }
          this.pressed = null;
          this.hover = null;
          this.focus = this.dragging = ground;
          this.dragTo("start", from.x, from.y);
        }
      }
      if (this.dragging) { c.style.cursor = "grabbing"; this.dragTo("move", this.pointer.x, this.pointer.y); return; }
      if (this.inspector.inspecting) { this.inspector.pointerMove(this.pointer.x, this.pointer.y); return; }
      const t = this.targetAt(this.pointer.x, this.pointer.y);
      const def = t ? this.registry.get(t.node.type) : undefined;
      c.style.cursor = t ? (t.detail === TIP || isTipPart(t.detail) ? "default" : def?.cursor?.(t) ?? "pointer") : this.text?.host.lineAt?.(this.pointer.x, this.pointer.y) ? "text" : "default";
      // Moving over a shown tip keeps it (it can be read and selected by eye without vanishing).
      if (this.tipShown) this.invalidate("paint");
      if (!sameTarget(t, this.hover)) { this.hover = t; this.invalidate("paint"); }
      else if (t?.detail !== undefined) this.invalidate("paint");
      // A finger doesn't hover (a tap's move would fire on-hover); a mouse or a pen does.
      this.mouseOver = e.pointerType !== "touch";
      if (this.mouseOver) this.hoverTo(t);
    };
    const onLeave = () => {
      if (this.dragging) return; // the pointer is captured; the drag ends on release
      released();
      this.pointer = null;
      if (this.hover || this.pressed) { this.hover = null; this.pressed = null; this.invalidate("paint"); }
      this.hoverTo(null);
      this.inspector.pointerLeave();
    };
    // Whether a press is what's focusing the canvas, so onFocus can tell it from Tab. A mouse focuses it at once, a
    // finger only after it lifts (the browser's click comes then), so a press counts until a moment after its release.
    let held = false, pressedAt = -Infinity;
    const pressing = () => held || this.clock.now() - pressedAt < PRESS_FOCUS_MS;
    const onDown = (e: PointerEvent) => {
      this.personActed();
      this.keyboardMode = false;
      held = true;
      // A press on a shown tip does nothing (the pointer may rest on it); elsewhere it unpins one.
      const at = local(e);
      if (this.tipShown && inRect(at, this.tipShown.rect)) { this.swallowRelease = true; this.pressed = null; return; }
      this.tipAtDown = this.tipPinned;
      if (this.tipPinned) { this.tipPinned = null; this.invalidate("paint"); }
      const p = local(e);
      if (this.inspector.inspecting) return;
      if (this.popup) {
        const a = this.popup.sheet ?? this.popup.area;
        if (!a || p.x < a.x || p.x > a.x + a.w || p.y < a.y || p.y > a.y + a.h) {
          // A press outside closes it and stops there: nothing underneath is pressed.
          this.swallowRelease = true;
          this.pressed = null;
          this.closePopup(true);
          return;
        }
      }
      const m = this.modal;
      // A popup inside the dialog (a select's list) may reach past it: a press in it is the popup's.
      if (m && !this.popup && !(this.toastAt?.undo && inRect(p, this.toastAt.undo)) && (p.x < m.x || p.x > m.x + m.w || p.y < m.y || p.y > m.y + m.h)) {
        // A press on the backdrop closes the overlay and stops there.
        this.swallowRelease = true;
        this.pressed = null;
        this.closeModal();
        return;
      }
      this.lastPressY = p.y;
      this.downAt = p;
      this.downTouch = e.pointerType === "touch";
      // On its way out, a sheet takes no more presses.
      if (this.sheetMove?.gone?.out) { this.swallowRelease = true; this.pressed = null; return; }
      this.pressed = this.targetAt(p.x, p.y);
      this.sheetMove = this.canPull(this.pressed) ? { from: p.y, dy: 0, active: false } : null;
      // Text under the pointer may become a selection if this turns into a drag; a plain click still presses.
      this.text?.host.pointerDown?.(p.x, p.y, {
        pointerType: e.pointerType,
        button: e.button,
        shiftKey: e.shiftKey,
        // Text with an action under it keeps the plain click; a tip alone isn't one.
        pressable: !!this.pressed && this.pressed.detail !== TIP && !isTipPart(this.pressed.detail),
        time: typeof performance !== "undefined" ? performance.now() : Date.now(),
      });
      // Pressing inside a popup leaves keyboard focus on its owner.
      if (this.pressed?.layer === "popup") { this.invalidate("paint"); return; }
      if (this.pressed) { this.focus = this.pressed; this.invalidate("paint"); }
      if (this.pressed && this.registry.get(this.pressed.node.type)?.drag && this.regionOf(this.pressed)?.drags !== false) {
        // Keep receiving moves when the pointer leaves the canvas mid-drag.
        try { c.setPointerCapture?.(e.pointerId); } catch { /* not capturable; moves outside are missed */ }
        this.dragging = this.pressed;
        this.dragTo("start", p.x, p.y);
      }
    };
    const released = () => { if (held) pressedAt = this.clock.now(); held = false; };
    const onUp = (e: PointerEvent) => {
      released();
      const p = local(e);
      // Letting go after selecting text is the end of the selection, not a click.
      if (this.text?.host.pointerUp?.()) { this.pressed = null; this.dragging = null; c.style.cursor = "text"; this.invalidate("paint"); return; }
      if (this.sheetMove && !this.sheetMove.gone) {
        const pulled = this.sheetMove.active;
        this.dropSheet();
        if (pulled) { this.pressed = null; return; }
      }
      if (this.swallowRelease) { this.swallowRelease = false; this.pressed = null; this.invalidate("paint"); return; }
      if (this.dragging) {
        this.pressed = null;
        // A part there only for its tip (a scrolling table's header that doesn't sort) still drags
        // the element; a press that didn't move shows its tip.
        const tap = isTipPart(this.dragging.detail) && this.downAt && Math.hypot(p.x - this.downAt.x, p.y - this.downAt.y) < TAP_SLOP ? this.dragging : null;
        this.dragTo("end", p.x, p.y);
        if (tap) this.activate(tap);
        c.style.cursor = "default";
        return;
      }
      if (this.inspector.inspecting) { this.inspector.select(p.x, p.y); return; }
      const t = this.targetAt(p.x, p.y);
      const was = this.pressed;
      this.pressed = null;
      if (t && sameTarget(t, was)) this.activate(t);
      this.invalidate("paint");
    };
    const onKey = (e: KeyboardEvent) => { held = false; pressedAt = -Infinity; this.onKeyDown(e); };
    const onFocus = (e: FocusEvent) => {
      // Focus that didn't come from a press came from the keyboard (Tab into the canvas).
      if (!pressing() && !this.returningFromEditor) this.keyboardMode = true;
      if (!this.focus) {
        // Shift+Tab from something after the interface comes in at its last element, Tab at its first.
        const list = this.focusables();
        const pick = !pressing() && cameFromAfter(c, e.relatedTarget, this.a11y) ? list[list.length - 1] : list[0];
        if (pick) this.focus = { node: pick.box.node, box: pick.box, detail: pick.detail };
      }
      // Tabbing onto the canvas when its first element is a field: start typing there.
      if (!pressing() && !this.returningFromEditor && !this.editing && this.focus && this.registry.get(this.focus.node.type)?.editor) {
        this.keyboardMode = true;
        this.beginEdit(this.focus);
      }
      // Tabbing in: move DOM focus onto that element's mirror node now, not on
      // the next frame, so assistive technology (and anything reading
      // document.activeElement) never sees the bare canvas in between. When
      // its node isn't in the mirror yet, the next frame moves it there.
      this.followFocusInMirror();
      this.invalidate("paint");
    };
    const onBlur = (e: FocusEvent) => {
      // Moving into the mirror (Tab, a screen reader) keeps the interface focused.
      if (this.a11y.owns?.(e.relatedTarget)) return;
      this.lostFocus();
    };
    // The browser took over the gesture (a scroll, say): finish the drag where it was.
    const onCancel = () => {
      released();
      if (this.sheetMove && !this.sheetMove.gone) this.dropSheet(true);
      this.pressed = null;
      if (this.dragging) this.dragTo("end", this.dragAt.x, this.dragAt.y, true);
    };

    const onWheel = (e: WheelEvent) => {
      const p = this.popup;
      const a = p?.area;
      const at = local(e);
      if (p) {
        // Keep popup wheel handling exclusive: nothing underneath should zoom.
        if (!a || at.x < a.x || at.x > a.x + a.w || at.y < a.y || at.y > a.y + a.h) return;
        e.preventDefault();
        this.registry.get(p.owner.node.type)?.popup?.wheel?.(this.popupContext(p.owner), e.deltaY);
        this.invalidate("paint");
        return;
      }
      if (this.inspector.inspecting) return;
      // WheelEvent deltaMode may be lines or pages rather than CSS pixels.
      const factor = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? this.metrics.height : 1;
      if (this.scrollAt(at.x, at.y, (e.deltaX || 0) * factor, e.deltaY * factor, { ctrlKey: !!e.ctrlKey, shiftKey: !!e.shiftKey })) {
        e.preventDefault();
        // What's under the pointer has moved: hover follows it once the frame is laid out.
        this.renderNow();
        this.hover = this.targetAt(at.x, at.y);
        this.hoverTo(this.hover);
        this.invalidate("paint");
      }
    };
    // Touch: one gesture, one axis, one owner. The first TOUCH_LOCK px of movement lock the axis;
    // the first move after that picks the owner, once: an element under the finger that can still
    // scroll that way (a sideways table, an inner scroll region not at its edge) takes the whole
    // gesture, otherwise the page does and nothing inside ever takes it back (a browser can't resume
    // its own scroll once a move was prevented, so switching mid-gesture would freeze the page).
    // At an edge, then, the page gets the next swipe. The press it started on never fires.
    let touch: { x: number; y: number; lastX: number; lastY: number; axis: "x" | "y" | null; owner: "inner" | "page" | null; claims: boolean } | null = null;
    const onTouchStart = (e: TouchEvent) => {
      const t = e.touches.length === 1 ? e.touches[0] : undefined;
      const sheet = this.sheet();
      if (!t || (this.popup && !sheet)) { touch = null; return; }
      const r = c.getBoundingClientRect();
      const x = t.clientX - r.left, y = t.clientY - r.top;
      if (sheet && this.canPull(this.targetAt(x, y))) {
        // A swipe on a sheet moves the sheet; the page behind stays where it is.
        touch = { x, y, lastX: x, lastY: y, axis: null, owner: null, claims: true };
        return;
      }
      // On a shape that's dragged up or down, the finger moves it, not the page (canvas touch-action is pan-y).
      const at = this.targetAt(x, y);
      touch = { x, y, lastX: x, lastY: y, axis: null, owner: null, claims: !!(at && this.regionOf(at)?.claimsSwipe) };
    };
    const onTouchMove = (e: TouchEvent) => {
      const t = e.touches.length === 1 ? e.touches[0] : undefined;
      if (touch?.claims && e.cancelable) { e.preventDefault(); return; }
      if (!touch || !t || touch.owner === "page") return;
      const r = c.getBoundingClientRect();
      const x = t.clientX - r.left, y = t.clientY - r.top;
      if (!touch.axis) {
        const dx = x - touch.x, dy = y - touch.y;
        if (Math.max(Math.abs(dx), Math.abs(dy)) < TOUCH_LOCK) return;
        touch.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      }
      if (this.dragging) {
        // Sideways, a drag the engine follows through pointer events (a table's rows) moves it.
        if (touch.axis === "x") return;
        // Up and down is decided here, page or inner, never by a pointer drag (which the browser
        // would cancel anyway): it steps aside and puts back what it moved.
        this.dragTo("end", touch.x, touch.y, true);
      }
      const dx = touch.axis === "x" ? touch.lastX - x : 0, dy = touch.axis === "y" ? touch.lastY - y : 0;
      touch.lastX = x; touch.lastY = y;
      const moved = (dx || dy) ? this.scrollAt(touch.x, touch.y, dx, dy, { ctrlKey: false, shiftKey: false, touch: true }) : false;
      if (!touch.owner) touch.owner = moved ? "inner" : "page";
      if (touch.owner !== "inner") return;
      // Ours for the rest of the gesture, at an edge too (the page can't take over mid-gesture).
      if (e.cancelable) e.preventDefault();
      // The finger is scrolling, not pressing: the release mustn't press what it started on.
      this.pressed = null;
      this.swallowRelease = true;
    };
    const onTouchEnd = () => { touch = null; };
    // The text layer takes touches over words (so a long press selects natively): scrolling elements
    // must still hear them, so the same handlers go on whatever surface the host gives.
    this.bindTouchSurface = (el) => {
      el.addEventListener("touchstart", onTouchStart as EventListener, { passive: true });
      el.addEventListener("touchmove", onTouchMove as EventListener, { passive: false });
      el.addEventListener("touchend", onTouchEnd as EventListener);
      this.cleanup.push(() => {
        el.removeEventListener("touchstart", onTouchStart as EventListener);
        el.removeEventListener("touchmove", onTouchMove as EventListener);
        el.removeEventListener("touchend", onTouchEnd as EventListener);
      });
    };
    c.addEventListener("touchstart", onTouchStart as EventListener, { passive: true });
    c.addEventListener("touchmove", onTouchMove as EventListener, { passive: false });
    c.addEventListener("touchend", onTouchEnd as EventListener);
    c.addEventListener("wheel", onWheel as EventListener, { passive: false });
    c.addEventListener("pointermove", onMove);
    c.addEventListener("pointerleave", onLeave);
    c.addEventListener("pointerdown", onDown);
    c.addEventListener("pointerup", onUp);
    c.addEventListener("pointercancel", onCancel);
    c.addEventListener("keydown", onKey);
    c.addEventListener("focus", onFocus);
    c.addEventListener("blur", onBlur as EventListener);
    this.cleanup.push(() => {
      c.removeEventListener("wheel", onWheel as EventListener);
      c.removeEventListener("touchstart", onTouchStart as EventListener);
      c.removeEventListener("touchmove", onTouchMove as EventListener);
      c.removeEventListener("touchend", onTouchEnd as EventListener);
      c.removeEventListener("pointermove", onMove);
      c.removeEventListener("pointerleave", onLeave);
      c.removeEventListener("pointerdown", onDown);
      c.removeEventListener("pointerup", onUp);
      c.removeEventListener("pointercancel", onCancel);
      c.removeEventListener("keydown", onKey);
      c.removeEventListener("focus", onFocus);
      c.removeEventListener("blur", onBlur as EventListener);
    });
  }

  private bindEnvironment(): void {
    if (typeof window === "undefined") return;
    // A message sits at the bottom of the visible area, which moves when the page scrolls.
    // A press anywhere on the page outside the canvas closes an open popup too.
    const onPagePress = (e: Event) => {
      // A press on the text layer is a press on the canvas it covers.
      const layer = this.text?.host.surface as Node | undefined;
      if (this.popup && e.target !== this.canvas && !(layer && layer.contains(e.target as Node))) this.closePopup(false);
    };
    document.addEventListener("pointerdown", onPagePress, true);
    this.cleanup.push(() => document.removeEventListener("pointerdown", onPagePress, true));
    const onScroll = () => {
      // Lines are kept for the part of the page near what's in sight; scrolling past it rebuilds the layer.
      if (this.text && this.textBuilt && !this.textInView()) this.scheduleText();
      if (this.toast) this.invalidate("paint");
      // An open popup is placed in the visible part of the canvas, which scrolling moves.
      if (this.popup || (this.modal && this.modalSheet)) this.invalidate("layout");
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    if (window.visualViewport && !this.opts.viewport) {
      const sharp = (this.sharp = new SharpView(this.canvas, () => ({ width: this.metrics.width, height: this.metrics.height, dpr: this.canvas.width / Math.max(1, this.metrics.width) }), () => this.invalidate("paint")));
      this.cleanup.push(() => sharp.destroy());
    }
    // The keyboard opening or closing under an open panel: it moves to stay in sight.
    const vv = window.visualViewport;
    const onRoom = () => { if (this.popup || this.modal) this.invalidate("layout"); };
    vv?.addEventListener("resize", onRoom);
    this.cleanup.push(() => vv?.removeEventListener("resize", onRoom));
    this.cleanup.push(() => window.removeEventListener("scroll", onScroll));
    // An entrance waits until its element is scrolled into sight: the page, or any scrolling box the canvas is in.
    const onSight = () => { if (this.waitingForSight || this.followsSight) this.invalidate("paint"); };
    // A window that grows taller (a host sizing its frame to the content) shows more without scrolling.
    document.addEventListener("scroll", onSight, { capture: true, passive: true });
    window.addEventListener("resize", onSight, { passive: true });
    this.cleanup.push(() => { document.removeEventListener("scroll", onSight, { capture: true }); window.removeEventListener("resize", onSight); });
    if (this.opts.width === undefined && this.canvas.parentElement && typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(() => {
        const w = this.canvas.parentElement?.clientWidth || 0;
        if (w && w !== this.width) this.invalidate("layout");
      });
      ro.observe(this.canvas.parentElement);
      this.cleanup.push(() => ro.disconnect());
    }
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const onScheme = () => { if ((this.opts.theme ?? "auto") === "auto") { this.theme = this.resolveTheme(); this.invalidate("layout"); } };
    mq.addEventListener("change", onScheme);
    // Turning a forced-colors mode on or off redraws in its colors, whatever the theme.
    const forced = matchMedia("(forced-colors: active)");
    const onForced = () => { this.theme = this.resolveTheme(); this.invalidate("layout"); };
    forced.addEventListener("change", onForced);
    this.cleanup.push(() => forced.removeEventListener("change", onForced));
    // Asking for less transparency (or no longer) redraws glass cards solid (or blurred) at once.
    const clear = matchMedia("(prefers-reduced-transparency: reduce)");
    this.transparencyQuery = clear;
    const onClear = () => this.invalidate("paint");
    clear.addEventListener("change", onClear);
    this.cleanup.push(() => clear.removeEventListener("change", onClear));
    const mo = new MutationObserver(onScheme);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class", "style"] });
    this.cleanup.push(() => { mq.removeEventListener("change", onScheme); mo.disconnect(); });
    if (document.fonts) {
      const onFonts = () => { this.measurer.invalidate(); this.invalidate("layout"); };
      document.fonts.addEventListener("loadingdone", onFonts);
      document.fonts.ready.then(onFonts).catch(() => {});
      this.cleanup.push(() => document.fonts.removeEventListener("loadingdone", onFonts));
    }
  }

  /** The spec's look line's choices, or null when it has none (or the host turned look lines off). */
  get look(): Look | null {
    return this.lookChoice;
  }

  /**
   * The look drawn with: the spec's, and in a chat (context "chat") the
   * compact scale unless the spec chose a density, and Hairline surfaces
   * whatever it chose. On a phone-width canvas, the theme's phone sizes.
   */
  private appliedLook(): AppliedLook | null {
    const look = this.lookChoice;
    const screen: Pick<AppliedLook, "screen"> = this.phone ? { screen: "phone" } : {};
    if (this.opts.context !== "chat") return look || this.phone ? { ...look, ...screen } : null;
    return { ...look, density: look?.density ?? CHAT_DENSITY, surface: "lines", ...screen };
  }

  private resolveTheme(): Theme {
    // The look over the host's theme, then (in a forced-colors mode) the person's colors over both.
    const chosen = applyLook(this.chosenTheme(), this.appliedLook());
    // In a forced-colors mode the person's own colors win over any theme.
    if (typeof matchMedia !== "undefined" && matchMedia("(forced-colors: active)").matches) {
      return forcedColorsTheme(chosen, (name) => this.systemColor(name));
    }
    return chosen;
  }

  private chosenTheme(): Theme {
    const t = this.opts.theme ?? "auto";
    if (t !== "auto") return t;
    if (typeof window === "undefined") return defaultTheme();
    const root = document.documentElement;
    const explicit = root.getAttribute("data-theme");
    const dark = explicit ? explicit === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    return themeFromCSS(this.canvas, defaultTheme(dark));
  }

  /** What a CSS system color (Canvas, CanvasText, Highlight) is right now, as the browser computes it. */
  private systemColor(name: string): string {
    const probe = document.createElement("span");
    probe.style.color = name;
    probe.style.display = "none";
    (this.canvas.parentElement ?? document.body).append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color || "CanvasText";
  }

  /** Make this instance available in the browser console as window[name]. */
  expose(name = "sayshape"): this {
    if (typeof window !== "undefined") (window as unknown as Record<string, unknown>)[name] = this;
    return this;
  }

  destroy(): void {
    this.destroyed = true;
    this.rules?.clear();
    this.rules = null;
    if (this.a11yTimer !== null) { this.clock.clearTimeout(this.a11yTimer); this.a11yTimer = null; }
    this.endEdit();
    this.popup = null;
    if (this.toastTimer !== null) clearTimeout(this.toastTimer);
    if (this.frame && typeof cancelAnimationFrame !== "undefined") cancelAnimationFrame(this.frame);
    this.cleanup.forEach((f) => f());
    if (this.textTimer !== null) { clearTimeout(this.textTimer); this.textTimer = null; }
    this.text?.collector.dispose();
    this.text?.host.destroy();
    this.text = null;
    this.a11y.destroy();
    this.glass.clear();
    this.events.clear();
  }

  /** Find nodes by type (handy in the console: sayshape.find("button")). */
  find(type: string): SayShapeNode[] {
    const out: SayShapeNode[] = [];
    const walk = (n: SayShapeNode) => { if (n.type === type) out.push(n); n.children.forEach(walk); };
    if (this.parsed) walk(this.parsed.root);
    return out;
  }
}

/** An element's own copy, for actions run from it (PressContext.run): its names, and where they live in state. */
interface OwnCopy {
  scope: Scope;
  locate?: Locate;
  functions?: ExpressionFunctions;
}

/**
 * Whether focus arrived on the canvas from an element after it in the page
 * (Shift+Tab back into the interface). Not from the interface's own mirror,
 * which sits right after the canvas.
 */
function cameFromAfter(canvas: HTMLCanvasElement, from: EventTarget | null, a11y: AccessibilityHost): boolean {
  if (typeof Node === "undefined" || !(from instanceof Node) || a11y.owns?.(from)) return false;
  return (canvas.compareDocumentPosition(from) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
}

/** Whether a hit region is the one a target refers to (same element, same part). */
/** A text box worked out where a field was laid out, moved and scaled to where it's drawn (inside a slide). */
function scaledEditor(spec: EditorSpec, t: ChildTransform): EditorSpec {
  return {
    ...spec,
    rect: applyTransform(spec.rect, t),
    font: spec.font.replace(/(\d+(?:\.\d+)?)px/, (_, n: string) => `${Number(n) * t.scale}px`),
    ...(spec.lineHeight !== undefined ? { lineHeight: spec.lineHeight * t.scale } : {}),
  };
}

function sameTarget(a: HitTarget | null, b: HitTarget | null): boolean {
  return a === b || (!!a && !!b && a.node.id === b.node.id && a.detail === b.detail);
}

function sameRegion(h: HitRegion, t: HitTarget): boolean {
  return h.box.node.id === t.node.id && h.detail === t.detail;
}

/** A staggering parent's children's turns: their role, when the first may start, and how many have started this frame. */
interface StaggerCue { role: EnterRole; base: number; slot: number }

/** Draw an entrance's pose: moved down by dy and scaled about the box's centre. */
function applyPose(g: CanvasRenderingContext2D, box: Box, pose: EnterPose): void {
  if (pose.dy) g.translate(0, pose.dy);
  if (pose.scale !== 1) {
    const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
    g.translate(cx, cy);
    g.scale(pose.scale, pose.scale);
    g.translate(-cx, -cy);
  }
}

/** What to do instead of removing an item an expression made (remove:t inside each over extend() or map()). */
const REMOVE_FROM_SOURCE = "Remove from the source list instead: loop over it (each items=tasks as=t, with if= to hide items) or over filter() or sort() of it, which keep items removable";

/** How often, at most, the mirror follows regions that move without layout (an animated scene's shapes). */
const REGION_REFRESH_MS = 250;

/** How long a notify: message stays up, and how long it takes to fade in or out. */
const TOAST_MS = 3000;
/** The longest a message stays up, however long it is. */
const TOAST_MAX_MS = 10_000;

/**
 * How long a message stays up: at least TOAST_MS, longer for longer text, so
 * there's time to read it (about 60 ms a character beyond a short message).
 */
export function toastMs(text: string): number {
  return Math.min(TOAST_MAX_MS, Math.max(TOAST_MS, 1500 + 60 * text.length));
}

/** The least height of a focusable region, in CSS pixels (WCAG 2.2 target size, 2.5.8). */
export const MIN_TARGET = 24;

/**
 * A region grown to at least MIN_TARGET tall around its middle, so a link or
 * a crumb on one line of text is easy to hit. Only height: a region narrower
 * than that is a sliver cut off by scrolling (a table's column at the edge),
 * and widening it would reach past its element.
 */
/** How far a press may move and still count as a tap, in CSS pixels. */
const TAP_SLOP = 4;
/** How far sideways a press goes before the ground under it takes it as a swipe. */
const GROUND_SLOP = 12;
/** How far a finger moves, in CSS px, before a swipe is locked to one axis. */
const TOUCH_LOCK = 6;
/** How long an opened list, menu, calendar or dialog takes to grow into place, in milliseconds. */
const PANEL_MS = 200;
/** A bottom sheet: how long it slides, its space from the screen's edges, the strip its grabber sits in, and the room left above it. */
const SHEET_MS = 280, SHEET_MARGIN = 8, SHEET_GRAB = 18, SHEET_ROOM = 72;
/** How far down, in pixels, letting go of a sheet closes it. */
const SHEET_CLOSE = 90;
/** The tallest frame taken to be all on the screen, in pixels. */
const MAX_FRAME_SHEET = 640;
/** A sheet's corners: rounder than a panel's, unless the look is sharp. */
const sheetRadius = (t: Theme): number => Math.max(t.radius.lg, Math.min(t.radius.lg * 1.4, 28));
/** How far the page is blurred behind an open dialog, and the tallest page it's done for, in CSS pixels. */
const PAGE_BLUR = 5, MAX_BLURRED_PAGE = 2400;
/** How long after a press is released the canvas getting focus still counts as that press, in milliseconds. */
const PRESS_FOCUS_MS = 500;
/** While rules are what changes the screen, the screen reader mirror is rebuilt at most this often. */
const RULE_A11Y_MS = 1000;

/** A part an element registers only for a child's tip (compare's row labels): "tip:<i>". */
function isTipPart(detail: unknown): boolean {
  return typeof detail === "string" && detail.startsWith("tip:");
}

function atLeastTarget(box: Box): Box {
  if (box.h >= MIN_TARGET) return box;
  return { ...box, y: box.y - (MIN_TARGET - box.h) / 2, h: MIN_TARGET };
}

/** A box grown around its middle until each side is at least reach (addHit's reach), or null when it already is. */
function reachOut(box: Box, reach: number): Box | null {
  const h = Math.max(box.h, reach), w = Math.max(box.w, reach);
  if (h === box.h && w === box.w) return null;
  return { ...box, x: box.x - (w - box.w) / 2, y: box.y - (h - box.h) / 2, w, h };
}

const rightOf = (r: Rect) => r.x + r.w, bottomOf = (r: Rect) => r.y + r.h;
const within = (a: Rect, b: Rect) => a.x >= b.x && a.y >= b.y && rightOf(a) <= rightOf(b) && bottomOf(a) <= bottomOf(b);
const meets = (a: Rect, b: Rect) => a.x < rightOf(b) && b.x < rightOf(a) && a.y < bottomOf(b) && b.y < bottomOf(a);

/**
 * Grown regions (those with a ring) give way to their neighbours. Each side
 * may reach as far as the middle of the gap to the nearest region that side,
 * so no grown region covers what another draws and two neighbours share a gap
 * evenly. Within that, the growth is shared between the two sides, and what
 * one side can't take (a button just under another) goes to the other, so a
 * control by itself still gets its full reach. Regions that hold the other's
 * drawn box (a pressable card round a button, a tip over its own element)
 * aren't neighbours, and drawn boxes that overlap can't be parted.
 */
function trimReach(hits: HitRegion[]): void {
  // As far as each region could reach, before any gives way: its whole growth on either side.
  const most = hits.map((h) => {
    const d = h.ring;
    if (!d) return h.box;
    const nx = h.box.w - d.w, ny = h.box.h - d.h;
    return { x: d.x - nx, y: d.y - ny, w: d.w + 2 * nx, h: d.h + 2 * ny };
  });
  const placed: Array<Box | null> = hits.map(() => null);
  for (let i = 0; i < hits.length; i++) {
    const a = hits[i]!, mine = a.ring;
    if (!mine) continue;
    const far = most[i]!;
    let top = far.y, left = far.x, bottom = bottomOf(far), right = rightOf(far);
    for (let j = 0; j < hits.length; j++) {
      if (j === i) continue;
      const n = hits[j]!, theirs = n.ring ?? n.box;
      if (within(mine, theirs) || within(theirs, mine) || meets(mine, theirs) || !meets(far, most[j]!)) continue;
      const below = theirs.y >= bottomOf(mine), above = bottomOf(theirs) <= mine.y;
      const after = theirs.x >= rightOf(mine), before = rightOf(theirs) <= mine.x;
      const gapY = below ? theirs.y - bottomOf(mine) : above ? mine.y - bottomOf(theirs) : -1;
      const gapX = after ? theirs.x - rightOf(mine) : before ? mine.x - rightOf(theirs) : -1;
      // Apart both ways (diagonal neighbours): part them along the wider gap, which leaves more.
      if (gapY >= gapX) {
        if (below) bottom = Math.min(bottom, bottomOf(mine) + gapY / 2);
        else top = Math.max(top, mine.y - gapY / 2);
      } else if (after) right = Math.min(right, rightOf(mine) + gapX / 2);
      else left = Math.max(left, mine.x - gapX / 2);
    }
    const [y, h] = share(mine.y, mine.h, a.box.h - mine.h, mine.y - top, bottom - bottomOf(mine));
    const [x, w] = share(mine.x, mine.w, a.box.w - mine.w, mine.x - left, right - rightOf(mine));
    if (x !== a.box.x || y !== a.box.y || w !== a.box.w || h !== a.box.h) placed[i] = { ...a.box, x, y, w, h };
  }
  placed.forEach((b, i) => { if (b) hits[i]!.box = b; });
}

/** Growth along one axis: half each side, what one side has no room for going to the other. */
function share(start: number, size: number, grow: number, roomBefore: number, roomAfter: number): [number, number] {
  const before = Math.min(roomBefore, Math.max(grow / 2, grow - roomAfter));
  const after = Math.min(roomAfter, grow - before);
  return [start - before, size + before + after];
}

const TOAST_FADE = 180;
/** A message with an Undo stays at least this long, and this long after it's pointed at. */
const UNDO_MS = 7000;
const UNDO_HOLD_MS = 2000;

/** The state name that holds the visible screen. */
export const SCREEN_KEY = "screen";

export { roundRectPath, continuousRectPath } from "./corners";

/** The overlap of two rectangles (empty, not negative, when they don't meet). */
function inRect(p: { x: number; y: number }, r: Rect): boolean {
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}

function intersectRect(a: Rect, b: Rect): Rect {
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
  return { x, y, w: Math.max(0, Math.min(a.x + a.w, b.x + b.w) - x), h: Math.max(0, Math.min(a.y + a.h, b.y + b.h) - y) };
}

/** The detail of the region an element with only a tip gets (see paintBox). */
export const TIP = "tip";
/** A tip's widest, its padding, and its gap from its element. */
const TIP_MAX_W = 280, TIP_PAD_X = 10, TIP_PAD_Y = 6, TIP_GAP = 6, TIP_MAX_LINES = 8;

/** Room kept between an overlay and the edges of what's in sight. */
const OVERLAY_MARGIN = 16;

function prefersReducedMotion(): boolean {
  return typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Whether two places in state overlap: the same name, and one path inside the other. */
function overlaps(a: Place, b: Place): boolean {
  if (a.key !== b.key) return false;
  const n = Math.min(a.steps.length, b.steps.length);
  for (let i = 0; i < n; i++) if (a.steps[i] !== b.steps[i]) return false;
  return true;
}
