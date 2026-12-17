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
