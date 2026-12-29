import { beforeEach, describe, expect, it } from "vitest";
import { deskOf, NEW, openDesk, resetDesks, write } from "./desk";
import { clearAdventureDrafts, openAdventureOnPage, parseAdventureDraft, resolveAdventure, type ChatAdventure } from "./draftFromChat";
import { emptyAdventure } from "./written";

const call = {
  about: "the tide",
  language: "English",
  title: "Low Tide",
  premise: "The tide stopped going out.",
  background: "Yae sold it.",
  timeline: "The buyer comes on Friday.",
  place: "Saltmarket",
  hooks: [
    { text: "Mira’s ship lies stranded.", kind: "social", motivation: "Duty", sources: ["S1", "S9"] },
    { text: "Lights under the pier.", kind: "exploration", playerCharacter: "Tobin" },
    { text: "Smugglers attack.", kind: "combat", isProactive: true },
  ],
  scenes: [
    { title: "The docks", purpose: "Hook", summary: "The ferry burns.", place: "saltmarket", sources: ["S1"] },
    { title: "The caves", purpose: "Challenge", summary: "A trap.", place: "Salt Caves" },
  ],
  endings: ["The tide returns.", " "],
  characters: [{ name: "mira vell", role: "the one asked" }, { name: "Yae", role: "harbourmaster" }, { name: "Twin" }],
  factions: [{ name: "The Undertow", role: "the buyers" }],
  sources: { background: ["S1"] },
};
const name = (label: string) => (label === "S1" ? "Tides.pdf, p. 4" : undefined);
const parsed = (args: object = call) => parseAdventureDraft(args, name) as ChatAdventure;
const records = { characters: [{ id: "1", name: "Mira Vell" }, { id: "2", name: "Twin" }, { id: "3", name: "Twin" }], factions: [], regions: [{ id: "8", name: "Saltmarket" }] };

beforeEach(() => {
  resetDesks();
  clearAdventureDrafts();
});

describe("a drafted adventure", () => {
  it("keeps each part’s source, and counts a label nobody cited as none", () => {
    const { draft, sources } = parsed();
    expect(sources.background).toEqual(["Tides.pdf, p. 4"]);
    expect(sources.premise).toEqual([]);
    expect(draft.hooks.map(({ id }) => sources[`${id}.hook`])).toEqual([["Tides.pdf, p. 4"], [], []]);
    expect(draft.endings).toEqual(["The tide returns."]);
  });

  it("links the names the campaign has and reports the rest, never guessing between two", () => {
    const { draft, missing } = resolveAdventure(parsed(), records);
    expect(draft).toMatchObject({ regionId: "8", characters: [{ id: "1", role: "the one asked" }], factions: [], scenes: [{ regionId: "8" }, { regionId: null }] });
    expect(missing).toEqual([
      { type: "character", name: "Yae", role: "harbourmaster", twice: false },
      { type: "character", name: "Twin", role: "", twice: true },
      { type: "character", name: "Tobin", role: "", twice: false },
      { type: "faction", name: "The Undertow", role: "the buyers", twice: false },
      { type: "region", name: "Salt Caves", role: "", twice: false },
    ]);
  });

  it.each([
    ["no set of fields", [], "not a set of fields"],
    ["no title", { ...call, title: " " }, "no title"],
    ["no scenes", { ...call, scenes: [] }, "no scenes"],
    ["a field the page lacks", { ...call, notes: "x" }, "notes"],
    ["an unknown kind of hook", { ...call, hooks: [{ text: "A", kind: "romance" }] }, "romance"],
    ["scenes that are no list", { ...call, scenes: "three" }, "scenes"],
    ["text that is too long", { ...call, title: "x".repeat(121) }, "title"],
  ])("opens nothing for %s", (_, args, said) => {
    expect(parseAdventureDraft(args, name)).toEqual({ error: expect.stringContaining(said) });
  });

  it("drops what the card would not show, so nothing unseen is saved", () => {
    const { draft } = parsed({ title: "A", scenes: [{ title: "One", readAloud: "Dark.", gmNotes: "He did it." }] });
    expect(draft.scenes[0]).toMatchObject({ title: "One", readAloud: "", gmNotes: "" });
  });

  it("opens on the page with only its unsourced parts marked as ideas", () => {
    const drafted = parsed();
    const { draft } = resolveAdventure(drafted, records);
    expect(openAdventureOnPage("c1", "57/call_1", draft, drafted.sources)).toBe(true);
    const desk = deskOf("c1", NEW)!;
    expect(desk).toMatchObject({ origin: "57/call_1", draft: { title: "Low Tide" } });
    const [first, second] = draft.scenes;
    expect(desk.ideas).toEqual(expect.arrayContaining(["title", "premise", "timeline", "endings", "character.1", `${second.id}.summary`]));
    expect(desk.ideas).not.toContain("background");
    expect(desk.ideas).not.toContain(`${first.id}.summary`);
    expect(desk.ideas).not.toContain(`${draft.hooks[0].id}.hook`);
  });

  it("never replaces a new adventure the GM is writing", () => {
    openDesk("c1", NEW, emptyAdventure());
    write("c1", NEW, { ...emptyAdventure(), title: "Mine" });
    const drafted = parsed();
    expect(openAdventureOnPage("c1", "57/call_1", drafted.draft, drafted.sources)).toBe(false);
    expect(deskOf("c1", NEW)?.draft.title).toBe("Mine");
  });
});
