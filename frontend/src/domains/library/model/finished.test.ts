import { describe, expect, it } from "vitest";
import { finishedNotice, finishedSince } from "./finished";
import type { LibraryDocument } from "./types";

const doc = (id: string, status: LibraryDocument["status"], meta = ""): LibraryDocument => ({
  id, name: `${id}.pdf`, isNote: false, kind: "PDF", pages: 1, meta, status, progress: 0, systems: [],
});

describe("finishedSince", () => {
  it("reports only a status seen changing to an end state", () => {
    const before = [doc("a", "Processing"), doc("b", "Queued"), doc("c", "Indexed"), doc("d", "Processing"), doc("e", "Queued")];
    const now = [doc("a", "Indexed"), doc("b", "Failed"), doc("c", "Indexed"), doc("d", "Awaiting OCR"), doc("e", "Processing"), doc("new", "Indexed")];
    expect(finishedSince(before, now).map(({ document, outcome }) => [document.id, outcome])).toEqual([
      ["a", "ready"],
      ["b", "failed"],
      ["d", "needsOcr"],
    ]);
  });
});

describe("finishedNotice", () => {
  it("names one document, with the server's reason when it failed, and counts several", () => {
    expect(finishedNotice("ready", [doc("a", "Indexed")])).toEqual({ title: "a.pdf is ready" });
    expect(finishedNotice("ready", [doc("a", "Indexed"), doc("b", "Indexed")])).toEqual({ title: "2 documents are ready" });
    expect(finishedNotice("failed", [doc("a", "Failed", "The file is encrypted.")]).detail).toBe("The file is encrypted.");
  });
});
