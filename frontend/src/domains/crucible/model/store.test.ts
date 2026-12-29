import { beforeEach, describe, expect, it, vi } from "vitest";
import { runForecast, runReplay } from "../api/crucible";
import { fromCharacter, type SheetStats } from "./prefill";
import { blankFighter, fullHp, missingStats, problems, validDamage, type Encounter, type Fight, type Forecast } from "./types";
import { crucibleView, discard, edit, enterCampaign, isUnsaved, markSaved, openNew, openSaved, parseEncounterDraft, replay, rereadFromChat, rereadSheets, resetCrucible, run, setDifficultyFromChat, setMounted, setPostureByHand, setPostureFromChat, setupKey, useCrucible, openEncounterDraft } from "./store";

vi.mock("../api/crucible", () => ({
  fetchCast: async () => [
    { id: "3", name: "Bram", isPlayer: true, level: 5, role: "" },
    { id: "9", name: "Grik", isPlayer: false, level: null, role: "Goblin boss" },
    { id: "8", name: "Lena", isPlayer: true, level: null, role: "" },
    { id: "12", name: "Voss", isPlayer: false, level: null, role: "" },
  ],
  fetchSheet: async (_: string, id: string) =>
    id === "8"
      ? { id, name: "Lena", isPlayer: true, level: null, stats: { characteristics: { STR: 7, DEX: 10, END: 8, INT: 9 }, skills: { gun_combat_slug: 1 } } }
      : id === "12"
      ? { id, name: "Voss", isPlayer: false, level: null, stats: { characteristics: { STR: 9 } } }
      : id === "3"
      ? { id, name: "Bram", isPlayer: true, level: 5, stats: { combat: { ac: 18, hp_max: 44 } } }
      : { id, name: "Grik", isPlayer: false, level: null, stats: { combat: { armor_class: 17, hit_points: "21" } } },
  runForecast: vi.fn(),
  runReplay: vi.fn(),
  fetchDifficulty: async () => ({
    budget: { "1": [50, 75, 100], "5": [500, 750, 1100] },
    creatures: [
      { cr: "1/4", xp: 50, ac: [5, 18], hp: [5, 33], damage: [2, 12] },
      { cr: "3", xp: 700, ac: [6, 19], hp: [27, 120], damage: [6, 36] },
    ],
    credit: "SRD 5.2.1",
  }),
}));

describe("Crucible sizes a fight from the chat", () => {
  beforeEach(() => resetCrucible());
  const goblins = { name: "Goblin", cr: "1/4", ac: 15, hp: 10, attacks: [{ name: "Scimitar", toHit: 4, damage: "1d6+2" }] };
  const open = (more: object = {}, foes: object[] = [{ ...goblins, count: 12 }]) => openEncounterDraft("c1", { name: "Ford", party: ["Bram"], foes, ...more });
  const goblinCount = () => useCrucible.getState().draft!.combatants[1].count;

  it("says the SRD size, and when it is not the one Quillbert aimed for", async () => {
    expect((await open({ difficulty: "moderate" })).text).toBe("Set up Ford in Crucible. By the SRD: Moderate · 600 of 750 XP.");
    expect((await open({ difficulty: "high" })).text).toContain("That is not the High fight Quillbert aimed for.");
    // Sized by the GM's own rule, so the SRD's count is only shown beside it.
    expect((await open({ difficulty: "high", rule: "Count one extra PC." })).text).not.toContain("aimed for");
    expect(useCrucible.getState().sizedBy).toBe("Count one extra PC.");
  });

  it("resizes on screen, leaves the GM's own edits alone, and never saves", async () => {
    await open();
    expect(await setDifficultyFromChat({ difficulty: "low" })).toMatchObject({ failed: false, text: "Resized to Low · 500 of 500 XP: Goblin ×10." });
    expect(goblinCount()).toBe(10);
    expect(useCrucible.getState()).toMatchObject({ saved: null, handEdits: false });
    expect((await setDifficultyFromChat({ difficulty: "low" })).text).toContain("nothing changed");
    edit((draft) => ({ ...draft, name: "Mine" }));
    expect((await setDifficultyFromChat({ difficulty: "high" })).failed).toBe(true);
    expect(goblinCount()).toBe(10);
  });

  it("asks for a missing CR, and says when these foes cannot fit", async () => {
    await open({}, [{ name: "Shade", ac: 12, hp: 20 }]);
    expect((await setDifficultyFromChat({ difficulty: "high" })).text).toBe("Give Shade a CR first: the budget is spent on it.");
    await open({}, [{ name: "Ogre", cr: "3", count: 1 }]);
    expect((await setDifficultyFromChat({ difficulty: "low" })).text).toContain("needs other foes");
    expect((await setDifficultyFromChat({ difficulty: "deadly" })).failed).toBe(true);
  });

  it("tells Quillbert the size on screen, and a CR changes no forecast", async () => {
    setMounted(true);
    await open({ rule: "Count one extra PC [S1]." });
    expect(JSON.parse(crucibleView()[0].value).difficulty).toMatchObject({ rule: "Count one extra PC.", level: "moderate", xp: 600, budget: [500, 750, 1100], odd: [] });
    const before = setupKey(useCrucible.getState().draft!);
    edit((draft) => ({ ...draft, combatants: draft.combatants.map((c) => (c.side === "foes" ? { ...c, cr: "3" } : c)) }));
    expect(setupKey(useCrucible.getState().draft!)).toBe(before);
  });

  it("takes a CR for a cast foe as Quillbert's idea, and drops one that does not exist", async () => {
    await open({}, [{ name: "Grik", cr: "3" }, { ...goblins, cr: "31" }]);
    expect(useCrucible.getState().draft!.combatants.slice(1).map((c) => [c.name, c.cr, c.source])).toEqual([["Grik", "3", "idea"], ["Goblin", null, "idea"]]);
  });
});

describe("Crucible from the chat", () => {
  beforeEach(() => resetCrucible());

  it("reads only the fields the server's schema offers", () => {
    expect(parseEncounterDraft({ name: "Bridge", foes: [] })).toEqual({ error: "The encounter had no foes." });
    expect(parseEncounterDraft({ foes: [{ name: "Ogre" }] })).toEqual({ error: "The encounter had no name." });
    const boarder = { name: "Pirate", strength: 7, weapons: [{ name: "Cutlass", melee: true, damage: "2D" }] };
    const counts = (foes: object[]) => {
      const draft = parseEncounterDraft({ name: "Boarding", foes }, "traveller");
      return "error" in draft ? draft.error : draft.foes.map((f) => f.count);
    };
    expect(counts([{ ...boarder, count: 3 }, { ...boarder, count: 3 }, { ...boarder, count: 3 }])).toEqual([3]);
    expect(counts([{ ...boarder, count: 3 }, boarder, { ...boarder, name: "pirate" }])).toEqual([3]);
    expect(counts([boarder, boarder, boarder])).toEqual([3]);
    // The two shapes the real model sent (#292): a bare name, and a second weapon as a second foe.
    expect(counts([{ ...boarder, count: 3 }, { name: "Pirate" }])).toEqual([3]);
    expect(counts([{ name: "Pirate" }, boarder, { name: "Pirate" }])).toEqual([3]);
    const armed = parseEncounterDraft({ name: "Boarding", foes: [{ ...boarder, count: 3 }, { ...boarder, weapons: [{ name: "Pistol", damage: "3D-3" }], count: 1 }] }, "traveller");
    expect("error" in armed ? armed : armed.foes.map((f) => [f.count, f.traveller?.weapons.map((w) => w.name)])).toEqual([[3, ["Cutlass", "Pistol"]]]);
    expect(counts([boarder, { ...boarder, weapons: [{ name: "Pistol", damage: "3D-3" }] }])).toEqual([1]);
    const both = parseEncounterDraft({ name: "Boarding", foes: [{ ...boarder, count: 3, weapons: [...boarder.weapons, { name: "Pistol", skill: 1, damage: "3D-3" }] }] }, "traveller");
    expect("error" in both ? both : both.foes[0].traveller?.weapons).toEqual([{ name: "Cutlass", skill: 0, melee: true, damage: "2D" }, { name: "Pistol", skill: 1, melee: false, damage: "3D-3" }]);
    // Another name or other stats is another foe.
    expect(counts([{ ...boarder, count: 2 }, { ...boarder, strength: 12, count: 1 }, { ...boarder, name: "Captain" }])).toEqual([2, 1, 1]);
    const ogres = parseEncounterDraft({ name: "Ford", foes: [{ name: "Ogre", ac: 11, hp: 68, attacks: [{ toHit: 6, damage: "2d8+4" }], count: 2 }, { name: "Ogre" }, { name: "Goblin", count: 4 }] });
    expect("error" in ogres ? ogres : ogres.foes.map((f) => [f.name, f.count, f.attacks.length])).toEqual([["Ogre", 2, 1], ["Goblin", 4, 0]]);
    const parsed = parseEncounterDraft({ name: "Bridge", posture: "reckless", foes: [{ name: "Ogre", ac: 11, hp: 68, attacks: [{ toHit: 6, damage: "2d8+4" }], count: 99 }] });
    expect(parsed).toMatchObject({ posture: "steady", foes: [{ name: "Ogre", count: 1, ac: 11, attacks: [{ name: "Attack", toHit: 6, damage: "2d8+4" }] }] });
  });

  it("fills setup with cast values and marks other foes as Quillbert's idea, saving nothing", async () => {
    const result = await openEncounterDraft("c1", {
      name: "Bridge",
      party: ["Bram", "Nobody"],
      foes: [{ name: "Grik" }, { name: "Goblin", count: 4, ac: 15, hp: 10, attacks: [{ name: "Scimitar", toHit: 4, damage: "1d6+2" }, { name: "Shortbow", toHit: 4, damage: "1d6+2" }] }],
    });
    expect(result).toEqual({ failed: false, text: "Set up Bridge in Crucible. Not in Players: Nobody." });
    const { draft, saved, fromChat, tab } = useCrucible.getState();
    expect({ saved, fromChat, tab }).toEqual({ saved: null, fromChat: true, tab: "setup" });
    expect(draft!.combatants.map((c) => [c.name, c.side, c.source, c.ac, c.hp, c.count])).toEqual([
      ["Bram", "party", "sheet", 18, 44, 1],
      ["Grik", "foes", "npc", 17, 21, 1],
      ["Goblin", "foes", "idea", 15, 10, 4],
    ]);
    expect(draft!.combatants[2].attacks.map((a) => a.name)).toEqual(["Scimitar", "Shortbow"]);
    // Values Quillbert left out are asked for, never made up.
    await openEncounterDraft("c1", { name: "Ford", foes: [{ name: "Ogre", attacks: [{ name: "Club", toHit: 6, damage: "2d8+4" }] }] });
    expect(useCrucible.getState().draft!.combatants[0]).toMatchObject({ ac: null, hp: null, source: "idea" });
  });

  it("gives a foe the spells Quillbert listed, and works out the rest of its casting", async () => {
    const magic = { spells: ["Fire Bolt", "Fireball", 7, ""], saveDc: 17, casterLevel: 18, slots: { "3": 3, "5": 2, "9": 40, x: 1 } };
    await openEncounterDraft("c1", { name: "Tower", foes: [{ name: "Archmage", ac: 17, hp: 170, ...magic }, { name: "Archmage" }, { name: "Grik", ...magic }, { name: "Ogre", ac: 11, hp: 60, saveDc: 17 }] });
    const [mage, grik, ogre] = useCrucible.getState().draft!.combatants;
    // DC 17 at level 18: proficiency +6 and a modifier of +3.
    expect(mage).toMatchObject({ level: 18, spells: ["Fire Bolt", "Fireball"], slots: { "3": 3, "5": 2 }, spellDc: 17, spellAttack: 9, spellMod: 3 });
    // The sheet gives Grik no spells, so these are Quillbert's idea (BND-008).
    expect(grik).toMatchObject({ ac: 17, spells: ["Fire Bolt", "Fireball"], level: 18, source: "idea" });
    expect(missingStats(mage)).toEqual([]);
    // Numbers Quillbert left out are asked for, never made up.
    await openEncounterDraft("c1", { name: "Tower", foes: [{ name: "Priest", ac: 13, hp: 27, spells: ["Sacred Flame"] }] });
    expect(missingStats(useCrucible.getState().draft!.combatants[0])).toEqual(["caster level", "spell attack", "save DC"]);
    // No spells: a DC alone makes nobody a caster.
    expect(ogre).toMatchObject({ spells: [], level: 0, spellDc: 10 });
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

describe("reading the sheets again", () => {
  beforeEach(() => resetCrucible());
  const open = (more = {}) => {
    enterCampaign("c1");
    const bram = { ...blankFighter("party", "Bram", []), hp: 1, attacks: [{ name: "Sword", toHit: 7, damage: "1d8" }], characterId: 3, source: "sheet" as const };
    openSaved({ id: "1", name: "Bridge", posture: "blaze", baseSeed: 5, engineVersion: "0.1", combatants: [{ ...bram, ...more }, { ...blankFighter("foes", "Goblin", ["bram"]), count: 4 }] });
  };

  it("takes the sheet's values, keeps what it lacks, and leaves the rest of the fight alone", async () => {
    open();
    expect(await rereadSheets()).toEqual({ read: 1, failed: [] });
    const { draft, saved, handEdits } = useCrucible.getState();
    expect(draft!.combatants[0]).toMatchObject({ key: "bram", ac: 18, hp: 44, level: 5, attacks: [{ name: "Sword" }] });
    expect(draft!.combatants[1]).toMatchObject({ name: "Goblin", count: 4 });
    expect([draft!.posture, draft!.baseSeed, saved!.combatants[0].hp, handEdits]).toEqual(["blaze", 5, 1, true]);
  });

  it("keeps every value the sheet says nothing about", async () => {
    const typed = { level: 9, initiative: 3, saves: { WIS: 6 }, multiattack: 2, multiattackFrom: "", spells: ["Fireball"], slots: { "3": 2 }, spellAttack: 8, spellDc: 16, spellMod: 4, features: ["Lucky"] };
    open(typed);
    await rereadSheets();
    // Bram's sheet has only AC, HP and a level.
    expect(useCrucible.getState().draft!.combatants[0]).toMatchObject({ ...typed, ac: 18, hp: 44, level: 5 });
  });

  it("works from the chat, but never over the GM's unsaved edits", async () => {
    open();
    expect(await rereadFromChat()).toEqual({ failed: false, text: "Read 1 sheet again." });
    expect(useCrucible.getState().handEdits).toBe(false);
    expect(isUnsaved(useCrucible.getState())).toBe(true);
    edit((draft) => ({ ...draft, name: "Mine" }));
    expect((await rereadFromChat()).failed).toBe(true);
  });

  it("tells Quillbert what keeps the fight from running", () => {
    open({ hp: null });
    setMounted(true);
    expect(JSON.parse(crucibleView()[0].value).missing).toContain("Bram has no HP.");
  });
});

describe("Crucible's results after the setup changes (#302)", () => {
  const sent = () => JSON.parse(crucibleView()[0].value).forecast as { stale: boolean; ranPosture: string | null; counts: { tpk: number } } | null;
  // Each posture loses a different number of fights, so a mix-up shows.
  const LOST = { steady: 1000, conserve: 700, blaze: 400 };
  let stored: Encounter;

  beforeEach(async () => {
    vi.mocked(runForecast).mockImplementation(async (_c, _id, draft) => ({ fights: 1000, counts: { tpk: { n: LOST[draft.posture] } }, deaths: 1000, medianRounds: 4, kept: [], notModelled: [] }) as unknown as Forecast);
    vi.mocked(runReplay).mockResolvedValue({ outcome: "tpk", rounds: 4, events: [] } as unknown as Fight);
    resetCrucible();
    enterCampaign("c1");
    setMounted(true);
    openNew();
    const fighter = (side: "party" | "foes", name: string) => ({ ...blankFighter(side, name, []), attacks: [{ name: "Blade", toHit: 3, damage: "1d6" }] });
    edit((draft) => ({ ...draft, combatants: [fighter("party", "Bram"), fighter("foes", "Ogre")] }));
    stored = { ...useCrucible.getState().draft!, id: "1", engineVersion: "0.1" };
    markSaved(stored);
    expect(await run()).toBeNull();
  });

  it("still sends results the page shows as out of date, marked with the posture they ran on", () => {
    expect(sent()).toMatchObject({ stale: false, ranPosture: null, counts: { tpk: 1000 } });
    setPostureByHand("blaze");
    expect(sent()).toMatchObject({ stale: true, ranPosture: "steady", counts: { tpk: 1000 } });
  });

  it("brings a setup's own results back when the GM returns to it, however they do", async () => {
    const back = () => expect(sent()).toMatchObject({ stale: false, counts: { tpk: 1000 } });
    const away = async () => {
      setPostureByHand("blaze");
      await run();
      expect(sent()).toMatchObject({ stale: false, counts: { tpk: 400 } });
    };
    await away();
    setPostureByHand("steady");
    back();
    await away();
    discard();
    back();
    await away();
    openSaved(stored);
    back();
    expect(setPostureFromChat({ posture: "blaze" }).failed).toBe(false);
    expect(sent()).toMatchObject({ stale: false, counts: { tpk: 400 } });
  });

  it("closes a replay of the other setup's fight", async () => {
    setPostureByHand("blaze");
    await run();
    await replay(3);
    expect(setPostureFromChat({ posture: "steady" }).failed).toBe(true); // hand edits
    setPostureByHand("steady");
    expect(useCrucible.getState()).toMatchObject({ replay: null, tab: "forecast" });
  });

  it("says nothing ran on a setup that never did, and forgets results with the campaign", () => {
    openNew();
    expect(sent()).toBeNull();
    enterCampaign("c2");
    openSaved(stored);
    expect(sent()).toBeNull();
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

describe("Traveller", () => {
  beforeEach(() => resetCrucible());
  const from = (stats: SheetStats) => fromCharacter({ id: "8", name: "Lena", level: null, isPlayer: true, stats }, "party", [], "traveller");
  const weapon = (name: string, range?: string, damage = "3D") => ({ name, damage, ...(range && { range }) });

  it("reads characteristics, Protection and each weapon's skill from the shipped sheet", () => {
    const lena = from({
      characteristics: { STR: 7, DEX: 10, END: 8, INT: 9 },
      skills: { gun_combat_slug: 1, recon: 2 },
      combat: { armour: "Cloth", protection: 8, weapons: [weapon("Rifle", "250m"), weapon("Laser pistol", "20m", "3D + 3"), weapon("Blade", "Melee", "2D"), weapon("Launcher", "Shoulder", "special")] },
    });
    expect(lena).toMatchObject({ ac: null, hp: null, attacks: [], source: "sheet", characterId: 8 });
    expect(lena.traveller).toEqual({
      strength: 7, dexterity: 10, endurance: 8, intellect: 9, protection: 8, unarmed: -3,
      weapons: [
        { name: "Rifle", melee: false, skill: 1, damage: "3D" },
        // One gun speciality trained: the others are at 0. No melee skill at all is untrained.
        { name: "Laser pistol", melee: false, skill: 0, damage: "3D+3" },
        { name: "Blade", melee: true, skill: -3, damage: "2D" },
        { name: "Launcher", melee: false, skill: -3, damage: "" },
      ],
    });
    expect(missingStats(lena)).toEqual(["damage for Launcher"]);
    expect(fullHp(lena)).toBe(25);
  });

  it("reads skills from the sheet's own list too, and asks when damage is words", () => {
    const { traveller } = from({
      skills: { skills: [{ name: "Gun Combat", speciality: "Slug", level: 2 }, { name: "Melee", speciality: "Whip", level: 1 }] },
      combat: { weapons: [weapon("Rifle"), weapon("Broadsword", undefined, "4D"), weapon("Net", "5m", "depends on size"), weapon("Stunner", "5m", "kinetic")] },
    });
    expect(traveller!.weapons).toEqual([
      { name: "Rifle", melee: false, skill: 2, damage: "3D" },
      { name: "Broadsword", melee: true, skill: 0, damage: "4D" },
      { name: "Net", melee: false, skill: 2, damage: "" },
      { name: "Stunner", melee: false, skill: 2, damage: "" },
    ]);
  });

  it("fights bare-handed without a weapon, but never without characteristics", () => {
    const draft = (c: ReturnType<typeof from>) => ({ name: "x", posture: "steady" as const, baseSeed: 1, combatants: [c, blankFighter("foes", "Raider", [], "traveller")] });
    expect(problems(draft(from({ characteristics: { STR: 7, DEX: 8, END: 8 } })))).toEqual([]);
    expect(problems(draft(from({ characteristics: { STR: 7 } })))).toEqual(["Lena has no DEX, END."]);
  });

  it("knows Traveller dice from D&D's", () => {
    expect(["3D-3", "2D", "D3", "2d6+2", "5"].every((d) => validDamage(d, "traveller"))).toBe(true);
    expect(["", "2DD", "0D", "2D 3", "1d8"].some((d) => validDamage(d, "traveller"))).toBe(false);
  });

  it("opens Quillbert's encounter in the system's own stat block", async () => {
    const args = { name: "Paal", posture: "blaze", party: ["Lena"], foes: [{ name: "Voss", dexterity: 8, endurance: 6, protection: 4, weapons: [{ name: "Autopistol", damage: "3D-3" }] }, { name: "Raider", count: 3, strength: 8, protection: 5, ac: 15, toHit: 4, weapons: [{ damage: "1d8" }] }] };
    expect((await openEncounterDraft("c1", args, "traveller")).failed).toBe(false);
    const { combatants } = useCrucible.getState().draft!;
    expect(combatants.map((c) => [c.name, c.source, c.ac, c.attacks.length])).toEqual([["Lena", "sheet", null, 0], ["Voss", "idea", null, 0], ["Raider", "idea", null, 0]]);
    expect(combatants[1].traveller).toMatchObject({ strength: 9, dexterity: 8, endurance: 6, protection: 4, weapons: [{ name: "Autopistol", skill: 0, damage: "3D-3" }] });
    // D&D dice are not Traveller's: setup asks for that weapon's damage.
    expect(missingStats(combatants[2])).toEqual(["damage for Weapon"]);
    expect(setPostureFromChat({ posture: "blaze" }).failed).toBe(true);
    setMounted(true);
    expect(JSON.parse(crucibleView()[0].value).posture).toBeNull();
  });

  it("counts a saved encounter as saved whatever order its fields come back in", () => {
    enterCampaign("c1", "traveller");
    openNew();
    edit((draft) => ({ ...draft, combatants: [from({ characteristics: { STR: 7, DEX: 8, END: 8 }, combat: { weapons: [weapon("Rifle")] } })] }));
    const flip = (value: unknown): unknown =>
      Array.isArray(value) ? value.map(flip) : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).reverse().map(([k, v]) => [k, flip(v)])) : value;
    const { draft } = useCrucible.getState();
    markSaved({ ...(flip(draft) as typeof draft)!, id: "1", engineVersion: "0.1" });
    expect(isUnsaved(useCrucible.getState())).toBe(false);
  });

  it("replaces D&D stand-ins in an older saved encounter with the sheet's values", async () => {
    enterCampaign("c1", "traveller");
    const old = { ...blankFighter("party", "Lena", []), characterId: 8 };
    const foe = blankFighter("foes", "Raider", []);
    openSaved({ id: "1", name: "Paal", posture: "steady", baseSeed: 1, engineVersion: "0.1", combatants: [old, foe] });
    expect(useCrucible.getState().draft!.combatants[0]).toMatchObject({ ac: null, hp: null, traveller: { strength: null } });
    await vi.waitFor(() => expect(useCrucible.getState().draft!.combatants[0].traveller).toMatchObject({ strength: 7, dexterity: 10 }));
    expect(missingStats(useCrucible.getState().draft!.combatants[1])).toEqual(["STR", "DEX", "END"]);
  });
});
