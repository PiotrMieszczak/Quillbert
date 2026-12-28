import { describe, expect, it } from "vitest";
import { applyEdit, parseSessionDraft, parseSessionEdit, sessionIdIn } from "./assistantDraft";
import { emptySession, localDay } from "./types";

const sources = (label: string) => (label === "S1" ? "Paal.pdf, p. 4" : undefined);

describe("parseSessionDraft", () => {
  it("keeps where each field came from: the GM, a source, or nowhere", () => {
    const drafted = parseSessionDraft(
      { title: "Down the Stair", playedOn: "2026-07-12", tags: ["Combat", "Pale Court, again"], log: " The Court was waiting. ", sources: { log: ["GM", "S1", "S9"], playedOn: ["GM"] } },
      sources,
    );
    expect(drafted).toEqual({
      draft: { title: "Down the Stair", playedOn: "2026-07-12", duration: "", tags: "Combat, Pale Court  again", summary: "", log: "The Court was waiting." },
      dateGiven: true,
      fields: [
        { field: "title", text: "Down the Stair", sources: [] },
        { field: "playedOn", text: "2026-07-12", sources: ["your message"] },
        { field: "tags", text: "Combat, Pale Court  again", sources: [] },
        { field: "log", text: "The Court was waiting.", sources: ["your message", "Paal.pdf, p. 4"] },
      ],
    });
  });

  it("dates a draft today when no day was given, and says so", () => {
    expect(parseSessionDraft({ title: "x", log: "y" }, sources)).toMatchObject({ draft: { playedOn: localDay() }, dateGiven: false });
  });

  it("refuses anything the page can't hold, the summary included", () => {
    for (const bad of [null, [], { log: "x" }, { title: "x", summary: "made up" }, { title: "x", playedOn: "yesterday" }, { title: "x".repeat(121) }, { title: "x", tags: "Combat" }, { title: "x", sources: [] }]) {
      expect(parseSessionDraft(bad, sources)).toHaveProperty("error");
    }
  });
});

describe("parseSessionEdit", () => {
  it("adds to the end of the log and leaves the rest alone", () => {
    const changes = parseSessionEdit({ sessionId: 3, addToLog: "Ilsa kept a ring.", sources: { addToLog: ["GM"] } }, sources);
    if ("error" in changes) throw new Error(changes.error);
    const before = { ...emptySession(), title: "The Vaults Below", log: "Three wights.\n" };
    expect(applyEdit(before, changes)).toEqual({ ...before, log: "Three wights.\n\nIlsa kept a ring." });
    expect(applyEdit({ ...before, log: "" }, changes).log).toBe("Ilsa kept a ring.");
  });

  it("refuses a rewrite of the log and an empty change", () => {
    expect(parseSessionEdit({ log: "All new" }, sources)).toHaveProperty("error");
    expect(parseSessionEdit({ sessionId: 3 }, sources)).toHaveProperty("error");
  });

  it("reads the session's number", () => {
    expect(sessionIdIn({ sessionId: 3 })).toBe("3");
    expect(sessionIdIn({})).toBeNull();
    expect(sessionIdIn({ sessionId: "The Vaults" })).toBeUndefined();
  });
});
