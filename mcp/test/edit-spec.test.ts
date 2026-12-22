/**
 * continue_interface's edits (src/ui/edit-spec.ts): exact-text matching, all or
 * nothing, checked with the parser before anything is shown.
 */
import { describe, expect, it } from "vitest";
import { applyEdits, changedState, MAX_EDITS, planEdit, readEdits } from "../src/ui/edit-spec";
import { MAX_SPEC_CHARS } from "../src/limits";
import { MAX_SPEC_CHARS as SERVER_MAX } from "../src/server";
import { coreComponents } from "../../src/components";
import { parse } from "../../src/parser";
import { Registry } from "../../src/registry";

const registry = new Registry(coreComponents);
const read = (src: string) => parse(src, registry);
const edit = (old_text: string, new_text: string) => ({ old_text, new_text });
const fails = (r: ReturnType<typeof planEdit>) => (r.ok ? "" : r.error);

describe("matching", () => {
  const SPEC = `text "One"\ntext "Two"\ntext "Two"\n`;

  it("replaces text that occurs once", () => {
    const r = applyEdits(SPEC, [edit(`"One"`, `"First"`)]);
    expect(r).toEqual({ steps: [`text "First"\ntext "Two"\ntext "Two"\n`] });
  });

  it("refuses text that isn't there, pointing at read_interface", () => {
    const r = applyEdits(SPEC, [edit(`"Three"`, `"3"`)]);
    expect("error" in r && r.error).toMatch(/^Edit 1: old_text isn't in the spec\. read_interface returns the spec the interface shows now\./);
    expect("error" in r && r.error).toContain("Nothing was changed.");
  });

  it("refuses text found several times, saying how many and how to fix it", () => {
    const r = applyEdits(SPEC, [edit(`text "Two"`, `text "2"`)]);
    expect("error" in r && r.error).toMatch(/^Edit 1: old_text is in the spec 2 times; it must match exactly once\. Include more of the text around it\./);
  });

  it("counts overlapping matches", () => {
    const r = applyEdits(`text "aaa"\n`, [edit("aa", "b")]);
    expect("error" in r && r.error).toContain("2 times");
  });

  it("deletes with an empty new_text", () => {
    expect(applyEdits(SPEC, [edit(`text "One"\n`, "")])).toEqual({ steps: [`text "Two"\ntext "Two"\n`] });
  });

  it("applies edits in order, each to the text the one before left", () => {
    const r = applyEdits(SPEC, [edit(`"One"`, `"Three"`), edit(`text "Three"\ntext "Two"`, `text "Three"\ntext "Middle"`)]);
    expect(r).toEqual({ steps: [`text "Three"\ntext "Two"\ntext "Two"\n`, `text "Three"\ntext "Middle"\ntext "Two"\n`] });
    // A later edit that only matches the original text fails, naming the edits before it.
    const late = applyEdits(SPEC, [edit(`"One"`, `"Three"`), edit(`"One"`, `"Four"`)]);
    expect("error" in late && late.error).toMatch(/^Edit 2: old_text isn't in the spec \(as it is after edit 1\)/);
  });

  it("is all or nothing", () => {
    const r = planEdit(SPEC, [edit(`"One"`, `"First"`), edit(`"Nope"`, "x")], read);
    expect(r.ok).toBe(false);
  });

  it("refuses an empty old_text and malformed input", () => {
    expect(fails(planEdit(SPEC, [edit("", "x")], read))).toMatch(/^Edit 1: old_text is empty/);
    expect(readEdits([])).toMatch(/at least one/);
    expect(readEdits("x")).toMatch(/must be a list/);
    expect(readEdits([{ old_text: "a" }])).toMatch(/^Edit 1: old_text and new_text must both be text/);
    expect(readEdits(Array.from({ length: MAX_EDITS + 1 }, () => edit("a", "b")))).toMatch(/At most 50 edits/);
  });

  it("refuses a result over the same limit as show_interface", () => {
    expect(MAX_SPEC_CHARS).toBe(SERVER_MAX);
    const r = planEdit(SPEC, [edit(`"One"`, `"${"x".repeat(MAX_SPEC_CHARS)}"`)], read);
    expect(fails(r)).toMatch(/^The edited spec would be 20,0\d\d characters; the limit is 20,000\. Nothing was changed\./);
  });
});

describe("checking", () => {
  it("refuses an edit that adds an error, listing it by the edited spec's line", () => {
    const r = planEdit(`text "Hi"\n`, [edit(`text "Hi"`, `text "Hi"\nbuton "Go"`)], read);
    expect(fails(r)).toMatch(/^The edited spec has errors the current one doesn't \(line numbers are in the edited spec\)\. Nothing was changed\.\nline 2: /);
  });

  it("lets a spec with an error already in it be edited", () => {
    const spec = `buton "Go"\ntext "Hi"\n`;
    expect(read(spec).diagnostics.some((d) => d.severity === "error")).toBe(true);
    const r = planEdit(spec, [edit(`"Hi"`, `"Hello"`)], read);
    expect(r.ok).toBe(true);
  });

  it("reports new warnings and the state whose starting value changed", () => {
    const spec = `state a=1 b=2 todos=[] tags=["x"]\ntext "{a} {b}"\n`;
    const r = planEdit(spec, [edit(`todos=[]`, `todos=[{t: "one"}]`), edit(`a=1`, `a=1 c=3`)], read);
    expect(r.ok && r.reset).toEqual(["todos"]);
    expect(changedState(read(spec), read(spec))).toEqual([]);
    const warned = planEdit(`text "Hi"\n`, [edit(`text "Hi"`, `text "Hi" colour=red`)], read);
    expect(warned.ok && warned.warnings).toEqual([expect.stringMatching(/^line 1: .*colour/)]);
  });
});
