/** A value that can live in SayShape state or result from an expression. */
export type Value = number | string | boolean | null | DataList | DataRecord;

/** A list of values (frozen; see src/data.ts). */
export type DataList = readonly Value[];

/** A record of named values, with no prototype (frozen; see src/data.ts). */
export interface DataRecord {
  readonly [field: string]: Value;
}

/** One element in the spec tree, created from one line of the spec. */
export interface SayShapeNode {
  /** Stable identity across re-parses: `${line}:${type}`. */
  id: string;
  type: string;
  /** The positional quoted text, e.g. the label in `button "Save"`. */
  text?: string;
  /** Raw prop strings. Components interpret them through a PropReader. */
  props: Record<string, string>;
  /** Props written in quotes (value="56"), which stay text instead of becoming numbers or booleans. */
  quoted?: string[];
  children: SayShapeNode[];
  /** 1-based line number in the spec. */
  line: number;
  indent: number;
}

export type Severity = "error" | "warning";

export interface Diagnostic {
  line: number;
  severity: Severity;
  message: string;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The result of layout for one node. */
export interface Box extends Rect {
  node: SayShapeNode;
  children: Box[];
  /** Component-private layout results (wrapped lines, scale factors...). */
  data?: Record<string, unknown>;
  /**
   * The height from the top that a row centres on, when less than h: a field or check without
   * the message under it, so a button beside it stays level with the field when a message shows.
   */
  band?: number;
}

/** A clickable or focusable region registered during paint. */
export interface HitRegion {
  box: Box;
  /** Extra detail for components with sub-regions (e.g. which tab). */
  detail?: unknown;
  focusable: boolean;
  /** Inside a scrolling element: the part of the screen it shows, and that element's box. The pointer only reaches the region inside it. */
  clip?: Rect;
  clipOwner?: Box;
  /**
   * For an element that defines drag: false makes this part press as usual
   * instead (a scene's pressable shapes beside its draggable ones). Default: drags.
   */
  drags?: boolean;
  /** A drag here moves up or down: a touch that starts on it takes vertical swipes from the page (behavior's scene drag). */
  claimsSwipe?: boolean;
  /** The area under everything on a page people swipe through: see addHit in component.ts. */
  ground?: boolean;
  /**
   * Inside an element that draws its children scaled (ComponentDef.childTransform, a slide):
   * box is where the region is on the screen, and this is the box as laid out with the
   * transform from there to the screen. Handlers get the laid-out box and the pointer mapped back.
   */
  local?: { box: Box; transform: { scale: number; dx: number; dy: number } };
  /**
   * The box as drawn, when the region was grown past it for fingers (addHit's
   * reach, on a phone). The focus ring goes round it and handlers are given it;
   * box is what the pointer reaches.
   */
  ring?: Box;
  /** The focus ring's corner radius, from addHit's ringRadius (a capsule button's half height). Missing: the theme's radius.md. */
  ringRadius?: number;
}

/** What the pointer or keyboard focus is currently on. */
export interface HitTarget {
  node: SayShapeNode;
  box: Box;
  detail?: unknown;
  /** "popup" for a region of the open popup (see src/popup.ts); its node is the popup's owner. */
  layer?: "popup";
}
