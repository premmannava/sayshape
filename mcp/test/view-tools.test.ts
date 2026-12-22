/**
 * The view's own tool (src/ui/view-tools.ts): read_interface, answered from the engine the view
 * shows, for continue_interface. main.ts declares it only where the server offers continuing.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { callViewTool, READ_INTERFACE, VIEW_TOOLS, type ViewNow } from "../src/ui/view-tools";
import { render } from "../../src/testing";

const SPEC = `state name="" secret=""\ninput bind=name label="Name"\ninput bind=secret label="Password" kind=password\ntext "Hi {name}"\n`;
const textOf = (r: { content: unknown }) => (r.content as Array<{ text: string }>)[0]!.text;

function view(over: Partial<ViewNow> = {}, spec = SPEC) {
  const ui = render(spec);
  const now: ViewNow = { engine: ui.sayshape, showing: true, folded: false, id: "abcd2345", continuedAs: null, datasets: [], ...over };
  return { ui, now };
}

describe("read_interface", () => {
  it("is the one tool, with plain JSON Schema, described by what it does", () => {
    expect(VIEW_TOOLS.map((t) => t.name)).toEqual([READ_INTERFACE]);
    expect(VIEW_TOOLS[0]!.inputSchema).toEqual({ type: "object", properties: {}, additionalProperties: false });
    expect(VIEW_TOOLS[0]!.description).not.toMatch(/\b(you should|always|never call|don't|do not)\b/i);
  });

  it("returns the id, the spec and the values, never what a password field holds", () => {
    const { ui, now } = view();
    ui.type({ line: 2 }, "Ada");
    ui.type({ line: 3 }, "hunter2");
    const r = callViewTool(READ_INTERFACE, now);
    expect(r.structuredContent).toEqual({ id: "abcd2345", spec: SPEC, state: expect.objectContaining({ name: "Ada" }) });
    expect(textOf(r)).toMatch(/^Interface id: abcd2345\.\n\nSpec:\n/);
    expect(JSON.stringify(r)).not.toContain("hunter2");
  });

  it("leaves out the datasets the interface loaded", () => {
    const { ui, now } = view({ datasets: ["sales"] }, `text "Sales"\n`);
    ui.set("sales", [{ m: "Jan" }] as never);
    expect((callViewTool(READ_INTERFACE, now).structuredContent as { state: object }).state).toEqual({});
  });

  it("refuses when nothing shows, when folded, when continued below, while streaming, and names a missing id", () => {
    expect(textOf(callViewTool(READ_INTERFACE, { ...view().now, engine: null }))).toMatch(/^Nothing is showing yet/);
    expect(textOf(callViewTool(READ_INTERFACE, view({ showing: false }).now))).toMatch(/^Nothing is showing yet/);
    expect(textOf(callViewTool(READ_INTERFACE, view({ folded: true }).now))).toMatch(/replaced it/);
    expect(textOf(callViewTool(READ_INTERFACE, view({ continuedAs: "zzzz2345" }).now))).toBe("This interface was continued below as zzzz2345; read that one.");
    const s = view();
    s.ui.sayshape.beginStream({ keepState: true });
    s.ui.sayshape.push(`text "Hi"\n`);
    expect(textOf(callViewTool(READ_INTERFACE, s.now))).toMatch(/still being drawn/);
    expect(textOf(callViewTool(READ_INTERFACE, view({ id: null }).now))).toMatch(/^Interface id: \(none: this interface can't be continued/);
    expect(textOf(callViewTool("update_interface", view().now))).toMatch(/has no tool "update_interface"/);
  });
});

describe("in a frame the browser doesn't draw (hidden or off screen)", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("reads the spec's newest values, not the ones from before it was last changed", () => {
    vi.stubGlobal("requestAnimationFrame", () => 1);
    vi.stubGlobal("cancelAnimationFrame", () => {});
    const { ui, now } = view({}, `state a=1\ntext "{a}"\n`);
    ui.sayshape.setSpec(`state a=1\nstate b=2\ntext "{a} {b}"\n`);
    expect((callViewTool(READ_INTERFACE, now).structuredContent as { state: object }).state).toEqual({ a: 1, b: 2 });
  });
});
