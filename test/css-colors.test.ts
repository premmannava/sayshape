import { describe, expect, it, vi } from "vitest";
import { themeFromTokens } from "../src/host-tokens";
import { parseColor } from "../src/theme";

/** Within 1 of each channel: the formulas round differently from browsers by a hair. */
function near(color: string, rgb: [number, number, number], alpha = 1): void {
  const c = parseColor(color);
  expect(c, color).not.toBeNull();
  c!.slice(0, 3).forEach((v, i) => expect(Math.abs(v - rgb[i]!), `${color} channel ${i}: ${v}`).toBeLessThanOrEqual(1));
  expect(c![3]).toBeCloseTo(alpha, 3);
}

describe("parseColor reads the color formats design systems write", () => {
  it("keeps reading hex and rgb as before", () => {
    expect(parseColor("#0b5cad")).toEqual([11, 92, 173, 1]);
    expect(parseColor("#fff")).toEqual([255, 255, 255, 1]);
    expect(parseColor("rgb(1, 2, 3)")).toEqual([1, 2, 3, 1]);
    expect(parseColor("rgba(1, 2, 3, 0.5)")).toEqual([1, 2, 3, 0.5]);
    expect(parseColor("rgb(1 2 3 / 50%)")).toEqual([1, 2, 3, 0.5]);
  });

  it("reads oklch, as shadcn's tokens are written (values from Tailwind's palette)", () => {
    near("oklch(0.205 0 0)", [23, 23, 23]); // neutral-900, #171717
    near("oklch(0.985 0 0)", [250, 250, 250]); // neutral-50, #fafafa
    near("oklch(63.7% 0.237 25.331)", [251, 44, 54]); // red-500, #fb2c36
    near("oklch(62.3% 0.214 259.815)", [43, 127, 255]); // blue-500, #2b7fff
    near("oklch(1 0 0 / 10%)", [255, 255, 255], 0.1); // shadcn's dark border
    near("OKLCH(0.5 0.1 120deg)", parseColor("oklch(0.5 0.1 120)")!.slice(0, 3) as [number, number, number]);
  });

  it("reads oklab and hsl", () => {
    near("oklab(0.627955 0.224863 0.125846)", [255, 0, 0]);
    near("hsl(210 40% 50%)", [77, 128, 179]);
    near("hsl(210, 40%, 50%)", [77, 128, 179]);
    near("hsla(0, 100%, 50%, 0.25)", [255, 0, 0], 0.25);
    near("hsl(-120 100% 50%)", [0, 0, 255]);
  });

  it("clips colors outside sRGB instead of failing", () => {
    const c = parseColor("oklch(0.7 0.4 150)")!;
    expect(c.slice(0, 3).every((v) => v >= 0 && v <= 255)).toBe(true);
  });

  it("refuses what isn't a color it reads", () => {
    for (const bad of ["var(--primary)", "red", "oklch(0.5 0.1)", "oklch(a b c)", "hsl(1 2 3 4 5)", "color-mix(in oklch, red, blue)", "rgb(1, 2, calc(3))", ""]) {
      expect(parseColor(bad), bad).toBeNull();
    }
  });
});

describe("host tokens in the newer formats", () => {
  it("turns shadcn's oklch tokens into a theme instead of dropping them", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const t = themeFromTokens({ background: "oklch(1 0 0)", text: "oklch(0.145 0 0)", accent: "oklch(0.205 0 0)", border: "oklch(0.922 0 0)" });
    expect(t.colors.surface).toBe("#ffffff");
    expect(t.colors.accent).toBe("#171717");
    expect(t.colors.line).toBe("#e5e5e5");
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it("warns once about a color it can't read, naming the formats it does", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    themeFromTokens({ accent: "var(--unread-1)" });
    themeFromTokens({ accent: "var(--unread-1)" });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]![0])).toMatch(/var\(--unread-1\).*oklch\(\)/);
    warn.mockRestore();
  });
});
