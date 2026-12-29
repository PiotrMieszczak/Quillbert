/** Crucible's records as the page works with them (docs/api-contract.md → Crucible). */
export type Side = "party" | "foes";
export type Posture = "steady" | "conserve" | "blaze";
export type Outcome = "clean" | "drop" | "death" | "tpk" | "stalled";
/** Where a fighter's values came from. Shown on its row, never trusted for anything else. */
export type Source = "sheet" | "npc" | "idea" | "manual";

/** The stat block the campaign's system fights with (ADR-0041). It picks setup's fields, their
 *  examples, and how damage is written. */
export type Rules = "dnd5e" | "traveller";

export const POSTURES: Posture[] = ["steady", "conserve", "blaze"];
export const POSTURE_LABEL: Record<Posture, string> = { steady: "Steady", conserve: "Conserve", blaze: "Blaze of Glory" };
export const POSTURE_HINT: Record<Posture, string> = {
  steady: "Steady spends a spell slot when it beats the free option.",
  conserve: "Conserve holds spell slots until someone is down or the caster is hurt.",
  blaze: "Blaze of Glory spends everything at the first useful moment.",
};
export const OUTCOMES: Outcome[] = ["clean", "drop", "death", "tpk", "stalled"];
export const OUTCOME_LABEL: Record<Outcome, string> = {
  clean: "clean wins",
  drop: "someone drops, all live",
  death: "a PC dies, party wins",
  tpk: "total party kill",
  stalled: "no winner in 20 rounds",
};
export const KEPT_LABELS = ["Typical", "Worst", "Best", "First death"] as const;
export type KeptLabel = (typeof KEPT_LABELS)[number];
export const FIGHTS = 1000;
export const MAX_FIGHTERS = 24;

export type Attack = { name: string; toHit: number; damage: string };

/** `skill` is the wielder's level with it; -3 is untrained. */
export type Weapon = { name: string; skill: number; melee: boolean; damage: string };

export const STATS = [["strength", "STR"], ["dexterity", "DEX"], ["endurance", "END"]] as const;

/** A Traveller fighter's values: null where the sheet has none, as with AC and HP below. */
export type TravellerStats = Record<(typeof STATS)[number][0] | "intellect", number | null> & {
  protection: number;
  unarmed: number;
  weapons: Weapon[];
};
export const UNTRAINED = -3;
export const NO_STATS: TravellerStats = { strength: null, dexterity: null, endurance: null, intellect: null, protection: 0, unarmed: UNTRAINED, weapons: [] };

export type Combatant = {
  key: string;
  name: string;
  side: Side;
  /** Identical foes, numbered Goblin 1 to Goblin 4 by the engine. */
  count: number;
  /** D&D only, both null in Traveller; null too when the sheet it came from has none: setup asks for it, never fills in a guess. */
  ac: number | null;
  hp: number | null;
  attacks: Attack[];
  multiattack: number;
  /** What `multiattack` was worked out from, e.g. "Wojownik 17"; empty when it was typed or is one. */
  multiattackFrom: string;
  initiative: number;
  saves: Record<string, number>;
  spellAttack: number;
  spellDc: number;
  spellMod: number;
  level: number;
  spells: string[];
  slots: Record<string, number>;
  /** A foe's Challenge Rating ("1/4", "17"), null when unknown. It sizes the fight; the engine ignores it. */
  cr: string | null;
  isPc: boolean;
  features: string[];
  /** Traveller only; null in any other campaign. */
  traveller: TravellerStats | null;
  source: Source;
  characterId: number | null;
};

/** What setup edits: an encounter before or between saves. */
export type EncounterDraft = { name: string; posture: Posture; baseSeed: number; combatants: Combatant[] };

export type Encounter = EncounterDraft & { id: string; engineVersion: string };

export type Count = { n: number; low: number; high: number };
export type Kept = { label: KeptLabel; index: number; seed: number; outcome: Outcome; rounds: number };

export type Forecast = {
  baseSeed: number;
  fights: number;
  engineVersion: string;
  engineChanged: boolean;
  pack: string;
  counts: Record<Outcome, Count>;
  wins: number;
  deaths: number;
  outcomes: Outcome[];
  medianRounds: number;
  roundsLow: number;
  roundsHigh: number;
  kept: Kept[];
  notModelled: string[];
  assumptions: string[];
  /** Party members who fought without some of their spells. */
  leftOut: string[];
};

export type FighterState = { key: string; hp: number; status: "ok" | "down" | "stable" | "dead" | "fled" };
export type FightEvent = {
  round: number;
  actor: string;
  text: string;
  dice: string;
  kind: string;
  options: { label: string; score: number }[];
  state: FighterState[];
};
export type Fight = { seed: number; outcome: Outcome; rounds: number; order: { key: string; initiative: number }[]; events: FightEvent[] };

export const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "fighter";

/** A key no other fighter in `taken` has, from the name. */
export function keyFor(name: string, taken: string[]): string {
  const base = slug(name).slice(0, 40);
  let key = base;
  for (let n = 2; taken.includes(key); n++) key = `${base}-${n}`;
  return key;
}

/** A typed-in fighter starts as an average one of its system. */
export function blankFighter(side: Side, name: string, taken: string[], rules: Rules = "dnd5e"): Combatant {
  const traveller = rules === "traveller";
  return {
    key: keyFor(name, taken),
    name,
    side,
    count: 1,
    ac: traveller ? null : side === "party" ? 15 : 12,
    hp: traveller ? null : side === "party" ? 30 : 11,
    attacks: [],
    multiattack: 1,
    multiattackFrom: "",
    initiative: 0,
    saves: {},
    spellAttack: 0,
    spellDc: 10,
    spellMod: 0,
    level: side === "party" && !traveller ? 1 : 0,
    spells: [],
    slots: {},
    cr: null,
    isPc: side === "party",
    features: [],
    traveller: traveller ? { ...NO_STATS, strength: 7, dexterity: 7, endurance: 7, unarmed: 0 } : null,
    source: "manual",
    characterId: null,
  };
}

export const newSeed = () => 1 + Math.floor(Math.random() * 2_147_483_646);

export const emptyEncounter = (): EncounterDraft => ({ name: "New encounter", posture: "steady", baseSeed: newSeed(), combatants: [] });

/** Fighters on a side, counting a Goblin ×4 row as four. */
export const headcount = (combatants: Combatant[], side: Side) =>
  combatants.filter((c) => c.side === side).reduce((sum, c) => sum + c.count, 0);

/** What the fighter still lacks; it cannot be saved or run without them. A Traveller weapon needs
 *  damage; a fighter with no weapon uses bare hands. */
export function missingStats(c: Combatant): string[] {
  if (!c.traveller) {
    // Quillbert may list a foe's spells without the numbers they are cast with.
    const casts = c.source === "idea" && c.spells.length > 0;
    return [
      c.ac === null && "AC",
      c.hp === null && "HP",
      ...c.attacks.map((a) => !validDamage(a.damage) && `damage for ${a.name || "an attack"}`),
      casts && c.level === 0 && "caster level",
      casts && c.spellAttack === 0 && "spell attack",
      casts && c.spellDc === 0 && "save DC",
    ].filter((label): label is string => !!label);
  }
  const { weapons, ...stats } = c.traveller;
  return [
    ...STATS.filter(([key]) => stats[key] === null).map(([, label]) => label),
    ...weapons.filter((w) => !validDamage(w.damage, "traveller")).map((w) => `damage for ${w.name || "a weapon"}`),
  ];
}

/** HP at the start of a fight: in Traveller, the three characteristics damage comes off. */
export const fullHp = (c: Combatant) =>
  c.traveller ? STATS.reduce((sum, [key]) => sum + (c.traveller![key] ?? 0), 0) || 1 : (c.hp ?? 1);

/** What setup still lacks before a run, in the GM's words; empty when it can run. */
export function problems(draft: EncounterDraft): string[] {
  const found: string[] = [];
  if (!headcount(draft.combatants, "party")) found.push("Add the party.");
  if (!headcount(draft.combatants, "foes")) found.push("Add at least one foe.");
  if (draft.combatants.reduce((sum, c) => sum + c.count, 0) > MAX_FIGHTERS) found.push(`At most ${MAX_FIGHTERS} fighters.`);
  for (const c of draft.combatants) {
    const absent = missingStats(c);
    if (absent.length) found.push(`${c.name} has no ${absent.join(", ")}.`);
    if (!c.traveller && !c.attacks.length && !c.spells.length) found.push(`${c.name} has no attack.`);
  }
  return found;
}

/** "d20 17 + 6 = 23" and the like; `2d8+4`, `1d6-1` or `5` is a damage expression. */
const PART = "(?:\\d+\\s*[dk]\\s*[1-9]\\d*|\\d+)";
export const DICE = new RegExp(`^\\s*-?\\s*${PART}(?:\\s*\\+\\s*${PART}|\\s*-\\s*\\d+(?!\\s*[dk\\d]))*\\s*$`, "i");
/** Traveller writes its dice 3D-3: six-sided, or D3. */
const TRAVELLER_DICE = /^\s*(([1-9]\d?)?D[36]?(\s*[+-]\s*\d+)?|\d+)\s*$/i;
export const validDamage = (text: string, rules: Rules = "dnd5e") =>
  (rules === "traveller" ? TRAVELLER_DICE : DICE).test(text);
