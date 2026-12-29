import { describe, expect, it } from "vitest";
import { dice, fromCharacter, type SheetStats } from "./prefill";
import { blankFighter, missingStats, problems } from "./types";

const from = (stats: SheetStats, more: { level?: number; className?: string; isPlayer?: boolean } = {}) =>
  fromCharacter({ id: "13", name: "Borys", level: null, isPlayer: true, stats, ...more }, "party", []);

// The three sheets of the fight that was lost 1,000 times (#294), as Quillbert wrote them.
const SLOTS = "1. poziom: 4; 2. poziom: 3; 3. poziom: 3; 4. poziom: 3; 5. poziom: 2; 6. poziom: 1; 7. poziom: 1; 8. poziom: 1; 9. poziom: 1";
const ALL_SLOTS = { 1: 4, 2: 3, 3: 3, 4: 3, 5: 2, 6: 1, 7: 1, 8: 1, 9: 1 };
const spell = (name: string, prepared = "Przygotowane") => ({ name, prepared });
const borys: SheetStats = {
  abilities: { STR: 20, DEX: 14, CON: 18, INT: 10, WIS: 12, CHA: 10 },
  saves: { STR: 11, DEX: 2, CON: 4, INT: 0, WIS: 1, CHA: 0 },
  combat: { ac: 20, hp_max: 180, hit_dice: "17k10+68", initiative: 2, proficiency_bonus: 6, attacks: [{ name: "Wielki miecz", bonus: 11, damage: "2k6+5 cięte" }, { name: "Ciężka kusza", bonus: 8, damage: "1k10+2 przebijające" }] },
  features: { features: [{ name: "Mistrz Bitwy" }, { name: "Niezłomny" }, { name: "Drugi Oddech" }] },
};
const mira: SheetStats = {
  abilities: { STR: 8, DEX: 14, CON: 16, INT: 20, WIS: 14, CHA: 10 },
  saves: { STR: -1, DEX: 2, CON: 3, INT: 11, WIS: 2, CHA: 0 },
  combat: { ac: 15, hp_max: 104, hit_dice: "17k6+51", initiative: 2, proficiency_bonus: 6, attacks: [{ name: "Promień mrozu", bonus: 11, damage: "4k8 zimna" }, { name: "Sztylet", bonus: 8, damage: "1k4+2 kłute" }] },
  spellcasting: { ability: "Inteligencja", save_dc: 19, attack_bonus: 11, slots: SLOTS, spells: [spell("Kula ognia"), spell("Dezintegracja"), spell("Życzenie"), spell("Promień mrozu", "Sztuczka")] },
};
const odran: SheetStats = {
  abilities: { STR: 14, DEX: 10, CON: 18, INT: 10, WIS: 20, CHA: 12 },
  saves: { STR: 2, DEX: 0, CON: 4, INT: 0, WIS: 11, CHA: 1 },
  combat: { ac: 18, hp_max: 139, hit_dice: "17k8+68", initiative: 0, proficiency_bonus: 6, attacks: [{ name: "Młot bojowy", bonus: 8, damage: "1k8+2 obuchowe" }, { name: "Płomień Święty", bonus: 19, damage: "4k8 promienne" }] },
  spellcasting: { ability: "Mądrość", save_dc: 19, attack_bonus: 11, slots: SLOTS, spells: [spell("Leczenie ran"), spell("Uzdrawiające słowo"), spell("Pełne uzdrowienie")] },
};

describe("a Polish D&D sheet", () => {
  // The same three fighters win the reported fight in backend/tests/domain/combat/test_sheet_values.py.
  it("gives a fighter the damage, level, attacks and features it has", () => {
    expect(from(borys, { className: "Wojownik" })).toMatchObject({
      ac: 20,
      hp: 180,
      level: 17,
      initiative: 2,
      saves: borys.saves,
      multiattack: 3,
      multiattackFrom: "Wojownik 17",
      attacks: [{ name: "Wielki miecz", toHit: 11, damage: "2d6+5" }, { name: "Ciężka kusza", toHit: 8, damage: "1d10+2" }],
      features: ["Mistrz Bitwy", "Niezłomny", "Drugi Oddech"],
    });
  });

  it("gives a caster its spells, every slot, and the ability behind them", () => {
    const casting = { level: 17, slots: ALL_SLOTS, spellMod: 5, spellAttack: 11, spellDc: 19, multiattack: 1, multiattackFrom: "" };
    expect(from(mira, { className: "Czarodziejka" })).toMatchObject({ ...casting, spells: ["Kula ognia", "Dezintegracja", "Życzenie", "Promień mrozu"], attacks: [{ damage: "4d8" }, { damage: "1d4+2" }] });
    expect(from(odran, { className: "Kapłan" })).toMatchObject({ ...casting, spells: ["Leczenie ran", "Uzdrawiające słowo", "Pełne uzdrowienie"], attacks: [{ damage: "1d8+2" }, { damage: "4d8" }] });
  });

  it("leaves out a spell that is not prepared, and works out a missing spell bonus and DC", () => {
    const { save_dc: _dc, attack_bonus: _bonus, ...rest } = odran.spellcasting!;
    const read = from({ ...odran, spellcasting: { ...rest, spells: [spell("Leczenie ran"), spell("Tarcza", "nie")] } });
    expect(read).toMatchObject({ spells: ["Leczenie ran"], spellAttack: 11, spellDc: 19 });
  });

  it("works out an initiative and a save the sheet leaves out from the ability", () => {
    expect(from({ abilities: { DEX: 18, CON: 8 }, saves: { CON: 3 } })).toMatchObject({ initiative: 4, saves: { DEX: 4, CON: 3 } });
  });
});

describe("dice()", () => {
  it.each([
    ["2k6+5 cięte", "2d6+5"],
    ["1d4 + 1 piercing", "1d4+1"],
    ["3d6 cold + 4d6 necrotic", "3d6+4d6"],
    ["1d8+3 slashing plus 2d6 fire", "1d8+3+2d6"],
    ["1k8+2 kłute oraz 1k6 ognia", "1d8+2+1d6"],
    ["13 (2d8+4) slashing plus 5 (2d4) fire", "2d8+4+2d4"],
    ["1d8/1d10", "1d8"],
    ["d6 − 1", "1d6-1"],
    ["5", "5"],
    // Never a part of what is written: setup asks instead.
    ["2d6 + STR", ""],
    ["special", ""],
    ["2d6 - 1d4", ""],
  ])("reads %s as %s", (written, read) => expect(dice(written)).toBe(read));

  it("asks for damage it cannot read, and names an attack with none under Not modelled", () => {
    const lich = from({ combat: { ac: 17, hp_max: 135, attacks: [{ name: "Touch", bonus: 11, damage: "see notes" }, { name: "Gaze", bonus: 5 }] }, identity: { defences: "Immune to poison" } });
    expect(missingStats(lich)).toEqual(["damage for Touch"]);
    expect(lich.features).toEqual(["Immune to poison", "Gaze"]);
    expect(problems({ name: "x", posture: "steady", baseSeed: 1, combatants: [lich, blankFighter("foes", "Rat", [])] })).toContain("Borys has no damage for Touch.");
  });
});

describe("attacks a turn", () => {
  const turn = (more: Parameters<typeof from>[1], stats: SheetStats = {}) => {
    const { multiattack, multiattackFrom } = from(stats, more);
    return [multiattack, multiattackFrom];
  };
  const feature = (name: string, description = ""): SheetStats => ({ features: { features: [{ name, description }] } });

  it("follows the class at its level", () => {
    expect([4, 5, 11, 20].map((level) => turn({ className: "Fighter", level })[0])).toEqual([1, 2, 3, 4]);
    expect(turn({ className: "Paladyn", level: 11 })).toEqual([2, "Paladyn 11"]);
    expect(turn({ className: "Wizard", level: 20 })).toEqual([1, ""]);
    expect(turn({ className: "Fighter 5 / Wizard 12", level: 17 })).toEqual([2, "Fighter 5 / Wizard 12"]);
    // Two classes and no levels: nothing says how many are the fighter's.
    expect(turn({ className: "Fighter/Wizard", level: 17 })).toEqual([1, ""]);
  });

  it("reads a stat block's Multiattack, and an Extra Attack of another class", () => {
    expect(turn({ isPlayer: false }, feature("Multiattack", "The dragon makes three Rend attacks."))).toEqual([3, "Multiattack"]);
    expect(from(feature("Extra Attack"), { className: "Bard", level: 6 })).toMatchObject({ multiattack: 2, multiattackFrom: "Extra Attack", features: [] });
    expect(from(feature("Multiattack", "It attacks a lot."))).toMatchObject({ multiattack: 1, features: ["Multiattack"] });
  });
});

describe("slots", () => {
  it.each([
    ["4/3/2", { 1: 4, 2: 3, 3: 2 }],
    ["1st: 4, 2nd: 3", { 1: 4, 2: 3 }],
    ["1st level (4), 2nd level (3)", { 1: 4, 2: 3 }],
    ["1 poziom - 4, 2 poziom - 3", { 1: 4, 2: 3 }],
    ["ask me", {}],
  ])("reads %s", (written, read) => expect(from({ spellcasting: { slots: written } }).slots).toEqual(read));
});
