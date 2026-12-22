/**
 * The landing page's live demos (site/examples/home.ts): every spec parses
 * and draws with no problems at phone, tablet and desktop widths, streams
 * line by line, and its controls and numbers do what the page says.
 */
import { describe, expect, it } from "vitest";
import { type Rendered } from "../src/testing";
import { render } from "./teal";
import { coreComponents } from "../src/components";
import { heroSteps, heroSpec, howSpec, showcases } from "../site/examples/home";
import { ADD_TO_SLACK, PUBLIC_MCP, SLACK_MANIFEST } from "../site/.vitepress/slack";

const components = [...coreComponents];
const show = (spec: string, width = 900) => render(spec, { width, components });
const all = [["hero", heroSpec], ["how it works", howSpec], ...showcases.map((s) => [s.id, s.spec])] as const;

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

  it("four showcases in the default look, each a different mix of elements", () => {
    expect(showcases.map((s) => s.id)).toEqual(["sales-this-week", "weekend-away", "cafe-order", "order-tracking"]);
    expect(showcases.every((s) => s.look.preset === "system")).toBe(true);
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
  it("does something: changes the answer or sends a named action", () => {
    const specs = [heroSpec, ...showcases.map((s) => s.spec)];
    for (const s of specs) {
      for (const line of s.split("\n").filter((l) => l.trim().startsWith("button "))) {
        expect(line, line).toMatch(/on=("[^"]+"|\S+)/);
      }
    }
  });
});

describe("how it works sample", () => {
  // The small screen drawn beside the spec on the page says 2 days and 18 litres: keep the spec agreeing with it.
  it("works out the numbers the page shows", () => {
    const r = show(howSpec);
    const shown = r.text().join(" ");
    expect(shown).toContain("Yosemite weekend");
    expect(r.state.days).toBe(2);
    expect(shown).toContain("18");
    r.destroy();
  });
});

describe("Add to Slack link", () => {
  it("opens Slack's create page with SayShape's settings, and asks for nothing but the connection", () => {
    const url = new URL(ADD_TO_SLACK);
    expect(url.origin + url.pathname).toBe("https://api.slack.com/apps");
    expect(url.searchParams.get("new_app")).toBe("1");
    expect(JSON.parse(url.searchParams.get("manifest_json")!)).toEqual(SLACK_MANIFEST);
    expect(SLACK_MANIFEST.mcp_servers.sayshape.url).toBe(PUBLIC_MCP);
    expect(SLACK_MANIFEST.oauth_config.scopes.bot).toEqual(["mcp:connect"]);
  });
});
