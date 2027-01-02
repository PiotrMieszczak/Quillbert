import { describe, expect, it } from "vitest";
import { clearNotes, followNote, isNamed, NOTE_TITLE_MAX, noteText, noteTitle, parseNoteDraft, putNoteInChat, changeNote, useNotes } from "./note";

const sources = [
  { label: "S1", filename: "Ashfall Abbey.pdf", page: 12, attribution: null },
  { label: "S2", filename: "srd.pdf", page: null, attribution: "SRD 5.2" },
];

describe("a reply as note text", () => {
  it.each([
    ["names the file and page of a source", "The abbot lies. [S1]", "The abbot lies. (Ashfall Abbey.pdf, p. 12)"],
    ["joins a group, and drops a label nothing resolved", "He hid it [S1, S2, S9], then fled [S9].", "He hid it (Ashfall Abbey.pdf, p. 12; SRD 5.2), then fled."],
    ["drops the panel's own marks", "Yae falls first. [Crucible]\nIt is open. [Screen]", "Yae falls first.\nIt is open."],
    ["drops the Idea label, in bold and in a list too", "Idea: the bell rings.\n\n**Idea:** it is cracked.\n- Idea: it is silver.\n**Idea: it is cursed.**", "the bell rings.\n\nit is cracked.\n- it is silver.\n**it is cursed.**"],
    ["keeps the word idea inside a line", "The idea: none survive.", "The idea: none survive."],
  ])("%s", (_, reply, note) => expect(noteText(reply, sources)).toBe(note));
});

describe("the note's title and name", () => {
  it("starts from the question's first line, cut at a word", () => {
    expect(noteTitle("  Who is the abbot?\nAnd why?")).toBe("Who is the abbot?");
    const long = noteTitle("bell ".repeat(60));
    expect(long.length).toBeLessThanOrEqual(NOTE_TITLE_MAX);
    expect(long).toMatch(/bell…$/);
  });

  it("is found by title, as replies cite it, or by a file's name with or without the extension", () => {
    const note = { name: "Żółw i dzwon", isNote: true };
    const file = { name: "Ashfall Abbey.pdf", isNote: false };
    for (const name of ["żółw i dzwon", "note-żółw-i-dzwon", "note-żółw-i-dzwon.md"]) expect(isNamed(note, name)).toBe(true);
    for (const name of ["ashfall abbey", "Ashfall Abbey.pdf"]) expect(isNamed(file, name)).toBe(true);
    expect(isNamed(file, "Abbey")).toBe(false);
    expect(isNamed({ name: "???.pdf", isNote: false }, "!")).toBe(false);
  });

  it("keeps its chat card on the new version after an edit, without Undo", () => {
    clearNotes();
    putNoteInChat({ title: "Bell", text: "x" }, "c1", "57", "button");
    changeNote("57/button", { saved: { documentId: "9", twin: false } });
    followNote("8", "10");
    expect(useNotes.getState().notes["57/button"].saved).toEqual({ documentId: "9", twin: false });
    followNote("9", "10");
    expect(useNotes.getState().notes["57/button"].saved).toEqual({ documentId: "10", twin: true });
  });
});

describe("Quillbert's note", () => {
  it("is cleaned like a reply", () => {
    expect(parseNoteDraft({ language: "English", title: " The bell ", text: "Idea: It is cracked. [S1]" }, sources)).toEqual({
      title: "The bell",
      text: "It is cracked. (Ashfall Abbey.pdf, p. 12)",
    });
  });

  it.each([null, [], {}, { title: "Bell" }, { title: " ", text: "x" }, { title: "Bell", text: "[S9]" }, { title: "b".repeat(121), text: "x" }])("is refused when it is %j", (args) => {
    expect(parseNoteDraft(args, [])).toHaveProperty("error");
  });
});
