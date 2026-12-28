import { describe, expect, it } from "vitest";
import { render, type Rendered } from "../src/testing";

const LIST = (on: string, more = "") => `state show=false gone=0
state tasks=[{id: 1, name: "Pack"}, {id: 2, name: "Book"}, {id: 3, name: "Pay"}]
each items=tasks as=t key={t.id}
  row
    text "{t.name}"
    button "Remove {t.name}" on="${on}"
${more}`;
const names = (ui: Rendered) => (ui.state.tasks as unknown as { name: string }[]).map((t) => t.name);
const undo = (ui: Rendered) => ui.hits.find((h) => h.box.node.type === "#undo")?.box ?? null;
const pressUndo = (ui: Rendered) => { const b = undo(ui)!; ui.click(b.x + b.w / 2, b.y + b.h / 2); };
const drop = (ui: Rendered, name = "Book") => ui.press({ type: "button", text: `Remove ${name}` });
const phone = { width: 360, height: 640, clock: true as const };

describe("Undo after a removal", () => {
  it("puts the row back where it was, and the message goes", () => {
    const ui = render(LIST("remove:t"), phone);
    drop(ui);
    expect(names(ui)).toEqual(["Pack", "Pay"]);
    expect(ui.sayshape.notification).toBe("Removed");
    pressUndo(ui);
    expect(names(ui)).toEqual(["Pack", "Book", "Pay"]);
    expect(ui.sayshape.notification).toBeNull();
    expect(undo(ui)).toBeNull();
  });

  it("uses the spec's own message, and puts back what the same press changed", () => {
    const ui = render(LIST("remove:t;inc:gone;notify:'{t.name} is gone'"), phone);
    drop(ui);
    expect(ui.sayshape.notification).toBe("Book is gone");
    pressUndo(ui);
    expect([names(ui).length, ui.state.gone]).toEqual([3, 0]);
  });

  it("isn't offered once the app was told, for a move between lists, or with undo off", () => {
    for (const [on, opts] of [["remove:t;emit:deleted:{t.id}", {}], ["remove:t;emit:deleted;notify:Deleted", {}], ["remove:t", { undo: false }]] as const) {
      const ui = render(LIST(on), { ...phone, ...opts });
      drop(ui);
      expect(names(ui).length).toBe(2);
      expect(undo(ui)).toBeNull();
    }
    const ui = render(LIST("add:done:{t};remove:t", "state done=[]"), phone);
    drop(ui);
    expect(ui.sayshape.notification).toBeNull();
  });

  it("clears the whole list and back, and says nothing about an empty one", () => {
    const ui = render(LIST("remove:t", `button "Clear all" on=clear:tasks`), phone);
    ui.press({ type: "button", text: "Clear all" });
    expect(ui.sayshape.notification).toBe("Cleared");
    pressUndo(ui);
    expect(names(ui).length).toBe(3);
    ui.press({ type: "button", text: "Clear all" });
    ui.clock.advance(9000);
    ui.sayshape.renderNow();
    ui.press({ type: "button", text: "Clear all" });
    expect(ui.sayshape.notification).toBeNull();
  });

  it("goes when the list changes again, so nothing newer is lost", () => {
    const ui = render(LIST("remove:t"), phone);
    drop(ui);
    ui.sayshape.state.set("tasks", []);
    ui.sayshape.renderNow();
    expect(undo(ui)).toBeNull();
    expect(ui.sayshape.notification).toBe("Removed");
  });

  it("doesn't open the dialog again that asked first", () => {
    const ui = render(`state show=true\nstate tasks=["a", "b"]\ntext "Tasks"\ndialog "Sure?" bind=show\n  button "Yes" on="remove:tasks:0;set:show:false;notify:Deleted"\n`, phone);
    ui.press({ type: "button", text: "Yes" });
    pressUndo(ui);
    expect([ui.state.tasks, ui.state.show]).toEqual([["a", "b"], false]);
  });

  it("works inside a dialog that stays open", () => {
    const ui = render(`state show=true\nstate tasks=[{n: "a"}, {n: "b"}]\ntext "Tasks"\ndialog "Edit" bind=show\n  each items=tasks as=t\n    button "Drop {t.n}" on=remove:t\n`, phone);
    ui.press({ type: "button", text: "Drop a" });
    pressUndo(ui);
    expect([(ui.state.tasks as unknown as unknown[]).length, ui.state.show]).toEqual([2, true]);
  });

  it("is a button for the keyboard and screen readers, and Ctrl+Z does the same", () => {
    const ui = render(LIST("remove:t"), phone);
    drop(ui);
    expect(JSON.stringify(ui.sayshape.accessibilityTree(), (k, v) => (k === "node" ? undefined : v))).toContain('"role":"button","name":"Undo"');
    ui.canvas.dispatch("keydown", { key: "z", ctrlKey: true, shiftKey: false, preventDefault() {} });
    expect(names(ui).length).toBe(3);
  });
});
