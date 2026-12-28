/**
 * The Undo button in the message shown after something was removed. The
 * engine makes it, lays it out inside the message and registers it apart
 * from the components (Registry.internal), so no spec can write it and no
 * guide lists it: a spec only removes, and Undo comes with that.
 */
import type { ComponentDef } from "../component";
import type { SayShapeNode, Value } from "../types";

export const UNDO = "#undo";
export const UNDO_LABEL = "Undo";

/** What a removal changed: each state value before it, and as it left it. */
export interface Undoable { before: Map<string, Value>; after: Map<string, Value> }

/** One node for all of them: only one message shows at a time. */
export const undoNode: SayShapeNode = { id: UNDO, type: UNDO, props: {}, children: [], line: 0, indent: 0 };

export const undoButton: ComponentDef = {
  type: UNDO,
  category: "feedback",
  description: "The engine's Undo, in the message after something was removed.",
  props: {},
  layout() {},
  semantics: () => ({ role: "button", name: UNDO_LABEL }),
};
