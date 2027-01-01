import { describe, expect, it } from "vitest";
import { isNamed, NOTE_TITLE_MAX, noteFile, noteText, noteTitle, parseNoteDraft } from "./note";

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

describe("the note's title and file", () => {
  it("starts from the question's first line, cut at a word", () => {
    expect(noteTitle("  Who is the abbot?\nAnd why?")).toBe("Who is the abbot?");
    const long = noteTitle("bell ".repeat(60));
    expect(long.length).toBeLessThanOrEqual(NOTE_TITLE_MAX);
    expect(long).toMatch(/bell…$/);
  });

  it("is a Markdown file named after the title, in any alphabet", async () => {
    const file = noteFile({ title: " Żółw i dzwon: kto/co? ", text: "Dzwon jest pęknięty.\n" });
    expect(file.name).toBe("note-żółw-i-dzwon-kto-co.md");
    expect(await file.text()).toBe("# Żółw i dzwon: kto/co?\n\nDzwon jest pęknięty.\n");
    expect(noteFile({ title: "???", text: "x" }).name).toBe("note-untitled.md");
  });

  it("is found by title, or by file name with or without the extension", () => {
    for (const name of ["Żółw i dzwon", "note-żółw-i-dzwon", "note-żółw-i-dzwon.md"]) expect(isNamed("note-żółw-i-dzwon.md", name)).toBe(true);
    expect(isNamed("Ashfall Abbey.pdf", "ashfall abbey")).toBe(true);
    expect(isNamed("Ashfall Abbey.pdf", "Abbey")).toBe(false);
    expect(isNamed("???.pdf", "!")).toBe(false);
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
