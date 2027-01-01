import { beforeEach, describe, expect, it, vi } from "vitest";
import { useDraftInbox } from "../domains/cast";
import { useQuestInbox } from "../domains/quests";
import { useRegionInbox } from "../domains/regions";
import { assistantTools } from "./assistantTools";

const citation = { label: "S1", documentId: "3", filename: "Paal.pdf", page: 4, heading: "Port Authority", attribution: null };
const call = (args: string, name = "open_character_draft") => ({ id: "c1", name, args, messageId: "57" });

describe("assistantTools", () => {
  beforeEach(() => useDraftInbox.setState({ chat: {}, incoming: null, unsaved: false }));

  it("shows the draft as a card under its reply, with each source's page and heading", () => {
    const result = assistantTools("c1")(call('{"name": "Selma", "portrait": true, "sources": {"name": ["S1"]}}'), [citation]);
    expect(result).toEqual({ failed: false, text: expect.stringContaining("Drafted Selma") });
    expect(useDraftInbox.getState().chat["57/c1"]).toMatchObject({
      campaignId: "c1",
      portrait: true,
      sources: { name: ["Paal.pdf, p. 4, “Port Authority”"] },
    });
    // Nothing opens on a page until the GM asks for it.
    expect(useDraftInbox.getState().incoming).toBeNull();
  });

  it("drafts a player character with stats", () => {
    const args = '{"name": "Ilsa", "isPlayer": true, "class": "Scout", "stats": {"characteristics": {"STR": 7}}}';
    expect(assistantTools("c1")(call(args), [])).toMatchObject({ failed: false });
    expect(useDraftInbox.getState().chat["57/c1"]).toMatchObject({
      draft: { isPlayer: true, profile: { class: "Scout" }, stats: { characteristics: { STR: 7 } } },
      sources: { stats: [] },
    });
  });

  it.each([
    ["an unknown tool", call("{}", "delete_campaign")],
    ["malformed JSON", call('{"name": ')],
    ["invalid arguments", call('{"name": "Selma", "hp": 3}')],
    ["stats that are not a stat block", call('{"name": "Selma", "stats": [1]}')],
  ])("shows an error and drafts nothing for %s", (_, bad) => {
    expect((assistantTools("c1")(bad, []) as { failed: boolean }).failed).toBe(true);
    expect(useDraftInbox.getState().chat).toEqual({});
  });
});

describe("assistantTools without a campaign", () => {
  it("drafts nothing", () => {
    useDraftInbox.setState({ chat: {} });
    expect(assistantTools(null)(call('{"name": "Selma"}'), [])).toMatchObject({ failed: true });
    expect(useDraftInbox.getState().chat).toEqual({});
  });
});

describe("several drafts in one reply", () => {
  it("gives each call its own card under the reply", () => {
    useDraftInbox.setState({ chat: {} });
    const run = assistantTools("c1");
    run({ id: "a", name: "open_character_draft", args: '{"name": "Yae"}', messageId: "57" }, []);
    run({ id: "b", name: "open_character_draft", args: '{"name": "Eihei"}', messageId: "57" }, []);
    expect(Object.keys(useDraftInbox.getState().chat)).toEqual(["57/a", "57/b"]);
  });

});

describe("a note to save", () => {
  it("opens under its reply, and only with a campaign and text", () => {
    const note = call('{"language": "English", "title": "The bell", "text": "It is cracked. [S1]"}', "open_note_draft");
    expect(assistantTools("c1")(note, [citation])).toEqual({ failed: false, text: "Drafted a note: The bell." });
    expect(assistantTools(null)(note, [])).toMatchObject({ failed: true });
    expect(assistantTools("c1")(call('{"title": "The bell"}', "open_note_draft"), [])).toMatchObject({ failed: true });
  });
});

describe("quest drafts", () => {
  beforeEach(() => {
    useDraftInbox.setState({ chat: {} });
    useQuestInbox.setState({ chat: {} });
  });

  it("shows a quest draft as a card under its reply, and keeps the parent and giver it named", () => {
    const args = '{"title": "The Drowned Bell", "status": "inprogress", "stepsTotal": 3, "parentTitle": "Paal", "giverName": "Selma", "sources": {"title": ["S1"]}}';
    expect(assistantTools("c1")(call(args, "open_quest_draft"), [citation])).toEqual({ failed: false, text: "Drafted The Drowned Bell." });
    expect(useQuestInbox.getState().chat["57/c1"]).toMatchObject({
      campaignId: "c1",
      quest: { title: "The Drowned Bell", status: "inprogress", stepsTotal: 3 },
      parentTitle: "Paal",
      giverName: "Selma",
      sources: { title: ["Paal.pdf, p. 4, “Port Authority”"], status: [], stepsTotal: [], parentTitle: [], giverName: [] },
    });
    // A quest draft is not an NPC draft.
    expect(useDraftInbox.getState().chat).toEqual({});
  });

  it.each([
    ["GM notes", '{"title": "Bell", "notes": "secret"}'],
    ["an unknown status", '{"title": "Bell", "status": "done"}'],
    ["too many steps", '{"title": "Bell", "stepsTotal": 100}'],
    ["no title", '{"summary": "A bell"}'],
  ])("shows an error and drafts no quest for %s", (_, args) => {
    expect((assistantTools("c1")(call(args, "open_quest_draft"), []) as { failed: boolean }).failed).toBe(true);
    expect(useQuestInbox.getState().chat).toEqual({});
  });
});

describe("place drafts", () => {
  beforeEach(() => {
    useQuestInbox.setState({ chat: {} });
    useRegionInbox.setState({ chat: {} });
  });

  it("shows a place draft as a card under its reply, and keeps the parent it named", () => {
    const args = '{"name": "The Gilded Flagon", "kind": "building", "isNotable": true, "parentName": "Port Kessel", "sources": {"name": ["S1"]}}';
    expect(assistantTools("c1")(call(args, "open_region_draft"), [citation])).toEqual({ failed: false, text: "Drafted The Gilded Flagon." });
    expect(useRegionInbox.getState().chat["57/c1"]).toMatchObject({
      campaignId: "c1",
      region: { name: "The Gilded Flagon", kind: "building", isNotable: true },
      parentName: "Port Kessel",
      sources: { name: ["Paal.pdf, p. 4, “Port Authority”"], kind: [], isNotable: [], parentName: [] },
    });
    expect(useQuestInbox.getState().chat).toEqual({});
  });

  it.each([
    ["GM secrets", '{"name": "Flagon", "notes": "secret"}'],
    ["an unknown kind", '{"name": "Flagon", "kind": "planet"}'],
    ["no name", '{"summary": "A tavern"}'],
  ])("shows an error and drafts no place for %s", (_, args) => {
    expect((assistantTools("c1")(call(args, "open_region_draft"), []) as { failed: boolean }).failed).toBe(true);
    expect(useRegionInbox.getState().chat).toEqual({});
  });

  it("shows a character's portrait on their page, or says why not", async () => {
    const rows = [
      { id: 7, name: "Selma Varde", isPlayer: false, relationship: "ally", role: null, level: null, location: null, tags: [], portraitUrl: "/p", playerProfile: null },
      { id: 8, name: "Tobias", isPlayer: true, relationship: "ally", role: null, level: null, location: null, tags: [], portraitUrl: null, playerProfile: null },
    ];
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ items: rows, nextCursor: null }), { status: 200, headers: { "Content-Type": "application/json" } }));
    const showView = vi.fn();
    const run = (name: string) => assistantTools("c1", showView)(call(JSON.stringify({ name }), "show_portrait"), []);

    expect(await run("Tobias")).toEqual({ failed: true, text: "Tobias has no portrait yet." });
    expect(await run("Nobody")).toMatchObject({ failed: true });
    expect(showView).not.toHaveBeenCalled();
    expect(await run("selma varde")).toEqual({ failed: false, text: "Opened Selma Varde’s portrait." });
    expect(showView).toHaveBeenCalledWith("npcs/7");
    expect(useDraftInbox.getState().show).toMatchObject({ id: "7", portrait: true });
    useDraftInbox.setState({ unsaved: true, show: null });
    expect(await run("Selma Varde")).toMatchObject({ failed: true });
    expect(useDraftInbox.getState().show).toBeNull();
    useDraftInbox.setState({ unsaved: false });
    vi.unstubAllGlobals();
  });
});
