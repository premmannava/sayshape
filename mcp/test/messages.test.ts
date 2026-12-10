import { describe, expect, it } from "vitest";
import { eventDelivery, eventMessage, imageName, nextChunk, outcomeOf, visibleMessage, MAX_MESSAGE_CHARS, MAX_VISIBLE_CHARS } from "../src/ui/messages";

describe("view helpers", () => {
  it("describes an emitted action with its value and the interface's state", () => {
    const m = eventMessage("submit_order", "large", { size: "large", qty: 2 });
    expect(m).toBe('[SayShape interface] I pressed "submit_order" with the value "large".\nCurrent values in the interface: {"size":"large","qty":2}');
  });

  it("leaves out the value when there is none", () => {
    expect(eventMessage("refresh", undefined, {})).toMatch(/^\[SayShape interface\] I pressed "refresh"\.\n/);
  });

  it("caps long messages", () => {
    const state = { rows: Array.from({ length: 2000 }, (_, i) => ({ id: i, name: `row ${i}` })) };
    const m = eventMessage("save", undefined, state as never);
    expect(m.length).toBe(MAX_MESSAGE_CHARS);
    expect(m.endsWith("…")).toBe(true);
  });

  it("shows the action in plain words, with no tags or JSON", () => {
    expect(visibleMessage("confirm_laptop", undefined)).toBe("Confirm laptop");
    expect(visibleMessage("submitOrder", "large")).toBe("Submit order: large");
    expect(visibleMessage("plan-trip", 3)).toBe("Plan trip: 3");
    expect(visibleMessage("approve", true)).toBe("Approve: true");
    expect(visibleMessage("pick_size", { size: "L" } as never)).toBe("Pick size");
    expect(visibleMessage("choose", ["a", "b"] as never)).toBe("Choose");
    expect(visibleMessage("laptop", "Laptop")).toBe("Laptop");
    expect(visibleMessage("go", "x".repeat(300)).length).toBe(MAX_VISIBLE_CHARS);
    for (const m of [visibleMessage("confirm_laptop", "Laptop"), visibleMessage("save", 1)]) {
      expect(m).not.toMatch(/\[SayShape interface\]|[{}"]/);
    }
  });

  it("posts a short line in the chat, with the details as context, when the client takes both", () => {
    const state = { product: "laptop", price: 1200 };
    const d = eventDelivery({ message: true, updateModelContext: true }, "confirm_laptop", undefined, state);
    // The visible line makes the model answer straight away; the context carries everything else.
    expect(d).toEqual({ context: eventMessage("confirm_laptop", undefined, state), message: "Confirm laptop" });
    expect(d!.context).toContain('"price":1200');
  });

  it("sends only a short visible line when the client takes messages alone, and silent context when it takes context alone", () => {
    const state = { qty: 2, secret: "x" };
    expect(eventDelivery({ message: true }, "count", 100, state)).toEqual({ message: "Count: 100" });
    expect(eventDelivery({ updateModelContext: true }, "save", undefined, state)).toEqual({ context: eventMessage("save", undefined, state) });
    expect(eventDelivery({}, "save", undefined, state)).toBeNull();
  });

  it("appends to a growing stream and restarts when the text changes", () => {
    expect(nextChunk("", "card\n")).toEqual({ restart: false, add: "card\n" });
    expect(nextChunk("card\n", "card\n  text \"a\"\n")).toEqual({ restart: false, add: '  text "a"\n' });
    expect(nextChunk("card\n  tex", "column\n")).toEqual({ restart: true, add: "column\n" });
    expect(nextChunk("card\n", "card\n")).toEqual({ restart: false, add: "" });
  });

  it("folds a view whose spec needs fixing, or that repeats the one above, and keeps the rest", () => {
    expect(outcomeOf({ structuredContent: { toFix: 0, repeat: false } })).toBe("show");
    expect(outcomeOf({ structuredContent: { toFix: 2, repeat: false } })).toBe("fixing");
    expect(outcomeOf({ structuredContent: { toFix: 0, repeat: true } })).toBe("repeat");
    expect(outcomeOf({ isError: true, structuredContent: { toFix: 3 } })).toBe("show");
    expect(outcomeOf({})).toBe("show");
    expect(outcomeOf({ structuredContent: { toFix: "2" } })).toBe("show");
  });
});

describe("saved image names", () => {
  it("names the file after the interface's first title", () => {
    expect(imageName(`card\n  text "Q3 at a glance" style=title\n  chart "Pipeline" kind=funnel items=s x=a y=b\n`)).toBe("q3-at-a-glance.png");
    expect(imageName(`chart "Revenue by month (USD)" items=s x=a y=b\n`)).toBe("revenue-by-month-usd.png");
    expect(imageName(`meter "Health score" value=72\n`)).toBe("health-score.png");
  });

  it("skips plain text, expressions and anything a file system could object to", () => {
    expect(imageName(`text "Just some words"\nbutton "Go"\n`)).toBe("sayshape.png");
    expect(imageName(`text "{name}'s plan / \\\\ ..: *" style=title\n`)).toBe("s-plan.png");
    expect(imageName(`text "../../etc" style=title\n`)).toBe("etc.png");
    expect(imageName(``)).toBe("sayshape.png");
    expect(imageName(`text "${"long ".repeat(40)}" style=title\n`).length).toBeLessThanOrEqual(64);
  });
});
