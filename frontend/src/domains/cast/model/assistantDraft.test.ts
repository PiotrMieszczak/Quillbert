import { beforeEach, describe, expect, it } from "vitest";
import { offerDraft, parseAssistantDraft, recordCreated, showCharacter, useDraftInbox } from "./assistantDraft";

const names: Record<string, string> = { S1: "Paal.pdf, p. 4", S2: "Paal.pdf, p. 5" };
const sourceName = (label: string) => names[label];

describe("parseAssistantDraft", () => {
  it("fills the form and gives each filled field its sources or marks it an idea", () => {
    const parsed = parseAssistantDraft(
      {
        name: " Selma Varde ",
        role: "Port traffic officer",
        relationship: "enemy",
        quote: "Permits cost extra.",
        sources: { name: ["S1"], role: ["S1", "S2", "S1"], quote: ["S9"] },
      },
      sourceName,
    );
    if ("error" in parsed) throw new Error(parsed.error);
    expect(parsed.draft).toMatchObject({ name: "Selma Varde", role: "Port traffic officer", relationship: "enemy", isPlayer: false, notes: "" });
    expect(parsed.sources).toEqual({
      name: ["Paal.pdf, p. 4"],
      role: ["Paal.pdf, p. 4", "Paal.pdf, p. 5"],
      relationship: [],
      // S9 was never shown in the reply, so the quote counts as an idea.
      quote: [],
    });
  });

  it.each([
    ["no name", { role: "Clerk" }],
    ["a field the page lacks", { name: "Selma", notes: "secret" }],
    ["an unknown relationship", { name: "Selma", relationship: "rival" }],
    ["text over the limit", { name: "x".repeat(121) }],
    ["not an object", ["Selma"]],
    ["sources that are not a map", { name: "Selma", sources: ["S1"] }],
    ["a player field on an NPC", { name: "Selma", class: "Scout" }],
    ["isPlayer that is not a boolean", { name: "Selma", isPlayer: "yes" }],
  ])("refuses %s", (_, args) => {
    expect(parseAssistantDraft(args, sourceName)).toHaveProperty("error");
  });
});

describe("offerDraft", () => {
  beforeEach(() => useDraftInbox.setState({ incoming: null, unsaved: false, created: {}, show: null }));
  const draft = parseAssistantDraft({ name: "Selma" }, sourceName);

  it("hands the draft to the NPC page", () => {
    if ("error" in draft) throw new Error(draft.error);
    expect(offerDraft(draft, "c1")).toBe(true);
    expect(useDraftInbox.getState().incoming).toMatchObject({ campaignId: "c1", draft: { name: "Selma" } });
  });

  it("changes nothing while unsaved work is open", () => {
    if ("error" in draft) throw new Error(draft.error);
    useDraftInbox.getState().setUnsaved(true);
    expect(offerDraft(draft, "c1")).toBe(false);
    expect(useDraftInbox.getState().incoming).toBeNull();
  });
});

describe("recordCreated and showCharacter", () => {
  beforeEach(() => useDraftInbox.setState({ incoming: null, unsaved: false, created: {}, show: null }));

  it("remembers which message drafted a created character", () => {
    recordCreated("57", "9");
    expect(useDraftInbox.getState().created).toEqual({ "57": "9" });
  });

  it("shows a character unless unsaved work is open", () => {
    expect(showCharacter("9", false)).toBe(true);
    expect(useDraftInbox.getState().show).toMatchObject({ id: "9", isPlayer: false });
    useDraftInbox.setState({ show: null, unsaved: true });
    expect(showCharacter("9", false)).toBe(false);
    expect(useDraftInbox.getState().show).toBeNull();
  });
});

describe("parseAssistantDraft stats and portrait", () => {
  it("keeps the stats and the portrait wish; stats without a source are an idea", () => {
    const parsed = parseAssistantDraft({ name: "Selma", portrait: true, stats: { skills: { skills: [{ name: "Pilot", level: 2 }] } } }, sourceName);
    if ("error" in parsed) throw new Error(parsed.error);
    expect(parsed.portrait).toBe(true);
    expect(parsed.draft.stats).toEqual({ skills: { skills: [{ name: "Pilot", level: 2 }] } });
    expect(parsed.sources.stats).toEqual([]);
  });

  it.each([
    ["a portrait that is not a boolean", { name: "Selma", portrait: "yes" }],
    ["stats that are not sections", { name: "Selma", stats: { STR: 7 } }],
  ])("refuses %s", (_, args) => {
    expect(parseAssistantDraft(args, sourceName)).toHaveProperty("error");
  });
});
