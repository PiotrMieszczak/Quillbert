import { describe, expect, it } from "vitest";
import { draftingName } from "./run";

describe("draftingName", () => {
  it("waits for the name to close before showing it", () => {
    expect(draftingName("")).toBe("a character");
    expect(draftingName('{"name": "Ya')).toBe("a character");
    expect(draftingName('{"name": "Yae \\"Red\\" Ko", "role')).toBe('Yae "Red" Ko');
  });

  it("falls back on a blank name", () => {
    expect(draftingName('{"name": "  "}')).toBe("a character");
  });
});

describe("draftingName for quests and places", () => {
  it("reads the field each tool names its record by", () => {
    expect(draftingName('{"title": "The Drowned Bell", "name": "x"', "open_quest_draft")).toBe("The Drowned Bell");
    expect(draftingName('{"summary": "A bell"', "open_quest_draft")).toBe("a quest");
    expect(draftingName('{"name": "The Gilded Flagon"', "open_region_draft")).toBe("The Gilded Flagon");
    expect(draftingName('{"kind": "building"', "open_region_draft")).toBe("a place");
  });
});
