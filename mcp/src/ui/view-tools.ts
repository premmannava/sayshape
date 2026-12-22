/**
 * The tool the view offers the chat app (an MCP Apps view tool): read_interface, which gives the
 * model what it needs for continue_interface: this interface's id, its spec and the person's
 * current values. Plain JSON Schema; no DOM, so the tests call it directly. main.ts declares it
 * only where the server offers continue_interface.
 */
import type { CallToolResult, Tool } from "@modelcontextprotocol/sdk/types.js";
import type { SayShape } from "../../../src/engine";

export const READ_INTERFACE = "read_interface";

export const VIEW_TOOLS: Tool[] = [
  {
    name: READ_INTERFACE,
    title: "Read interface",
    description: "Returns this interface's id, the spec it shows and the person's current values, for continue_interface. Values typed into password fields are left out.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { title: "Read interface", readOnlyHint: true, openWorldHint: false },
  },
];

/** What the view is showing when the tool is called. */
export interface ViewNow {
  engine: SayShape | null;
  /** False while only the placeholder shows (nothing shown yet). */
  showing: boolean;
  /** Hidden because a corrected or repeated interface replaces it. */
  folded: boolean;
  /** This interface's id, from its result; null before it arrives. */
  id: string | null;
  /** The id of the interface that continued this one below, if this view knows (shared browser storage). */
  continuedAs: string | null;
  /** Datasets the interface loaded (show_interface's data): left out, since continue_interface loads them again. */
  datasets: readonly string[];
}

const refuse = (message: string): CallToolResult => ({ isError: true, content: [{ type: "text", text: message }] });

/** Answer a tools/call. */
export function callViewTool(name: string, now: ViewNow): CallToolResult {
  if (name !== READ_INTERFACE) return refuse(`This interface has no tool "${name}". It has ${READ_INTERFACE}.`);
  const engine = now.engine;
  if (!engine || !now.showing) return refuse("Nothing is showing yet: show_interface draws an interface first.");
  if (now.folded) return refuse("This interface was hidden because a corrected or repeated one replaced it.");
  if (now.continuedAs) return refuse(`This interface was continued below as ${now.continuedAs}; read that one.`);
  if (engine.isStreaming) return refuse("The interface is still being drawn; it can be read once it has finished.");
  // Anything still waiting for an animation frame (which a hidden frame may never get) is read first,
  // so the values match the spec.
  engine.renderNow();
  // Never state.snapshot(): what password fields hold stays in the interface.
  const state = engine.shareableState();
  for (const name of now.datasets) delete state[name];
  const id = now.id ?? "(none: this interface can't be continued; send changes with show_interface)";
  return {
    content: [{ type: "text", text: `Interface id: ${id}.\n\nSpec:\n${engine.spec}\n\nState: ${JSON.stringify(state)}` }],
    structuredContent: { id: now.id, spec: engine.spec, state },
  };
}
