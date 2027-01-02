import { describe, expect, it } from "vitest";
import { parseNoteChanges, withChanges } from "./noteEdit";

const note = { title: "The abbey bell", text: "Old Tam heard it.\n\nThe bell isn’t whole. Tamsin knows." };
const change = (args: object) => {
  const parsed = parseNoteChanges({ language: "English", ...args }, []);
  return "error" in parsed ? parsed : withChanges(note, parsed);
};

describe("Quillbert's changes to a note", () => {
  it("puts words in place of others, and leaves the rest", () => {
    expect(change({ replace: [{ old: "The bell isn't whole.", new: "The bell costs $& now." }] })).toEqual({ ...note, text: "Old Tam heard it.\n\nThe bell costs $& now. Tamsin knows." });
    // Whole words only: Tamsin stays.
    expect(change({ replace: [{ old: "Tam", new: "Tom" }] })).toEqual({ ...note, text: "Old Tom heard it.\n\nThe bell isn’t whole. Tamsin knows." });
  });

  it("takes words out without leaving a gap", () => {
    expect(change({ replace: [{ old: "Old Tam heard it.", new: "" }] })).toEqual({ ...note, text: "The bell isn’t whole. Tamsin knows." });
    expect(change({ replace: [{ old: "The bell isn’t whole.", new: "" }] })).toEqual({ ...note, text: "Old Tam heard it.\n\nTamsin knows." });
  });

  it("adds a paragraph and changes the title", () => {
    expect(change({ newTitle: " The  bell ", addText: "Idea: Wren lies. [S4]" })).toEqual({ title: "The bell", text: `${note.text}\n\nWren lies.` });
  });

  it.each([
    ["words it does not hold", { replace: [{ old: "Tam", new: "Tom" }, { old: "Wren", new: "x" }] }],
    ["nothing to change", {}],
    ["what it says already", { newTitle: "The abbey bell" }],
    ["an empty note", { replace: [{ old: note.text, new: "" }] }],
    ["a title too long", { newTitle: "b".repeat(121) }],
    ["a text too long", { addText: "b".repeat(20000) }],
  ])("changes nothing for %s", (_, args) => expect(change(args)).toHaveProperty("error"));
});
