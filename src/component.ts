/**
 * The component contract. Everything the engine knows about an element
 * (how it is described to models, how it measures, paints and responds)
 * lives in one ComponentDef, so adding a component never touches the engine.
 */
import { toNumber } from "./data";
import { bareExpression, evaluate, formatValue, interpolate, wholeExpression, type ExpressionFunctions, type Scope } from "./expr";
import { literal } from "./actions";
import { ENTER_ROLES } from "./motion";
import type { EditorSpec } from "./editor";
import type { ImageState } from "./images";
import type { Theme } from "./theme";
import type { TextMeasurer } from "./text";
import type { PopupSize, PopupState } from "./popup";
import type { SemanticsContext, SemanticsResult } from "./a11y/semantics";
import type { Box, HitTarget, SayShapeNode, Rect, Value } from "./types";
import type { Locate } from "./paths";

/**
 * `name` is a plain identifier (letters, digits, _), like a screen name that go: refers to.
 * `names` is one or more of them separated by commas, with no spaces: `y=revenue,last_year`.
 * `condition` and `expression` are read as an expression even without braces (`if=done`, `items=todos`).
 */
export type PropType = "number" | "string" | "boolean" | "enum" | "condition" | "expression" | "action" | "state" | "name" | "names";

export interface PropDef {
  type: PropType;
  description: string;
  values?: readonly string[];
  default?: Value;
  required?: boolean;
  /** A required prop that isn't needed when another prop has one of these values (chart's x= with kind=sankey). */
  unlessProp?: { name: string; values: readonly string[] };
  /** An enum of formats that also takes a currency's code, like format=EUR (src/currency.ts). */
  currency?: boolean;
  /**
   * An opt-in feature this prop belongs to. Without it on, the parser, the
   * guide and the docs act as if the prop weren't there (scene drag= needs behavior).
   */
  needs?: "behavior";
  /** Left out of the "Known props" a diagnostic lists: a model hears of it only from a host that asks (scale=, bars=). */
  optIn?: boolean;
  /**
   * Accepted and checked like any prop, but left out of the guide and docs for
   * this element: it's described once, in full, on another element (a scene's
   * shapes take group's z=, trail= and blur=), so the guide doesn't repeat it.
   */
  unlisted?: boolean;
}

/** A component's props as a host with these features on sees them. */
export function propsFor(props: Record<string, PropDef>, behavior: boolean): Record<string, PropDef> {
  if (behavior || !Object.values(props).some((d) => d.needs)) return props;
  return Object.fromEntries(Object.entries(props).filter(([, d]) => !d.needs));
}

export type Category = "layout" | "content" | "data" | "input" | "navigation" | "feedback";

/** Categories in the order docs list them. */
export const CATEGORIES: readonly Category[] = ["layout", "content", "data", "input", "navigation", "feedback"];

/**
 * An element that floats above the screen when open (dialog): it takes no
 * room where it's written; the engine lays it out on its own, centred in
 * what's in sight, paints it over everything with a backdrop, and while it's
 * open only it can be pressed or reached with Tab. Escape and a press on the
 * backdrop close it.
 */
export interface OverlayDef {
  /** Whether it's showing now (a dialog: when its bind= is true). */
  open(node: SayShapeNode, ctx: LayoutContext): boolean;
  /** How wide it is on a screen this wide. */
  width(node: SayShapeNode, screen: number, ctx: LayoutContext): number;
  /** Close it (Escape, a press on the backdrop): a dialog sets its bind= to false. */
  close(ctx: PressContext): void;
}

export interface LayoutContext {
  theme: Theme;
  measure: TextMeasurer;
  scope: Scope;
  /** Overlay elements met while laying out, in spec order (they take no room where they're written). */
  overlays?: SayShapeNode[];
  props(node: SayShapeNode): PropReader;
  /** Lay out a child at a position with an available width; returns its box. */
  layout(node: SayShapeNode, x: number, y: number, width: number): Box;
  /**
   * The width the whole screen is laid out at, for choices that depend on the device rather than
   * on an element's own space (a button takes the full width on a phone, not in any narrow slot).
   */
  screenWidth(): number;
  /** Children to lay out: those whose `if` passes, with every `each` replaced by its copies. */
  visibleChildren(node: SayShapeNode): SayShapeNode[];
  /** The narrowest width a node works at: its component's minWidth, or for containers their widest child plus padding. */
  minWidth(node: SayShapeNode): number;
  /** Its component's naturalWidth, or undefined for an element that fills its share. */
  naturalWidth(node: SayShapeNode): number | undefined;
  /** Move a box and its whole subtree. */
  shift(box: Box, dx: number, dy: number): void;
  /** Today's date as YYYY-MM-DD (the engine's today option, or the device's local day). */
  today(): string;
  /**
   * Report a problem in the data a model can fix (not a list, a missing
   * field). The engine shows each message once per spec, not every frame.
   */
  warn?(message: string): void;
  /**
   * Report something wrong with the data an element shows (a chart with no
   * numbers to draw, values a total couldn't read), as a warning on that
   * element's line among the screen's diagnostics. The screen still draws.
   */
  dataWarning?(node: SayShapeNode, message: string): void;
  /**
   * Whether this element reads data the host is still loading (SayShape.setLoading).
   * Lay it out at its usual size, without warning about the missing data:
   * paintLoading draws a placeholder there until the data arrives.
   */
  isLoading?(node: SayShapeNode): boolean;
  /**
   * This element's view state (which branches of a tree are open), for an
   * element whose size depends on it. It's plain numbers the engine keeps by
   * element id, so layout stays headless. Change it in press or key, then
   * call ctx.relayout(). Missing in contexts with no engine (pure layout).
   */
  view?(node: SayShapeNode): ElementView;
  /**
   * A number on its way to a new target, for a size that changes smoothly (an
   * accordion opening): lays out again on each frame until it's there. At the
   * target at once when nothing animates, and missing with no engine.
   */
  tween?(node: SayShapeNode, key: string, target: number, duration?: number): number;
  /**
   * Whether a chart laid out here offers people its change-shape button: the
   * engine's changeChartShape option is on, no spec is streaming in, and it
   * isn't inside an element that draws its children scaled (a slide).
   */
  changeChartShape?(): boolean;
  /**
   * Laying out a saved picture (SayShape.picture()): show everything there is,
   * with no controls, like a long table's every row rather than Show all.
   */
  picture?: boolean;
  /**
   * Whether a list's record is left out for a "what if" (a chart block's Take
   * out; Store.leaveOut). Expressions already read lists without it; an element
   * that shows every row of a list (a table, through actualScope) marks it with this.
   */
  isLeftOut?(row: Value): boolean;
  /**
   * Whether this element is the spec's only top-level card and the host asked
   * for it bare (the engine's bareRootCard option): no frame and no padding.
   */
  bare?(node: SayShapeNode): boolean;
  /**
   * The elements laying out this one, innermost first: its parent, then the
   * parent's parent, up to the screen. Only for the element being laid out
   * now (empty for any other). For choices that depend on where an element
   * sits, like a segmented control showing its label among form fields.
   */
  ancestors?(node: SayShapeNode): readonly SayShapeNode[];
  /**
   * The expression a derived name is worked out from (derive top={take(sales, 5)}
   * gives "take(sales, 5)"), or undefined for any other name. For an element
   * that depends on where its data comes from, like a table showing one page
   * of a longer list.
   */
  derivation?(name: string): string | undefined;
}

/**
 * View state the engine keeps for one element between frames, such as how far
 * a wide table is scrolled. It is never app state: specs can't read or write
 * it, and it isn't sent to the host. It is kept by the element's id, so it
 * survives relayouts, each copies and a spec streaming in, and it is cleared
 * when state is reset.
 */
export type ElementView = Record<string, number>;

export interface PaintContext {
  g: CanvasRenderingContext2D;
  theme: Theme;
  scope: Scope;
  now: number;
  props(node: SayShapeNode): PropReader;
  font(weight: number | string, size: number): string;
  roundRect(x: number, y: number, w: number, h: number, r: number): void;
  /**
   * Register a region the pointer and keyboard can target. To make a part of
   * an element pressable on its own (a star, a page number), pass a box
   * covering just that part, with the element's node, and a `detail` naming it.
   * Each part is then a separate Tab stop, and press() sees the detail.
   *
   * `reach` is the least height (and width) a finger should have to press it,
   * like ICON_TAP: draw small, hit big. Pass it always; the engine decides. On a
   * canvas narrower than PHONE_WIDTH it grows the region around its middle to
   * reach, trimmed where it would cover a neighbour's drawn box, while the focus
   * ring and handlers keep the box as drawn. Wider, the region is the box.
   *
   * `ground` is for the area under everything on a page people swipe through (a
   * deck's slide): a sideways swipe that starts on an element over it, one with
   * no drag of its own, reaches it, and after a press on it keys go to it,
   * though it's no Tab stop.
   */
  addHit(box: Box, opts?: { detail?: unknown; focusable?: boolean; drags?: boolean; claimsSwipe?: boolean; ground?: boolean; reach?: number; ringRadius?: number }): void;
  hover: HitTarget | null;
  /** Pointer position in canvas CSS pixels, or null when outside. */
  pointer: { x: number; y: number } | null;
  focus: HitTarget | null;
  pressed: HitTarget | null;
  /** Pass `detail` to ask about one part of an element (the one given to addHit). */
  isHovered(node: SayShapeNode, detail?: unknown): boolean;
  /** True only while the keyboard is in use, when a focus style should show. */
  isFocused(node: SayShapeNode, detail?: unknown): boolean;
  isPressed(node: SayShapeNode, detail?: unknown): boolean;
  /** Whether a real text box is over this element right now; it then draws the text, so don't. */
  isEditing(node: SayShapeNode): boolean;
  /** Whether this element's popup is open (to draw it as open). */
  isPopupOpen(node: SayShapeNode): boolean;
  /** Today's date as YYYY-MM-DD. */
  today(): string;
  /** False when animation is off (option or reduced motion): draw a still frame. */
  motion: boolean;
  /** Experimental behavior is on (the engine's behavior option): a scene's drag= works. */
  behavior?: boolean;
  /** Fade-in opacity for a node that just appeared (0..1). */
  appear(node: SayShapeNode): number;
  /**
   * Draw what's already painted behind this box, blurred by `blur` CSS px and
   * clipped to `path` (traced in the current space): a glass surface. Returns
   * false, drawing nothing, where blur isn't available (no canvas filter, a
   * recording canvas); draw a stronger tint instead then. Kept between frames
   * while nothing behind can have changed. Missing in contexts with no engine.
   */
  backdrop?(box: Box, path: () => void, blur: number): boolean;
  /** The person prefers less transparency (prefers-reduced-transparency, or the engine's option): glass is drawn solid. */
  reducedTransparency?: boolean;
  /** Ask for another frame (for animation). */
  requestFrame(): void;
  /**
   * Interpolate a scalar as its target changes, on the shared render clock.
   * On first paint or with reduced motion it returns the target immediately.
   */
  tween(node: SayShapeNode, key: string, target: number, duration?: number): number;
  /**
   * 0..1, eased: how far a long-running motion of this element has got (a
   * slow zoom on an image), `ms` after it started. It starts at the first call
   * made while the box is in sight, so call it only once there is something to
   * move (the image has loaded). Kept by the element's id and `key`, so it
   * carries on across re-parses and streamed lines instead of restarting, and
   * plays once. Asks for frames itself while running, none once done or while
   * out of sight. With motion off (animate: false, reduced motion, picture())
   * it is 1 at once: check ctx.motion to rest somewhere else.
   */
  progress(box: Box, key: string, ms: number, ease?: "out" | "inOut" | "linear"): number;
  /**
   * The part of the canvas people can see, top to bottom in canvas CSS px (the page's visible area,
   * within any scrolling element around this one; -Infinity/Infinity where unknown, as in Node).
   * Calling it means the paint follows it: scrolling repaints. For things that stick in view, like a
   * tall table's header. Optional: contexts with no engine have none.
   */
  sight?(): { top: number; bottom: number };
  /** Whether this element reads data that's still loading; paintLoading is drawing it. */
  isLoading(node: SayShapeNode): boolean;
  /**
   * 0..1: how far this element has drawn in since its data arrived (bars
   * growing, a line running). 1 when nothing is animating or motion is off.
   * Asks for the next frame itself while below 1.
   */
  reveal(node: SayShapeNode): number;
  /**
   * An image by its spec src: loading, ready (with the image), error, or
   * blocked by the image policy. The engine repaints when a load settles.
   */
  image(src: string): ImageState;
  /** This element's view state (a scroll offset). Paint may correct it, e.g. to keep the focused part in view. */
  view(node: SayShapeNode): ElementView;
}

export interface PressContext {
  target: HitTarget;
  scope: Scope;
  props(node: SayShapeNode): PropReader;
  /**
   * Write a value to a state name or path, as seen from the pressed element:
   * pass its bind= as written (count, or t.done inside each).
   */
  set(path: string, value: Value, own?: { scope: Scope; locate?: Locate }): void;
  /**
   * Run an action string such as "inc:count;emit:saved". An element that
   * draws its own copies (a scene's each) passes the scope the pressed copy
   * was drawn with, so the actions see its item (state is read after it),
   * and where its names live in state, so writes reach the item (m.on),
   * and the extra functions its lines may call (a scene's).
   */
  run(actions: string, own?: { scope: Scope; locate?: Locate; functions?: ExpressionFunctions }): void;
  /**
   * Run actions as if pressed on another element, one this element draws itself (a menu's
   * menu-item): its names and writes are seen from that element's own line, inside each too.
   */
  runAs?(node: SayShapeNode, actions: string): void;
  /** Open this element's popup (its ComponentDef.popup), with its starting transient state. */
  openPopup(state: PopupState): void;
  /** Whether this element's popup is open. */
  popupOpen: boolean;
  /** Today's date as YYYY-MM-DD. */
  today(): string;
  /** An element's view state (a scroll offset); see ElementView. */
  view(node: SayShapeNode): ElementView;
  /** Whether a list item or record is in state (found by identity, as bind= inside each finds it), so it can be written. */
  inState?(value: Value): boolean;
  /** Tell the spec's author about a problem in the spec or its data (shown once, as a warning). */
  warn?(message: string): void;
  /** Lay the screen out again: after changing view state that layout reads (a tree branch opened). */
  relayout?(): void;
  /** Move keyboard focus to another part of this element (the row below in a tree), by the detail it was painted with. */
  focusPart?(detail: unknown): void;
  /**
   * Leave a row of a list in state out of the whole screen, as a "what if": everything that reads the list
   * works as if it weren't there, while the list keeps it (Store.leaveOut). name is what the line at the top calls it.
   */
  leaveOut?(list: string, row: Value, name: string): void;
  /** Put every row left out back. */
  putBack?(): void;
  /**
   * Check the form around this element (its nearest card, else the screen): every shown field
   * with ComponentDef.validate says what's wrong with it, the first wrong one takes focus and
   * is announced. True when nothing is wrong. (A button with validate=true.)
   */
  validate?(): boolean;
}

/** Pressing or typing in an open popup. ctx.target.node is the popup's owner. */
export interface PopupContext extends PressContext {
  /** The popup's transient state (highlight, scroll): change it freely. Never app state. */
  popup: PopupState;
  /** Where the popup is drawn now, or null before it's first placed. */
  area: Rect | null;
  /** Close the popup; keyboard focus goes back to its owner unless restoreFocus is false. */
  close(restoreFocus?: boolean): void;
}

/** A panel an element opens above the rest of the screen; see src/popup.ts. */
export interface PopupDef {
  /** The size it wants, from the owner's box. null closes it (nothing to show any more). */
  measure(owner: Box, ctx: LayoutContext, state: PopupState): PopupSize | null;
  /** Draw inside area (already clipped, on a surface panel), registering hit regions with ctx.addHit. */
  paint(owner: Box, area: Rect, ctx: PaintContext, state: PopupState): void;
  /** One of its hit regions was pressed (ctx.target.detail says which). */
  press(ctx: PopupContext): void;
  /** A key while it's open, other than Escape and Tab (which close it). Return true if handled. */
  key(ctx: PopupContext, key: string): boolean;
  /** The wheel turned over it, by dy pixels. */
  wheel?(ctx: PopupContext, dy: number): void;
  /** A screen reader moved onto one of its regions (by its detail): highlight it, so Enter chooses it. */
  point?(ctx: PopupContext, detail: unknown): void;
}

export interface DragContext extends PressContext {
  /** Pointer position in canvas CSS pixels. */
  x: number;
  y: number;
  /** start on press, move while held, end on release (or when the browser cancels). */
  phase: "start" | "move" | "end";
  /** Whether it's a finger, which never hovers. */
  touch?: boolean;
  /** On the end phase: the browser took the gesture over (a page scroll), so it wasn't a release. Put things back. */
  cancelled?: boolean;
}

/** A wheel movement over a component, in canvas CSS pixels. Return true when consumed. */
export interface WheelContext extends PressContext {
  x: number;
  y: number;
  deltaY: number;
  /** Sideways movement: a trackpad swipe or a tilting wheel. */
  deltaX: number;
  ctrlKey: boolean;
  /** Shift held: many mice scroll sideways with Shift and the wheel. */
  shiftKey: boolean;
  /**
   * A finger swipe on a touch screen, already locked to one axis by the engine (the other
   * delta is 0). Scroll only by it; never zoom or do anything else, or the page can't scroll.
   */
  touch?: boolean;
}

/** One entry in the guide's "pick by what you're showing" list (see ComponentDef.picks). */
export interface ElementPick {
  /** The kind of answer, in a few plain words: "a ranking or a top 10 with long names". */
  for: string;
  /** How to start writing it: the element's type and the props that make it this pick. */
  write: string;
}

/** How a ComponentDef.childTransform maps its children's layout to the screen: screen = point * scale + (dx, dy). */
export interface ChildTransform {
  scale: number;
  dx: number;
  dy: number;
}

export interface ComponentDef {
  type: string;
  category: Category;
  /** One or two sentences. Shown in docs and in the model prompt. */
  description: string;
  /** The positional quoted text, if this component takes one. */
  text?: {
    description: string;
    required?: boolean;
    /** The text is code, full of braces of its own: the parser doesn't report {…} in it that isn't an expression (the element shows it as written). */
    code?: boolean;
  };
  /** How the line is written, for the guide, when its props are unlisted because they aren't written as name=value (a scene's let a={…}). */
  usage?: string;
  props: Record<string, PropDef>;
  /** Which child types are allowed. Omit for leaf components. */
  children?: "any" | readonly string[];
  /**
   * What this element gives the expressions on the lines inside it, beyond
   * state: extra names it fills in (a scene's t), extra functions (a scene's
   * math), or, with anyNames, names it fills in itself when it draws (the
   * params a drawing is used with), so the parser doesn't warn that nothing
   * defines them. Only lines inside the element see these; the element
   * evaluates those lines itself, with the same functions. renames swaps an
   * element written inside it for another, silently: a scene reads icon as
   * its own glyph, since the main icon element is laid out, not drawn.
   */
  provides?: {
    names?: readonly string[]; anyNames?: boolean; functions?: ExpressionFunctions; renames?: Readonly<Record<string, string>>;
    /** The element's own props that it evaluates with these too (a scene's shake= reads t and ease). */
    ownProps?: readonly string[];
  };
  /** Restrict where this component may appear. */
  parents?: readonly string[];
  /** A short spec snippet for docs and the model prompt. */
  example?: string;
  /**
   * What this element is the right choice for, as short pairs: the kind of
   * answer ("several KPIs against their targets") and how to start writing it
   * ("chart kind=bullet target=goal"). The model guide and the MCP quick start
   * list every pick before a model reads any element's docs, so it chooses
   * the specific element rather than building a lookalike from stats,
   * progress bars or text. Only for answers a model might build some other
   * way; write starts with the element's type and uses real props.
   */
  picks?: readonly ElementPick[];
  /**
   * Checks that need several props together (a pie given more than one field),
   * run by the parser after each prop is checked on its own. Gets the props as
   * written; returns warnings that say how to fix the line. Never throws.
   */
  check?(props: Readonly<Record<string, string>>, text?: string): string[];
  /**
   * Why a line can't be drawn at all (a control screen readers couldn't name),
   * or undefined. The parser skips the line and anything under it with this
   * error. Gets the props as written. Never throws.
   */
  unusable?(props: Readonly<Record<string, string>>, text?: string): string | undefined;
  /**
   * A form field's check, for a button with validate=true: show what's wrong with the field now,
   * as if it had been used and left, by writing its view state (what its layout reads), and
   * return the problem in plain words, or "" when there's none.
   */
  validate?(p: PropReader, view: ElementView): string;
  /** A tip the element shows without tip= (an icon-only button's label=); "" for none. */
  ownTip?(p: PropReader): string;

  /** Set box.h (and box.children for containers). box.x/y/w are given. */
  layout(box: Box, ctx: LayoutContext): void;
  /**
   * The narrowest width this element works at, in pixels. A row moves its
   * children onto more lines when they can't all get this much. Leave it out
   * for elements that fit any width (text that wraps); containers default to
   * their widest child plus their padding.
   */
  minWidth?(node: SayShapeNode, ctx: LayoutContext): number;
  /**
   * How wide it is with all the room it wants, in pixels: a line of text unwrapped, a stepper
   * and its label. A row with justify=start, center or end gives it no more, so it sits beside
   * its neighbours instead of spreading them apart; with between, so does its last child. Leave it out for elements that fill their share.
   */
  naturalWidth?(node: SayShapeNode, ctx: LayoutContext): number;
  /** Paint before children. */
  paint?(box: Box, ctx: PaintContext): void;
  /** Paint after children (overlays...). */
  paintOver?(box: Box, ctx: PaintContext): void;
  /**
   * The color this element paints under its children, when it isn't the theme's raised (a
   * tinted card). Children are then painted with it as their raised, so what they fill in
   * raised to blend in (a table's background, a donut's gaps) matches what they sit on.
   */
  surface?(box: Box, ctx: PaintContext): string | undefined;
  /**
   * For an element that scrolls its children (scroll): the part of the
   * screen they show through, or null when everything fits. The engine clips
   * their drawing to it, and the pointer reaches only what's inside it.
   */
  clipChildren?(box: Box): Rect | null;
  /**
   * For an element that shows one of its children at a time (tabs): which one,
   * and its place among them. When it changes, the engine eases the new one in.
   */
  showing?(box: Box): { id: string; index: number } | null;
  /**
   * For an element that lays its children out at a size
   * of its own and draws them scaled to fit its box. Maps a point where the
   * children were laid out to the screen: screen = point * scale + (dx, dy).
   * The engine paints the children through it, maps their hit regions, focus
   * ring, screen reader rects and the inspector's boxes to the screen, and
   * hands press, drag, wheel and hitTest handlers their own laid-out box and
   * the pointer in the same space. Null or missing: drawn as laid out.
   */
  childTransform?(box: Box): ChildTransform | null;
  /**
   * The theme this element and everything inside it
   * is laid out and painted with, made from the screen's theme (a slide's
   * larger type and spacing). Return the same theme to change nothing.
   */
  theme?(theme: Theme, node: SayShapeNode): Theme;
  /**
   * Props (and "children") this element accepts but the model guide and the
   * docs the model reads leave out until a guide asks for them, the way
   * MOTION_PROPS are: the parser takes them either way, and the default guide
   * stays as it was (image's shape=, zoom= and the elements laid over it,
   * GuideOptions.pictures).
   */
  quiet?: readonly string[];
  /** Left out of the guide unless a host asks for it (qr, with GuideOptions.design). Specs can use it either way. */
  optIn?: boolean;
  /**
   * Drawn by its parent, with no box of its own (a table-column, a detail row, a menu-item): the
   * parser warns that tip= on it isn't shown.
   */
  drawnByParent?: boolean;
  /**
   * Has no box of its own: its parent draws it or reads it as data (a table-column, a detail row,
   * a chart layer). Unlike drawnByParent, tip= may still show (through the parent's partTip); the
   * parser warns only that enter= and stagger= on it don't play. Implied by drawnByParent.
   */
  noBox?: boolean;
  /**
   * For an element that draws its children's labels itself (compare's rows, details' rows, a
   * table's column headers): the child whose tip= a part shows, by the detail the part was
   * painted with. The element registers a region for each such part, so the pointer, Tab and a
   * tap reach it. A part whose detail starts with "tip:" is there only for its tip: pressing it
   * shows the tip (and again hides it). Other parts (a sortable header) press as usual and show
   * the tip on hover and focus.
   */
  partTip?(box: Box, detail: unknown): SayShapeNode | undefined;
  /** Floats above the screen when open, as a modal (see OverlayDef). */
  overlay?: OverlayDef;
  /**
   * For an element that clips its children: scroll so `rect` (a child the
   * keyboard just moved to) is in sight, by changing its view state.
   * Returns true when it moved (the engine lays out again).
   */
  revealChild?(box: Box, view: ElementView, rect: Rect): boolean;
  /**
   * Paint a placeholder shaped like this element while the data it reads is
   * loading (ctx.isLoading), instead of paint. Use paintGhost from src/ghost.ts.
   * Elements without it are drawn as a plain shimmering block when they have
   * no children, and normally otherwise.
   */
  paintLoading?(box: Box, ctx: PaintContext): void;
  /**
   * Refine a hit inside a registered region. Return null to fall through to
   * the regions painted before it. detail is the one given to addHit for
   * this region, so an element with many parts can test the part exactly.
   */
  hitTest?(box: Box, x: number, y: number, detail?: unknown): { detail?: unknown } | null;
  /** Default: run the `on` prop. */
  press?(ctx: PressContext): void;
  /**
   * Follow the pointer while it's held down on this element (a slider's
   * thumb). An element with drag isn't pressed on release: drag gets an end
   * phase instead. Return true to request layout recalculation.
   */
  drag?(ctx: DragContext): void | boolean;
  /** Wheel handler for Canvas-native views that scroll or zoom. Return true to prevent page scrolling. */
  wheel?(ctx: WheelContext): boolean;
  /**
   * A key pressed while this element has focus, other than Tab. Return true
   * if it was handled. Enter and Space still press the element when not handled.
   */
  key?(ctx: PressContext, key: string): boolean;
  /**
   * The mouse moved onto, between or off this element's parts (never a finger:
   * touch doesn't hover). from and to are the parts' details as given to
   * addHit, undefined being off the element; ctx.target is the element. Moving
   * from one element to another calls the first with (from, undefined), then
   * the second with (undefined, to). A part that stops being drawn under a
   * resting pointer counts as left.
   */
  hover?(ctx: PressContext, from: unknown, to: unknown): void;
  /**
   * Whether an element is shown, beyond its `if=` prop. Hidden elements aren't
   * laid out or painted (only the active screen is, for example).
   */
  visible?(node: SayShapeNode, scope: Scope): boolean;
  /** Keyboard activation; default is the same as press. */
  cursor?(target: HitTarget): string;
  /**
   * For elements people type into: where the text sits and how it looks.
   * Pressing or tabbing to the element then places a real text box over it
   * (see src/editor.ts), and each change is written to its bind=.
   */
  editor?(box: Box, props: PropReader, theme: Theme): EditorSpec;
  /**
   * For elements that scroll sideways (a wide table): the width, in pixels,
   * this element would need to show everything without scrolling. picture()
   * widens the screen it saves until no element needs more, so a saved image
   * shows every column. Leave it out when the element never scrolls.
   */
  fullWidth?(box: Box): number;
  /** A panel this element opens over the screen, like a select's options. Open it with ctx.openPopup in press or key. */
  popup?: PopupDef;
  /**
   * What this element is to a screen reader: a role, a name and a state
   * (src/a11y/semantics.ts). Return null when it's only layout or
   * decoration (its children stand in its place), or false to hide it and
   * everything inside it. Elements with pressable parts list them in
   * `parts`, matched to the hit regions they paint by `detail`. Without
   * this, an element is a button for each region it paints, text for its
   * quoted text, or nothing.
   */
  semantics?(box: Box, ctx: SemanticsContext): SemanticsResult;
}

/** Props every component accepts. */
export const COMMON_PROPS: Record<string, PropDef> = {
  if: { type: "condition", description: "Show only when this expression is true, e.g. if=done or if={count>0}." },
  tip: { type: "string", description: "A short explanation shown on hover, keyboard focus or a tap, e.g. tip=\"Orders not yet shipped\": for a term or a number some people won't know, instead of more words on screen. It makes the element a Tab stop if it isn't one." },
};

/**
 * Entrance motion, accepted on every element that has a box of its own
 * (src/motion.ts). Kept apart from COMMON_PROPS so the model guide, the docs
 * and the "Known props" list stay as they were unless a guide asks for
 * motion (GuideOptions.motion). Motion only changes how a frame is painted,
 * never where anything is laid out.
 */
export const MOTION_PROPS: Record<string, PropDef> = {
  enter: { type: "enum", values: ENTER_ROLES, description: "How the element comes in the first time it's drawn in sight: fade, rise (fades in moving up a little) or scale (fades in growing from a little smaller). An element further down plays it when it's scrolled to. The app sets the timing; with reduced motion it's simply there." },
  stagger: { type: "boolean", default: false, description: "On an element with children: they come in one after another instead of all at once, each with its own enter= or else this element's (fade when neither)." },
};

/**
 * What an image can be besides a picture (src/scrim.ts, media.ts), left out of
 * the guide unless it asks for pictures (ComponentDef.quiet). Painting only:
 * neither changes where anything is laid out.
 */
export const PICTURE_SHAPES = ["rounded", "square", "circle"] as const;
export const PICTURE_PROPS: Record<string, PropDef> = {
  shape: { type: "enum", values: PICTURE_SHAPES, default: "rounded", description: "The picture's outline: rounded (default), square, or circle (fully rounded; use ratio=1:1 for a round avatar)." },
  zoom: { type: "enum", values: ["none", "slow"], default: "none", description: "slow: the picture drifts slowly closer, once, when it comes into sight. The app sets the timing; with reduced motion it stays still." },
};

/** A prop every element takes: COMMON_PROPS, then MOTION_PROPS. */
export function universalProp(name: string): PropDef | undefined {
  return COMMON_PROPS[name] ?? MOTION_PROPS[name];
}

/**
 * Reads a node's raw prop strings as typed values, evaluating `{expressions}`
 * and interpolating text against current state.
 */
export class PropReader {
  /** scope: the names this element's expressions read, as they read them (for tracing where its data comes from). */
  constructor(private node: SayShapeNode, readonly scope: Scope) {}

  has(name: string): boolean {
    return name in this.node.props;
  }

  raw(name: string): string | undefined {
    return this.node.props[name];
  }

  value(name: string): Value | undefined {
    const raw = this.node.props[name];
    if (raw === undefined) return undefined;
    const whole = wholeExpression(raw);
    if (whole !== null) {
      const r = evaluate(whole, this.scope);
      return r.ok ? r.value : undefined;
    }
    // Text with {expressions} in it, like value="{done} of {total}".
    if (raw.includes("{")) return interpolate(raw, this.scope);
    // A quoted value is text: radio value="56" sets "56", which {q == '56'} then matches.
    return this.node.quoted?.includes(name) ? raw : literal(raw);
  }

  num(name: string, fallback: number): number {
    const raw = this.node.props[name];
    // A bare name (pages=pages) reads that value, like an expression prop does.
    if (raw !== undefined && !this.node.quoted?.includes(name) && /^[A-Za-z_]\w*(\.[A-Za-z_]\w*)*$/.test(raw) && raw !== "true" && raw !== "false" && raw !== "null") {
      const r = evaluate(raw, this.scope);
      const n = r.ok ? toNumber(r.value) : NaN;
      return isFinite(n) ? n : fallback;
    }
    const v = this.value(name);
    const n = typeof v === "number" || typeof v === "string" ? toNumber(v) : NaN;
    return isFinite(n) ? n : fallback;
  }

  str(name: string, fallback = ""): string {
    const raw = this.node.props[name];
    if (raw === undefined) return fallback;
    if (wholeExpression(raw) !== null) {
      const v = this.value(name);
      return v === undefined || v === null ? fallback : formatValue(v);
    }
    return interpolate(raw, this.scope);
  }

  bool(name: string, fallback = false): boolean {
    const v = this.value(name);
    if (v === undefined) return fallback;
    // Quoted values stay text, so wrap="false" arrives as the text "false".
    if (typeof v === "string") return !["", "false", "0", "null"].includes(v.trim());
    return !!v;
  }

  /**
   * Read an expression prop, with or without braces (`items=sales` or
   * `items={filter(sales, 'open')}`), as each does. Undefined when missing or
   * when it can't be evaluated.
   */
  expr(name: string): Value | undefined {
    const raw = this.node.props[name];
    if (raw === undefined) return undefined;
    const r = evaluate(bareExpression(raw), this.scope);
    return r.ok ? r.value : undefined;
  }

  /** Why an expression prop can't be worked out (its error), or undefined when it can or is missing. */
  exprError(name: string): string | undefined {
    const raw = this.node.props[name];
    if (raw === undefined) return undefined;
    const r = evaluate(bareExpression(raw), this.scope);
    return r.ok ? undefined : r.error;
  }

  /** Read a condition prop (`disabled=done` or `disabled={count>3}`) as a boolean. */
  cond(name: string, fallback = false): boolean {
    const raw = this.node.props[name];
    if (raw === undefined) return fallback;
    const r = evaluate(bareExpression(raw), this.scope);
    return r.ok ? !!r.value : fallback;
  }

  oneOf<T extends string>(name: string, values: readonly T[], fallback: T): T {
    const v = this.str(name, fallback);
    return (values as readonly string[]).includes(v) ? (v as T) : fallback;
  }

  /**
   * The current value of a state name or path prop such as bind= (count, or
   * t.done inside each), or undefined when it isn't set.
   */
  bound(name = "bind"): Value | undefined {
    const raw = this.node.props[name];
    if (raw === undefined) return undefined;
    const r = evaluate(raw, this.scope);
    return r.ok ? r.value : undefined;
  }

  /** The positional text, with `{expressions}` filled in. */
  text(fallback = ""): string {
    return this.node.text === undefined ? fallback : interpolate(this.node.text, this.scope);
  }

  /** The positional text as written in the spec, `{expressions}` and all (rich text reads its markers from it). */
  template(): string {
    return this.node.text ?? "";
  }

  /** Words written with `{expressions}`, filled in from this element's scope. */
  fill(template: string): string {
    return interpolate(template, this.scope);
  }
}
