/**
 * A continued interface as its view receives it (continue_interface, server.ts): the spec and the
 * person's values come in the tool result's _meta, never in its text. No DOM here, so it's tested
 * on its own; main.ts draws it.
 */
import type { Value } from "../../../src/types";
import { MAX_SPEC_CHARS } from "../limits";

/** The key in a tool result's _meta that carries a continued interface. */
export const CONTINUE_META = "sayshape/continue";

export interface Continued {
  spec: string;
  values: Record<string, Value>;
  /** show_interface's data argument, carried over: name → dataset id. */
  data: Record<string, string>;
  colors: string[];
  title: string | null;
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** The continued interface in a tool result, or null when there's none (or it isn't one the view can trust the shape of). */
export function continuedOf(result: { _meta?: unknown }): Continued | null {
  const meta = isRecord(result._meta) ? result._meta[CONTINUE_META] : undefined;
  if (!isRecord(meta) || typeof meta.spec !== "string" || meta.spec.length > MAX_SPEC_CHARS) return null;
  const data: Record<string, string> = {};
  if (isRecord(meta.data)) for (const [k, v] of Object.entries(meta.data)) if (typeof v === "string") data[k] = v;
  return {
    spec: meta.spec,
    values: isRecord(meta.values) ? (meta.values as Record<string, Value>) : {},
    data,
    colors: Array.isArray(meta.colors) ? meta.colors.filter((c): c is string => typeof c === "string") : [],
    title: typeof meta.title === "string" ? meta.title : null,
  };
}

/** Whether a result is continue_interface's: a refusal (continued: false) or one that should carry a spec (continued: true). */
export function continuation(result: { structuredContent?: unknown }): boolean | null {
  const s = result.structuredContent;
  return isRecord(s) && typeof s.continued === "boolean" ? s.continued : null;
}

/** Drawn when continue_interface's result arrives without its spec: the view must never stay blank. */
export const MISSING_SPEC =
  'callout "This interface can\'t be drawn here" detail="The chat app didn\'t pass the new version to this view. Asking for it again shows it as a whole new interface." icon=true\n';

/** Drawn in place of an interface that was continued below (only where views share browser storage). */
export const CONTINUED_BELOW_SPEC = 'text "Continued below" tone=muted\n';

/** The browser storage key saying which interface continued the one with this id. */
export const continuedKey = (id: string) => `sayshape:continued:${id}`;
/** The channel views of one chat announce continuations on, where they share an origin. */
export const CONTINUE_CHANNEL = "sayshape-continue";
