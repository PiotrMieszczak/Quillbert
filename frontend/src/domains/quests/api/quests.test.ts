import { describe, expect, it } from "vitest";
import { emptyQuest } from "../model/types";
import { toQuest, toQuestBody } from "./quests";

describe("quest mapping", () => {
  it("turns ids into strings and nulls into blanks the page can edit", () => {
    const quest = toQuest({
      id: 4,
      parentQuestId: 1,
      title: "Bribe the archivist",
      status: "inprogress",
      summary: null,
      description: "Copies of every key.",
      reward: null,
      notes: null,
      stepsDone: 1,
      stepsTotal: 3,
      giverCharacterId: null,
      regionId: 5,
      adventureId: 6,
    });
    expect(quest).toMatchObject({ id: "4", parentId: "1", giverId: null, regionId: "5", adventureId: "6", summary: "", description: "Copies of every key." });
  });

  it("sends blank text as null, trims the title and keeps done within the total", () => {
    const body = toQuestBody({ ...emptyQuest("inprogress", "2"), title: " The Ledger ", reward: "  ", stepsDone: 5, stepsTotal: 3, giverId: "7", adventureId: "6" });
    expect(body).toEqual({
      title: "The Ledger",
      status: "inprogress",
      parentQuestId: 2,
      stepsDone: 3,
      stepsTotal: 3,
      giverCharacterId: 7,
      regionId: null,
      adventureId: 6,
      summary: null,
      description: null,
      reward: null,
      notes: null,
    });
  });
});
