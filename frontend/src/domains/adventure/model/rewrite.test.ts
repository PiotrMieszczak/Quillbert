import { expect, it } from "vitest";
import { adventureFromFile, leftOut, withChanges, type Change, type Outline } from "./rewrite";
import type { Review } from "./types";
import { emptyAdventure, newScene } from "./written";

const at = (page: number) => ({ pageFrom: page, pageTo: page, heading: null });
const change = (some: Partial<Change>): Change => ({ fixes: [0], part: "summary", scene: 0, title: null, text: "New.", ...some });
const review: Review = {
  documentId: "7",
  filename: "Bell.pdf",
  unreadable: 0,
  scenes: [],
  hooks: [{ title: "The bell", kind: "investigation", draw: "It rings.", missing: "a reward", quote: { text: "Who rings it?", ...at(1) } }],
  holes: [],
  endings: [{ title: "Silence", quote: { text: "It cracks.", ...at(4) } }],
  ideas: [],
};
const scene = (title: string, page: number, some = {}) => ({ title, at: at(page), purpose: "Hook", summary: `${title} in short.`, readAloud: "", words: `${title}, word for word.`, isCut: false, ...some });
const outline: Outline = {
  title: { text: "The Drowned Bell", at: at(1) },
  premise: { text: "A bell rings.", at: at(1) },
  background: { text: "A god sleeps.", at: null },
  timeline: null,
  levels: null,
  place: { text: "Saltmarket", at: at(1) },
  opening: "Forty years ago.",
  isOpeningCut: false,
  scenes: [scene("The ferry", 2, { readAloud: "Fog." }), scene("The stair", 3, { words: "x".repeat(19_700), isCut: true })],
  characters: [{ name: "osric vane", role: "ferryman" }, { name: "Brannoc", role: "his brother" }],
  factions: [],
};
const records = { characters: [{ id: "31", name: "Osric Vane" }], factions: [], regions: [{ id: "41", name: "Saltmarket" }] };

it("tells the file's text from ideas in every field, and loses nothing the file says", () => {
  const { draft, ideas, notes } = adventureFromFile(review, { outline, changes: [change({ text: "His brother's prints." })] }, ["A scholar asks."], records);
  const [ferry, stair] = draft.scenes;

  expect(draft.scenes.map(({ title }) => title)).toEqual(["The ferry", "The stair"]);
  expect(ferry.gmNotes).toContain("From your file, page 2:\n\nThe ferry, word for word.");
  // The file's words still hold the fault, so the note says which to trust.
  expect(ferry.gmNotes).toMatch(/^A fix you picked changes this scene/);
  expect(stair.gmNotes).toMatch(/The rest is in your file\.$/);
  expect(stair.gmNotes.length).toBeLessThanOrEqual(20_000);

  expect(ideas).toEqual(["background", `${ferry.id}.summary`, `${draft.hooks[1].id}.hook`]);
  expect(notes[`${ferry.id}.summary`]).toEqual({ before: "The ferry in short." });
  expect(notes[`${ferry.id}.readAloud`]).toEqual({ from: "From your file, page 2" });
  expect(notes[`${stair.id}.summary`]).toEqual({ from: "Summed up from your file, page 3" });
  expect(notes.premise).toEqual({ from: "Summed up from your file, page 1" });
  expect(notes.background).toBeUndefined();

  expect(draft).toMatchObject({ title: "The Drowned Bell", regionId: "41", endings: ["Silence"], characters: [{ id: "31", role: "ferryman" }] });
  expect(draft.hooks.map(({ text }) => text)).toEqual(["The bell. It rings.", "A scholar asks."]);
  expect(draft.notes).toContain("- Brannoc, his brother");
  expect(draft.notes).toContain("Forty years ago.");
});

it("puts each change in its place and keeps how the text read before", () => {
  const one = newScene({ title: "One", summary: "Old." });
  const two = newScene({ title: "Two", readAloud: "Fog." });
  const draft = { ...emptyAdventure(), title: "Low Tide", scenes: [one, two] };
  const filled = withChanges(draft, [
    change({ part: "scene", scene: 0, title: "A", text: "First new." }),
    change({ part: "scene", scene: 0, title: "B", text: "Second new." }),
    change({ part: "scene", scene: null, title: "Zero", text: "Before all." }),
    change({ part: "read_aloud", scene: 1, text: "Thick fog." }),
    change({ part: "timeline", scene: null, text: "Night one." }),
  ]);
  expect(filled.draft.scenes.map(({ title }) => title)).toEqual(["Zero", "One", "A", "B", "Two"]);
  expect(filled.draft.scenes[4]).toMatchObject({ id: two.id, readAloud: "Thick fog." });
  expect(filled.notes).toMatchObject({ [`${two.id}.readAloud`]: { before: "Fog." }, timeline: {} });
  expect(filled.draft.timeline).toBe("Night one.");
  expect(filled.scene).toBe(filled.draft.scenes[0].id);
  expect(draft.scenes).toEqual([one, two]);
});

it("names the fixes no change works in", () => {
  expect(leftOut({ outline: null, changes: [change({ fixes: [0, 2] })] }, 3)).toEqual([1]);
});
