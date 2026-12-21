import { describe, expect, it } from "vitest";
import { canStep, descendantsOf, emptyQuest, glyphOf, type Quest } from "./types";

const quest = (id: string, parentId: string | null): Quest => ({ ...emptyQuest(), id, parentId, title: id });

describe("quest rules", () => {
  it("draws the tile letter past a leading The", () => {
    expect(glyphOf("The drowned bell")).toBe("D");
    expect(glyphOf("  ")).toBe("?");
  });

  it("allows a step only on a tracked quest in progress with steps left", () => {
    expect(canStep({ status: "inprogress", stepsDone: 1, stepsTotal: 3 })).toBe(true);
    expect(canStep({ status: "inprogress", stepsDone: 3, stepsTotal: 3 })).toBe(false);
    expect(canStep({ status: "available", stepsDone: 0, stepsTotal: 3 })).toBe(false);
    expect(canStep({ status: "inprogress", stepsDone: 0, stepsTotal: 0 })).toBe(false);
  });

  it("finds every subquest below a quest, at any depth", () => {
    const all = [quest("a", null), quest("b", "a"), quest("c", "b"), quest("d", null)];
    expect([...descendantsOf(all, "a")].sort()).toEqual(["b", "c"]);
  });
});
