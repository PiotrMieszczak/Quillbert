import { beforeEach, describe, expect, it, vi } from "vitest";
import { fromCharacter, type SheetStats } from "./prefill";
import { problems } from "./types";
import { crucibleView, edit, openNew, parseEncounterDraft, resetCrucible, setMounted, setPostureFromChat, useCrucible, openEncounterDraft } from "./store";

vi.mock("../api/crucible", () => ({
  fetchCast: async () => [
    { id: "3", name: "Bram", isPlayer: true, level: 5, role: "" },
    { id: "9", name: "Grik", isPlayer: false, level: null, role: "Goblin boss" },
  ],
  fetchSheet: async (_: string, id: string) =>
    id === "3"
      ? { id, name: "Bram", isPlayer: true, level: 5, stats: { combat: { ac: 18, hp_max: 44 } } }
      : { id, name: "Grik", isPlayer: false, level: null, stats: { combat: { armor_class: 17, hit_points: "21" } } },
  runForecast: vi.fn(),
  runReplay: vi.fn(),
}));

describe("Crucible from the chat", () => {
  beforeEach(() => resetCrucible());

  it("reads only the fields the server's schema offers", () => {
    expect(parseEncounterDraft({ name: "Bridge", foes: [] })).toEqual({ error: "The encounter had no foes." });
    expect(parseEncounterDraft({ foes: [{ name: "Ogre" }] })).toEqual({ error: "The encounter had no name." });
    const parsed = parseEncounterDraft({ name: "Bridge", posture: "reckless", foes: [{ name: "Ogre", ac: 11, hp: 68, toHit: 6, damage: "2d8+4", count: 99 }] });
    expect(parsed).toMatchObject({ posture: "steady", foes: [{ name: "Ogre", count: 1, ac: 11, attack: { name: "Attack", toHit: 6, damage: "2d8+4" } }] });
  });

  it("fills setup with cast values and marks other foes as Quillbert's idea, saving nothing", async () => {
    const result = await openEncounterDraft("c1", {
      name: "Bridge",
      party: ["Bram", "Nobody"],
      foes: [{ name: "Grik" }, { name: "Goblin", count: 4, ac: 15, hp: 10, toHit: 4, damage: "1d6+2" }],
    });
    expect(result).toEqual({ failed: false, text: "Set up Bridge in Crucible. Not in Players: Nobody." });
    const { draft, saved, fromChat, tab } = useCrucible.getState();
    expect({ saved, fromChat, tab }).toEqual({ saved: null, fromChat: true, tab: "setup" });
    expect(draft!.combatants.map((c) => [c.name, c.side, c.source, c.ac, c.hp, c.count])).toEqual([
      ["Bram", "party", "sheet", 18, 44, 1],
      ["Grik", "foes", "npc", 17, 21, 1],
      ["Goblin", "foes", "idea", 15, 10, 4],
    ]);
  });

  it("never acts over the GM's unsaved edits", async () => {
    openNew();
    edit((draft) => ({ ...draft, name: "Mine" }));
    expect((await openEncounterDraft("c1", { name: "Other", foes: [{ name: "Ogre" }] })).failed).toBe(true);
    expect(setPostureFromChat({ posture: "blaze" }).failed).toBe(true);
    expect(useCrucible.getState().draft!.name).toBe("Mine");
  });

  it("describes the page only while it is on screen", () => {
    openNew();
    expect(crucibleView()).toEqual([]);
    setMounted(true);
    const [entry] = crucibleView();
    expect(entry.description).toBe("crucible_view");
    expect(JSON.parse(entry.value)).toMatchObject({ encounter: "New encounter", saved: false, posture: "steady", forecast: null });
  });
});

describe("prefill", () => {
  it("takes AC, HP, saves and attacks a sheet has, and leaves the rest to the GM", () => {
    const fighter = fromCharacter(
      { id: "4", name: "Ilse", level: 5, isPlayer: true, stats: { core: { "Armor Class": 13, HP: 27, wis_save: 4 }, gear: { attacks: [{ name: "Dagger", bonus: "+5", damage: "1d4+3 piercing" }] } } },
      "party",
      [],
    );
    expect(fighter).toMatchObject({ ac: 13, hp: 27, saves: { WIS: 4 }, attacks: [{ name: "Dagger", toHit: 5, damage: "1d4+3" }], characterId: 4, source: "sheet" });
  });
});

describe("prefill from the shipped D&D 2024 sheet", () => {
  const wizard = {
    abilities: { INT: 18, DEX: 14 },
    saves: { INT: 7, WIS: 4 },
    combat: { ac: 13, hp_max: 27, hp_current: 9, initiative: 2, attacks: [{ name: "Dagger", bonus: 5, damage: "1d4 + 2 piercing" }] },
    spellcasting: { ability: "Intelligence", save_dc: 15, attack_bonus: 7, slots: "4/3/2", spells: [{ name: "Fire Bolt", level: 0 }, { name: "Fireball", level: 3, prepared: "yes" }, { name: "Shatter", level: 2, prepared: "no" }] },
  };
  const from = (stats: SheetStats) => fromCharacter({ id: "5", name: "Oriel", level: 5, isPlayer: true, stats }, "party", []);

  it("reads saves, initiative and spellcasting too", () => {
    expect(from(wizard)).toMatchObject({
      ac: 13, hp: 27, initiative: 2, saves: { INT: 7, WIS: 4 }, attacks: [{ name: "Dagger", toHit: 5, damage: "1d4+2" }],
      spells: ["Fire Bolt", "Fireball"], spellAttack: 7, spellDc: 15, spellMod: 4, slots: { "1": 4, "2": 3, "3": 2 },
    });
    expect(from({ spellcasting: { slots: "1st: 4, 2nd: 3" } }).slots).toEqual({ "1": 4, "2": 3 });
    expect(from({ spellcasting: { slots: "ask me" } }).slots).toEqual({});
  });

  it("leaves a missing AC or HP missing, and that blocks the run", () => {
    const { hp_max: _hp, hp_current: _now, ...combat } = wizard.combat;
    const fighter = from({ ...wizard, combat });
    expect(fighter).toMatchObject({ ac: 13, hp: null });
    expect(problems({ name: "x", posture: "steady", baseSeed: 1, combatants: [fighter] })).toContain("Oriel has no HP.");
  });
});

describe("damage dice", () => {
  it("needs sides on a die but takes a flat number", async () => {
    const { validDamage } = await import("./types");
    expect([validDamage("1d0"), validDamage("2d0+3"), validDamage("5"), validDamage("1d6+2"), validDamage("1d10")]).toEqual([false, false, true, true, true]);
  });
});
