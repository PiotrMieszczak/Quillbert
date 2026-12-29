import { describe, expect, it } from "vitest";
import { fightSize, oddValues, resized, sizeText, type SrdDifficulty } from "./difficulty";
import { blankFighter, type Combatant } from "./types";

const SRD: SrdDifficulty = {
  budget: { "5": [500, 750, 1100], "17": [4500, 7200, 11700] },
  creatures: [
    { cr: "1/4", xp: 50, ac: [5, 18], hp: [5, 33], damage: [2, 12] },
    { cr: "5", xp: 1800, ac: [7, 20], hp: [45, 152], damage: [10, 64] },
    { cr: "7", xp: 2900, ac: [12, 19], hp: [81, 184], damage: [14, 88] },
    { cr: "17", xp: 18000, ac: [16, 20], hp: [199, 356], damage: [22, 135] },
    { cr: "20", xp: 25000, ac: [19, 22], hp: [287, 367], damage: [26, 156] },
  ],
  credit: "SRD 5.2.1",
};

const pc = (name: string, level: number): Combatant => ({ ...blankFighter("party", name, []), level });
const foe = (name: string, cr: string | null, count = 1, more: Partial<Combatant> = {}): Combatant => ({ ...blankFighter("foes", name, []), cr, count, ...more });
const party = [pc("A", 17), pc("B", 17), pc("C", 17)];
const counts = (fight: Combatant[] | null) => fight?.filter((c) => c.side === "foes").map((c) => c.count);

describe("fightSize", () => {
  it("sizes the reported fight by the SRD table", () => {
    const size = fightSize([...party, foe("Dragon", "17"), foe("Knight", "7", 2)], SRD);
    expect(size).toMatchObject({ level: "high", xp: 23800, budget: [13500, 21600, 35100], aboveParty: [], crowded: false });
    expect(sizeText(size)).toBe("High · 23,800 of 35,100 XP");
  });

  it("puts a budget's own number in that difficulty, and one more XP in the next", () => {
    const at = (cr: string, count: number) => fightSize([pc("A", 5), foe("Rat", cr, count)], SRD).level;
    expect([at("1/4", 10), at("1/4", 11), at("1/4", 15), at("1/4", 16), at("5", 1)]).toEqual(["low", "moderate", "moderate", "high", "over"]);
  });

  it("asks for what it lacks instead of guessing it", () => {
    const size = fightSize([...party, pc("Mira", 0), foe("Dragon", "17"), foe("Shade", null)], SRD);
    expect(size).toMatchObject({ level: null, budget: null, noLevel: ["Mira"], noCr: ["Shade"], xp: 18000 });
    expect(sizeText(size)).toBe("");
  });

  it("names a foe above the party's level and a crowd", () => {
    expect(fightSize([...party, foe("Fiend", "20"), foe("Rat", "1/4", 6)], SRD)).toMatchObject({ aboveParty: ["Fiend"], crowded: true });
    expect(fightSize([...party, foe("Rat", "1/4", 6)], SRD).crowded).toBe(false);
  });
});

describe("resized", () => {
  const start = [...party, foe("Dragon", "17"), foe("Knight", "7", 2)];
  it("changes only the numbers of foes, and lands in the budget asked for", () => {
    for (const target of ["moderate", "high"] as const) {
      const next = resized(start, SRD, target)!;
      expect(fightSize(next, SRD).level).toBe(target);
      expect(next.map((c) => ({ ...c, count: 0 }))).toEqual(start.map((c) => ({ ...c, count: 0 })));
    }
    expect(counts(resized(start, SRD, "moderate"))).toEqual([1, 1]);
  });

  it("gives up when these foes cannot be that size", () => {
    expect(resized(start, SRD, "low")).toBeNull();
    expect(resized([...party, foe("Rat", "1/4")], SRD, "high")).toBeNull();
    expect(resized([...party, foe("Shade", null)], SRD, "high")).toBeNull();
  });
});

describe("oddValues", () => {
  const blade = [{ name: "Blade", toHit: 9, damage: "2d8+4" }];
  const what = (more: Partial<Combatant>) => oddValues(foe("Knight", "7", 1, { source: "idea", ac: 18, hp: 120, multiattack: 3, attacks: blade, ...more }), SRD).map((odd) => odd.what);
  it("marks Quillbert's stat line that is far from its CR", () => {
    expect(what({})).toEqual([]);
    expect(what({ hp: 45 })).toEqual(["HP"]);
    expect(what({ ac: 24, multiattack: 1, attacks: [{ name: "Fist", toHit: 3, damage: "1d4" }] })).toEqual(["AC", "damage"]);
  });
  it("leaves a caster's weak staff, the GM's own foes and a missing value alone", () => {
    expect(what({ spells: ["Fireball"], multiattack: 1, attacks: [{ name: "Staff", toHit: 3, damage: "1d6" }] })).toEqual([]);
    expect(what({ source: "manual", hp: 1 })).toEqual([]);
    expect(what({ hp: null, attacks: [] })).toEqual([]);
  });
});
