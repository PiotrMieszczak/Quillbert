import { describe, expect, it } from "vitest";
import { ancestorsOf, descendantsOf, kindInside, notableUnder, splitTags, type Region } from "./types";

const place = (id: string, parentId: string | null, isNotable = false): Region => ({
  id,
  parentId,
  name: `Place ${id}`,
  kind: "site",
  isNotable,
  summary: "",
  description: "",
  readAloud: "",
  notes: "",
  tags: [],
});

// 1 > 2 > 3 > 4 (notable), 2 > 5 (notable), 1 > 6
const world = [place("1", null), place("2", "1"), place("3", "2"), place("4", "3", true), place("5", "2", true), place("6", "1")];

describe("region tree", () => {
  it("walks up to the outermost place first", () => {
    expect(ancestorsOf(world, "4").map((r) => r.id)).toEqual(["1", "2", "3"]);
    expect(ancestorsOf(world, "1")).toEqual([]);
  });

  it("lists everything below in tree order", () => {
    expect(descendantsOf(world, "1").map((r) => r.id)).toEqual(["2", "3", "4", "5", "6"]);
  });

  it("finds notable places at any depth and says where the deeper ones sit", () => {
    const found = notableUnder(world, "2");
    expect(found.map(({ region, within }) => [region.id, within?.id ?? null])).toEqual([
      ["4", "3"],
      ["5", null],
    ]);
  });

  it("suggests a smaller kind inside a bigger one", () => {
    expect(kindInside("realm")).toBe("settlement");
    expect(kindInside(undefined)).toBe("site");
  });

  it("splits a typed tag line", () => {
    expect(splitTags(" Urban, ,Dangerous at night ")).toEqual(["Urban", "Dangerous at night"]);
  });
});
