/**
 * The Markdown preview page keeps each block's engine between edits
 * (site/.vitepress/theme/sayshape/blocks.ts, which finds them with matchBlocks.ts), so what someone changed in one
 * isn't lost. The page itself, with its Markdown and cleaning, is checked in a
 * browser by the website workflow.
 */
import { describe, expect, it } from "vitest";
import { matchBlocks } from "../site/.vitepress/theme/sayshape/matchBlocks";

describe("matching blocks between edits", () => {
  it("keeps every block when only the text around them changed", () => {
    expect(matchBlocks(["a", "b"], ["a", "b"])).toEqual([0, 1]);
  });
  it("knows the block being edited by its place", () => {
    expect(matchBlocks(["a", "b", "c"], ["a", "b2", "c"])).toEqual([0, 1, 2]);
  });
  it("follows blocks that moved, and makes new ones for the rest", () => {
    expect(matchBlocks(["a", "b"], ["new", "a", "b"])).toEqual([null, 0, 1]);
    expect(matchBlocks(["a", "b"], ["b", "a"])).toEqual([1, 0]);
  });
  it("lets go of removed blocks, and never uses one twice", () => {
    expect(matchBlocks(["a", "b", "c"], ["c"])).toEqual([2]);
    expect(matchBlocks(["a"], ["a", "a"])).toEqual([0, null]);
    expect(matchBlocks(["a", "a"], ["a", "a", "a"])).toEqual([0, 1, null]);
  });
});
