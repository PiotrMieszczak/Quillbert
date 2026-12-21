import { describe, expect, it } from "vitest";
import { parseQuestDraft, resolveQuestDraft, type AssistantQuestDraft } from "./assistantDraft";

const parse = (args: object) => {
  const parsed = parseQuestDraft(args, (label) => (label === "S1" ? "Paal.pdf, p. 4" : undefined));
  if ("error" in parsed) throw new Error(parsed.error);
  return parsed;
};

describe("parseQuestDraft", () => {
  it("fills the quest's fields and marks each filled field's sources", () => {
    const drafted = parse({ title: " The Drowned Bell ", summary: "Ring it.", reward: "500 Cr", sources: { summary: ["S1", "S9"], reward: ["S9"] } });
    expect(drafted.quest).toEqual({ title: "The Drowned Bell", status: "available", summary: "Ring it.", description: "", reward: "500 Cr", stepsTotal: 0 });
    // S9 was never shown, so the reward is an idea; the title has no sources at all.
    expect(drafted.sources).toEqual({ title: [], summary: ["Paal.pdf, p. 4"], reward: [] });
  });

  it("rejects text over the form's limit", () => {
    expect(parseQuestDraft({ title: "x".repeat(121) }, () => undefined)).toHaveProperty("error");
  });
});

describe("resolveQuestDraft", () => {
  const drafted: AssistantQuestDraft = { ...parse({ title: "Find the clapper" }), parentTitle: "the drowned bell", giverName: "Selma Varde" };

  it("matches the parent and giver by exact name, ignoring case", () => {
    const { draft, parentMissing, giverMissing } = resolveQuestDraft(drafted, [{ id: "4", title: "The Drowned Bell" }], [{ id: "9", name: "Selma Varde" }]);
    expect(draft).toMatchObject({ title: "Find the clapper", parentId: "4", giverId: "9", stepsDone: 0, notes: "" });
    expect([parentMissing, giverMissing]).toEqual([null, null]);
  });

  it("reports a name it cannot match and never guesses", () => {
    const { draft, parentMissing, giverMissing } = resolveQuestDraft(drafted, [{ id: "4", title: "The Drowned Bells" }], []);
    expect(draft).toMatchObject({ parentId: null, giverId: null });
    expect([parentMissing, giverMissing]).toEqual(["the drowned bell", "Selma Varde"]);
  });
});
