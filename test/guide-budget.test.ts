import { describe, expect, it } from "vitest";
import { coreComponents } from "../src/components";
import { Registry } from "../src/registry";
import { guideSections, languageGuide, scaleGuide, type GuideOptions } from "../src/prompt";

const registry = new Registry(coreComponents);
const MODES = ["full", "compact"] as const;
/** Characters / 4, as describeGuide estimates. */
const tokens = (opts: GuideOptions) => languageGuide(registry, opts).length / 4;

/**
 * Estimated tokens that all the optional core styling sections added from now
 * on may add together. List new ones in STYLE_OPTIONS.
 */
const STYLE_BUDGET = 200;
const STYLE_OPTIONS: GuideOptions = { scale: true };

describe("guide budget", () => {
  for (const mode of MODES) {
    it(`${mode}: scale adds at most 100 estimated tokens`, () => {
      expect(tokens({ mode, scale: true }) - tokens({ mode })).toBeLessThanOrEqual(100);
    });

    it(`${mode}: the styling options stay within their shared budget`, () => {
      expect(tokens({ mode, ...STYLE_OPTIONS }) - tokens({ mode })).toBeLessThanOrEqual(STYLE_BUDGET);
    });

    it(`${mode}: the scale section appears only when asked for`, () => {
      expect(guideSections(registry, { mode }).map((s) => s.name)).not.toContain("scale");
      expect(languageGuide(registry, { mode })).not.toContain("scale=lg|xl|full");
      expect(languageGuide(registry, { mode, pictures: true })).not.toContain("scale=lg|xl|full");
      expect(guideSections(registry, { mode, scale: true }).find((s) => s.name === "scale")?.text).toBe(scaleGuide(mode));
    });
  }
});
