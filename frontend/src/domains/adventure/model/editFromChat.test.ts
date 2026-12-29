import { beforeEach, describe, expect, it, vi } from "vitest";
import { anyUnsavedAdventure, closeDesk, deskOf, formView, NEW, openDesk, resetDesks, showAdventure, undoFill, write } from "./desk";
import { parseAdventureDraft, putAdventureInChat, type ChatAdventure } from "./draftFromChat";
import { editAdventureFromChat } from "./editFromChat";
import { emptyAdventure, newScene, type Adventure } from "./written";

const fetchAdventures = vi.hoisted(() => vi.fn());
vi.mock("../api/adventures", () => ({ fetchAdventures }));

const scene = (id: string, title: string, some: object = {}) => ({ ...newScene({ title, ...some }), id });
const adventure: Adventure = {
  ...emptyAdventure(),
  id: "7",
  sourceId: "70",
  title: "Low Tide",
  scenes: [scene("1", "The pier"), scene("2", "The ambush", { gmNotes: "SECRET", summary: "Rocks fall." }), scene("3", "The bell")],
  hooks: [{ id: "5", text: "A widow asks", kind: "social", motivation: "Duty", isProactive: true }],
};
const show = vi.fn();
const find = vi.fn(async (type: string, name: string) => (name === "Yae" && type === "character" ? [{ id: "31" }] : name === "Port Kessel" && type === "region" ? [{ id: "41" }] : name === "Twin" ? [{ id: "1" }, { id: "2" }] : []));
const ask = (args: object, openId: string | null = "7") => editAdventureFromChat("c1", args, find, openId, show);
const titles = (id = "7") => deskOf("c1", id)?.draft.scenes.map((one) => one.title);

beforeEach(() => {
  resetDesks();
  show.mockReset();
  fetchAdventures.mockReset().mockResolvedValue([adventure]);
});

describe("edit_adventure_draft", () => {
  it("adds a scene after the one named, in the form only", async () => {
    const result = await ask({ addScenes: [{ title: "The tide turns", after: "the ambush", purpose: "Setback", place: "Port Kessel" }] });
    expect(result).toEqual({ text: "Changed Low Tide on the page. Not saved yet.", failed: false });
    expect(titles()).toEqual(["The pier", "The ambush", "The tide turns", "The bell"]);
    const desk = deskOf("c1", "7")!;
    const added = desk.draft.scenes[2];
    expect(added).toMatchObject({ purpose: "Setback", regionId: "41" });
    expect(desk.scene).toBe(added.id);
    expect(desk.ideas).toContain(`${added.id}.title`);
    expect(show).toHaveBeenCalledWith("adventures/7");
    expect(anyUnsavedAdventure()).toBe(true);
  });

  it("changes, moves and removes scenes by their titles on screen", async () => {
    await ask({ changeScenes: [{ scene: "The ambush", title: "The trap", addToGmNotes: "They know." }], sceneOrder: ["The bell", "The trap"], removeScenes: ["The pier"] });
    expect(titles()).toEqual(["The bell", "The trap"]);
    expect(deskOf("c1", "7")!.draft.scenes[1].gmNotes).toBe("SECRET\n\nThey know.");
    expect(show).toHaveBeenCalledWith("adventures/7?scene=2");
  });

  it("marks only what differs from what was there", async () => {
    await ask({ title: "Low Tide", changeScenes: [{ scene: "The ambush", title: "The ambush", summary: "Rocks fall twice." }] });
    expect(deskOf("c1", "7")!.ideas).toEqual(["2.summary"]);
  });

  it("changes hooks by number, endings whole, and adds who is in it", async () => {
    await ask({ changeHooks: [{ number: 1, motivation: "Greed" }], addHooks: [{ text: "A map", kind: "exploration" }], endings: ["The bell sinks", " "], addCharacters: [{ name: "Yae", role: "the client" }] });
    const { draft } = deskOf("c1", "7")!;
    expect(draft.hooks.map(({ text, motivation, isProactive }) => [text, motivation, isProactive])).toEqual([
      ["A widow asks", "Greed", true],
      ["A map", "", false],
    ]);
    expect(draft.endings).toEqual(["The bell sinks"]);
    expect(draft.characters).toEqual([{ id: "31", role: "the client" }]);
  });

  it("says which names it could not use, and keeps the rest", async () => {
    const result = await ask({ premise: "Salt and debt.", place: "Nowhere", addFactions: [{ name: "Twin" }] });
    expect(result).toMatchObject({ failed: false, text: expect.stringContaining("nothing is named Nowhere, and 2 records are named Twin") });
    expect(deskOf("c1", "7")!.draft).toMatchObject({ premise: "Salt and debt.", regionId: null, factions: [] });
  });

  it.each([
    ["a scene that is not there", { changeScenes: [{ scene: "The docks", summary: "x" }] }],
    ["a hook that is not there", { removeHooks: [4] }],
    ["a field the form does not have", { reward: "Gold" }],
    ["a value of the wrong kind", { status: "done" }],
    ["no changes", {}],
    ["what is already there", { title: "Low Tide" }],
    ["another adventure's name", { adventure: "High Tide", premise: "x" }],
  ])("changes nothing for %s", async (_, args) => {
    expect(await ask(args)).toMatchObject({ failed: true });
    expect(deskOf("c1", "7")).toBeUndefined();
    expect(show).not.toHaveBeenCalled();
  });

  it("needs an adventure to change", async () => {
    expect(await ask({ premise: "x" }, null)).toMatchObject({ failed: true });
    expect(await ask({ adventure: "low tide", premise: "x" }, null)).toMatchObject({ failed: false });
  });

  it("fills in the one being written, before it has a title", async () => {
    openDesk("c1", NEW, emptyAdventure(["Entrance", "Setback"]));
    await ask({ title: "The Vault", changeScenes: [{ scene: "Entrance", summary: "A sealed door." }] }, NEW);
    expect(deskOf("c1", NEW)!.draft).toMatchObject({ title: "The Vault", scenes: [{ purpose: "Entrance", summary: "A sealed door." }, { purpose: "Setback" }] });
    expect(fetchAdventures).not.toHaveBeenCalled();
    expect(show).toHaveBeenCalledWith("adventures/new");
  });

  it("keeps the GM's writing under its changes, and undoes only its own", async () => {
    const mine = { ...openDesk("c1", "7", adventure).draft, premise: "My own words" };
    write("c1", "7", mine);
    await ask({ timeline: "Night one: the tide." });
    expect(deskOf("c1", "7")!.draft).toMatchObject({ premise: "My own words", timeline: "Night one: the tide." });
    undoFill("c1", "7");
    expect(deskOf("c1", "7")!.draft).toMatchObject({ premise: "My own words", timeline: "" });
  });

  it("leaves the form alone when the GM wrote while names were looked up", async () => {
    openDesk("c1", "7", adventure);
    find.mockImplementationOnce(async () => {
      write("c1", "7", { ...adventure, premise: "Typing" });
      return [{ id: "41" }];
    });
    expect(await ask({ place: "Port Kessel" })).toMatchObject({ failed: true });
    expect(deskOf("c1", "7")!.draft).toMatchObject({ premise: "Typing", regionId: null });
  });
});

describe("the form sent with a message", () => {
  it("goes only while something is unsaved, and never with GM notes", () => {
    showAdventure({ campaignId: "c1", id: "7", scene: "2" });
    expect(formView()).toEqual([]);
    openDesk("c1", "7", adventure);
    expect(formView()).toEqual([]);
    write("c1", "7", { ...adventure, notes: "SECRET", premise: "x".repeat(9000) });
    const [{ description, value }] = formView();
    expect(description).toBe("adventure_form");
    expect(value).not.toContain("SECRET");
    expect(value.length).toBeLessThan(3000);
    expect(JSON.parse(value)).toMatchObject({ title: "Low Tide", hooks: ["A widow asks"], openScene: 2, scenes: [{ title: "The pier" }, { summary: "Rocks fall." }, {}] });
    closeDesk("c1", "7");
    expect(formView()).toEqual([]);
  });

  it.each([
    ["all of it", { title: "The snare", after: "The ambush", purpose: "Setback", gmNotes: "He lies." }],
    ["its place in the line", { after: "The ambush", addScenes: [{ title: "The snare", purpose: "Setback", gmNotes: "He lies." }] }],
  ])("takes a new scene sent beside the list, %s, without renaming the adventure", async (_, args) => {
    expect((await ask(args)).failed).toBe(false);
    expect(titles()).toEqual(["The pier", "The ambush", "The snare", "The bell"]);
    expect(deskOf("c1", "7")!.draft).toMatchObject({ title: "Low Tide", scenes: [{}, {}, { purpose: "Setback", gmNotes: "He lies." }, {}] });
  });

  it("leaves out the word that opens an idea in the chat", async () => {
    await ask({ changeScenes: [{ scene: "The pier", readAloud: "Idea: Salt on the wind.", addToGmNotes: "Idea: he lies." }] });
    expect(deskOf("c1", "7")!.draft.scenes[0]).toMatchObject({ readAloud: "Salt on the wind.", gmNotes: "he lies." });
  });

  it("says when the adventure is still a draft in the chat", async () => {
    putAdventureInChat(parseAdventureDraft({ title: "Red Moon", scenes: [{ title: "One" }] }, () => undefined) as ChatAdventure, "c1", "57", "call_1");
    expect((await ask({ adventure: "red moon", title: "X" })).text).toMatch(/still a draft in this chat/);
  });
});
