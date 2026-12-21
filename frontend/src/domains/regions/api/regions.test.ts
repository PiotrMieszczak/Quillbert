import { describe, expect, it } from "vitest";
import { emptyRegion } from "../model/types";
import { toRegion, toRegionBody } from "./regions";

describe("region mapping", () => {
  it("turns ids into strings and nulls into blanks the page can edit", () => {
    const region = toRegion({
      id: 3,
      parentRegionId: 2,
      name: "The Old Quarter",
      kind: "district",
      isNotable: true,
      summary: null,
      description: "Crooked streets.",
      readAloud: null,
      notes: null,
      tags: ["Urban"],
    });
    expect(region).toMatchObject({ id: "3", parentId: "2", summary: "", description: "Crooked streets.", tags: ["Urban"] });
  });

  it("sends blank text as null, trims the name and splits the tag line", () => {
    const body = toRegionBody({ ...emptyRegion("2", "district"), name: " The Old Quarter ", readAloud: "  ", tags: "Urban, Dangerous at night," });
    expect(body).toEqual({
      name: "The Old Quarter",
      kind: "district",
      parentRegionId: 2,
      isNotable: false,
      tags: ["Urban", "Dangerous at night"],
      summary: null,
      description: null,
      readAloud: null,
      notes: null,
    });
  });
});
