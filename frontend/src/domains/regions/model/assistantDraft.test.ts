import { describe, expect, it } from "vitest";
import { parseRegionDraft, resolveRegionDraft } from "./assistantDraft";

const source = (label: string) => (label === "S1" ? "Paal.pdf, p. 4" : undefined);

describe("parseRegionDraft", () => {
  it("keeps the fields the schema offered, with sources or an idea mark", () => {
    const parsed = parseRegionDraft(
      { name: " The Gilded Flagon ", kind: "building", isNotable: true, parentName: "Port Kessel", readAloud: "Smoke and brass.", sources: { name: ["S1", "S9"] } },
      source,
    );
    if ("error" in parsed) throw new Error(parsed.error);
    expect(parsed.region).toMatchObject({ name: "The Gilded Flagon", kind: "building", isNotable: true, readAloud: "Smoke and brass.", summary: "" });
    expect(parsed.parentName).toBe("Port Kessel");
    expect(parsed.sources).toEqual({ name: ["Paal.pdf, p. 4"], kind: [], isNotable: [], parentName: [], readAloud: [] });
  });

  it("refuses what the place page doesn't take", () => {
    expect(parseRegionDraft({ name: "X", kind: "planet" }, source)).toEqual({ error: "“planet” is not a kind of place." });
    expect(parseRegionDraft({ name: "X", notes: "secret" }, source)).toEqual({ error: "The draft has a field the place page doesn’t: notes." });
    expect(parseRegionDraft({ name: "X", isNotable: "yes" }, source)).toEqual({ error: "The draft’s isNotable is not true or false." });
    expect(parseRegionDraft({ summary: "No name" }, source)).toEqual({ error: "The draft has no name." });
    expect(parseRegionDraft({ name: "x".repeat(121) }, source)).toMatchObject({ error: expect.stringContaining("120") });
  });
});

describe("resolveRegionDraft", () => {
  const parsed = (parentName: string) => {
    const draft = parseRegionDraft({ name: "The Gilded Flagon", kind: "building", parentName }, source);
    if ("error" in draft) throw new Error(draft.error);
    return draft;
  };

  it("matches the parent by exact name, ignoring case", () => {
    const { draft, parentMissing } = resolveRegionDraft(parsed("port kessel"), [{ id: "1", name: "Port Kessel" }]);
    expect(draft).toMatchObject({ parentId: "1", name: "The Gilded Flagon", kind: "building", notes: "", tags: "" });
    expect(parentMissing).toBeNull();
  });

  it("reports a parent it can't find, or can't tell apart, and never guesses", () => {
    expect(resolveRegionDraft(parsed("Port Kesel"), [{ id: "1", name: "Port Kessel" }])).toMatchObject({ draft: { parentId: null }, parentMissing: "Port Kesel" });
    expect(
      resolveRegionDraft(parsed("Market Square"), [
        { id: "1", name: "Market Square" },
        { id: "2", name: "Market Square" },
      ]),
    ).toMatchObject({ draft: { parentId: null }, parentAmbiguous: "Market Square", parentMissing: null });
  });
});
