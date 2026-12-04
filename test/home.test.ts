/**
 * The landing page's live demos (site/examples/home.ts): every spec parses
 * and draws with no problems at phone, tablet and desktop widths, streams
 * line by line, and its controls and numbers do what the page says.
 */
import { describe, expect, it } from "vitest";
import { type Rendered } from "../src/testing";
import { render } from "./teal";
import { coreComponents } from "../src/components";
import { heroSteps, heroSpec, showcases } from "../site/examples/home";

const components = [...coreComponents];
const show = (spec: string, width = 900) => render(spec, { width, components });
const spec = (id: string) => showcases.find((s) => s.id === id)!.spec;
const all = [["hero", heroSpec], ...showcases.map((s) => [s.id, s.spec])] as const;

/** Drag a slider's handle to a value through the real pointer path, the way the hero's cursor does. */
function slideTo(r: Rendered, bind: string, value: number) {
  const found = r.findAll("slider").find((f) => f.node.props.bind === bind);
  if (!found?.box) throw new Error(`no slider bound to ${bind}`);
  const hit = r.hits.find((h) => h.box.node.id === found.node.id)!;
  const { min, max } = { min: Number(found.node.props.min ?? 0), max: Number(found.node.props.max ?? 100) };
  // The handle travels between the track's ends, inset by its radius (9 px).
  const x = hit.box.x + 9 + ((value - min) / (max - min)) * (hit.box.w - 18);
  r.drag({ line: found.node.line }, x, hit.box.y + hit.box.h / 2);
}

/** Press a segmented control's option by its label. */
function choose(r: Rendered, option: string) {
  const hits = r.hits.filter((h) => h.box.node.type === "segmented");
  const i = String(hits[0]!.box.node.props.options).split(",").indexOf(option);
  const hit = hits.find((h) => h.detail === i) ?? hits[i]!;
  r.click(hit.box.x + hit.box.w / 2, hit.box.y + hit.box.h / 2);
}

const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

describe("landing page demos", () => {
  for (const [id, text] of all) {
    for (const width of [340, 600, 960]) {
      it(`${id} parses and draws cleanly at ${width}px`, () => {
        const r = show(text, width);
        expect(r.diagnostics).toEqual([]);
        expect(r.warnings).toEqual([]);
        r.destroy();
      });
    }
    it(`${id} streams: every prefix cut at a line parses`, () => {
      const lines = text.split("\n");
      for (let n = 1; n <= lines.length; n++) {
        const r = show(lines.slice(0, n).join("\n"), 600);
        expect(r.diagnostics.filter((d) => d.severity === "error"), `after line ${n}`).toEqual([]);
        r.destroy();
      }
    });
  }

  it("four showcases with different looks and different element mixes", () => {
    expect(showcases.map((s) => s.id)).toEqual(["insurance", "latency", "trip", "orders"]);
    expect(new Set(showcases.map((s) => s.look.preset)).size).toBe(4);
    const kinds = showcases.map((s) => new Set(s.spec.split("\n").map((l) => l.trim().split(/\s/)[0])));
    for (let i = 0; i < kinds.length; i++) for (let j = i + 1; j < kinds.length; j++) expect(kinds[i]).not.toEqual(kinds[j]);
  });
});

describe("hero: splitting the dinner bill", () => {
  /** Each person's share as the screen shows it, in cents, and the total, from the copied text. */
  function shares(r: Rendered) {
    const text = r.copyText();
    const cents = (s: string) => Math.round(Number(s.replace(/[$,]/g, "")) * 100);
    const each = [...text.matchAll(/^(\w+)\nDrinks: (?:On|Off)\n(\$[\d,.]+)$/gm)].map((m) => [m[1]!, cents(m[2]!)] as const);
    const total = cents(/^Total: (\$[\d,.]+)$/m.exec(text)![1]!);
    return { each: Object.fromEntries(each), sum: each.reduce((a, [, c]) => a + c, 0), total };
  }

  /** Flip the nth person's "Had drinks" switch by pressing it. */
  function toggle(r: Rendered, index: number) {
    const hit = r.hits.filter((h) => h.box.node.type === "switch")[index]!;
    r.click(hit.box.x + hit.box.w / 2, hit.box.y + hit.box.h / 2);
  }

  it("starts at a 20% tip: food split five ways, drinks among the three who drank", () => {
    const r = show(heroSpec);
    const s = shares(r);
    // $132 / 5 = $26.40 food; $54 / 3 = $18 drinks; both plus 20%.
    expect(s.each).toEqual({ Maya: 5328, Sam: 5328, Priya: 3168, Leo: 3168, Ana: 5328 });
    expect(s.total).toBe(22320);
    expect(s.sum).toBe(s.total);
    expect(r.copyText()).toContain("Tip: $37.20");
  });

  it("the shares always add up to the bill plus tip, to the cent", () => {
    const r = show(heroSpec, 340);
    for (let tip = 15; tip <= 25; tip++) {
      r.set("tip", tip);
      for (const flip of [3, 0, 1, 4, 2]) {
        toggle(r, flip);
        const s = shares(r);
        expect(s.total, `tip ${tip}`).toBe(Math.round(18600 * (1 + tip / 100)));
        expect(s.sum, `tip ${tip}, after flipping ${flip}`).toBe(s.total);
      }
    }
  });

  it("with nobody drinking, the drinks split five ways like the food", () => {
    const r = show(heroSpec);
    for (const i of [0, 1, 4]) toggle(r, i);
    const s = shares(r);
    expect(new Set(Object.values(s.each))).toEqual(new Set([4464]));
    expect(s.sum).toBe(s.total);
  });

  it("the cursor's steps: tip down to 18%, then Leo had a drink", () => {
    for (const width of [340, 960]) {
      const r = show(heroSpec, width);
      const [slide, flip] = heroSteps;
      slideTo(r, slide.bind, slide.to);
      expect(r.state.tip).toBe(18);
      toggle(r, flip.index);
      const s = shares(r);
      // $26.40 + $54 / 4 = $39.90 for each drinker, $26.40 for Priya, all plus 18%.
      expect(s.each.Leo).toBe(4708);
      expect(s.each.Priya).toBe(3115);
      expect(s.total).toBe(21948);
      expect(s.sum).toBe(s.total);
      r.destroy();
    }
  });

  it("the arrow keys move the tip as well as dragging does", () => {
    const r = show(heroSpec);
    r.press({ type: "slider", text: /Tip/ });
    r.key("ArrowRight");
    expect(r.state.tip).toBe(21);
    r.key("End");
    expect(r.state.tip).toBe(25);
  });
});

describe("every demo button", () => {
  it("sends a named action, so the page can show what happened", () => {
    const specs = [heroSpec, ...showcases.map((s) => s.spec)];
    for (const s of specs) {
      for (const line of s.split("\n").filter((l) => l.trim().startsWith("button "))) {
        expect(line, line).toMatch(/on=emit:\w+/);
      }
    }
  });
});

describe("showcases", () => {
  it("insurance: the recommendation follows how much care you expect", () => {
    const r = show(spec("insurance"));
    expect(r.copyText()).toContain("Gold costs least in a medium year");
    expect(r.copyText()).toContain("$6,846.00 for the year");
    choose(r, "Low");
    expect(r.copyText()).toContain("Bronze costs least in a low year");
    expect(r.copyText()).toContain("$3,648.00 for the year");
    choose(r, "High");
    expect(r.copyText()).toContain("Gold costs least in a high year");
    expect(r.copyText()).toContain("$6,951.00 for the year");
    r.press({ type: "button" });
    expect(r.emitted).toEqual([{ name: "choose", value: undefined }]);
  });

  it("latency: the range switch changes the charts", () => {
    const r = show(spec("latency"));
    expect(r.copyText()).toContain("Nov 8\t476\t300");
    choose(r, "30 days");
    expect(r.state.range).toBe("30 days");
    expect(r.copyText()).toContain("Oct 13\t205\t300");
    expect(r.copyText()).not.toContain("Nov 8\t476");
  });

  it("trip: nights, people and activities change the totals", () => {
    const r = show(spec("trip"));
    // 2 × $245 hotel + 2 × 4 × $60 food + 4 × ($95 jeep tour + $30 observatory)
    expect(r.copyText()).toContain("Trip total: $1,470.00");
    expect(r.copyText()).toContain("Per person: $367.50");
    r.press({ type: "check", text: /Lowell Observatory/ });
    expect(r.copyText()).toContain(`Trip total: ${money(1470 - 4 * 30)}`);
    r.press({ type: "check", text: /Lowell Observatory/ });
    r.set("people", 2);
    expect(r.copyText()).toContain(`Trip total: ${money(490 + 2 * 2 * 60 + 2 * (95 + 30))}`);
    const sunday = r.hits.find((h) => h.box.node.type === "tabs" && h.detail === "sun")!;
    r.click(sunday.box.x + sunday.box.w / 2, sunday.box.y + sunday.box.h / 2);
    expect(r.state.day).toBe("sun");
    expect(r.copyText()).toContain("Lowell Observatory, Flagstaff");
  });

  it("orders: the filter narrows the list, and a row shows its order", () => {
    const r = show(spec("orders"));
    expect(r.copyText()).toContain("Open orders: 6");
    expect(r.copyText()).toContain("Delayed: 3");
    expect(r.copyText()).toContain("On time: 50%");
    choose(r, "Delayed");
    expect(r.findAll("list-item").filter((f) => f.box).length).toBe(3);
    r.press({ type: "list-item", text: /A-1052/ });
    expect(r.state.sel).toBe("A-1052");
    expect(r.copyText()).toContain("Status: Delayed");
    expect(r.copyText()).toContain("Out for delivery, current");
    r.press({ type: "button", text: /Email the delayed customers/ });
    expect(r.emitted).toEqual([{ name: "email", value: undefined }]);
  });
});
