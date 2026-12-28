/** Crucible's records as the page works with them (docs/api-contract.md → Crucible). */
export type Side = "party" | "foes";
export type Posture = "steady" | "conserve" | "blaze";
export type Outcome = "clean" | "drop" | "death" | "tpk" | "stalled";
/** Where a fighter's values came from. Shown on its row, never trusted for anything else. */
export type Source = "sheet" | "npc" | "idea" | "manual";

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

export type Combatant = {
  key: string;
  name: string;
  side: Side;
  /** Identical foes, numbered Goblin 1 to Goblin 4 by the engine. */
  count: number;
  /** null when the sheet it came from has none: setup asks for it, never fills in a guess. */
  ac: number | null;
  hp: number | null;
  attacks: Attack[];
  multiattack: number;
  initiative: number;
  saves: Record<string, number>;
  spellAttack: number;
  spellDc: number;
  spellMod: number;
  level: number;
  spells: string[];
  slots: Record<string, number>;
  isPc: boolean;
  features: string[];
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

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "fighter";

/** A key no other fighter in `taken` has, from the name. */
export function keyFor(name: string, taken: string[]): string {
  const base = slug(name).slice(0, 40);
  let key = base;
  for (let n = 2; taken.includes(key); n++) key = `${base}-${n}`;
  return key;
}

export function blankFighter(side: Side, name: string, taken: string[]): Combatant {
  return {
    key: keyFor(name, taken),
    name,
    side,
    count: 1,
    ac: side === "party" ? 15 : 12,
    hp: side === "party" ? 30 : 11,
    attacks: [],
    multiattack: 1,
    initiative: 0,
    saves: {},
    spellAttack: 0,
    spellDc: 10,
    spellMod: 0,
    level: side === "party" ? 1 : 0,
    spells: [],
    slots: {},
    isPc: side === "party",
    features: [],
    source: "manual",
    characterId: null,
  };
}

export const newSeed = () => 1 + Math.floor(Math.random() * 2_147_483_646);

export const emptyEncounter = (): EncounterDraft => ({ name: "New encounter", posture: "steady", baseSeed: newSeed(), combatants: [] });

/** Fighters on a side, counting a Goblin ×4 row as four. */
export const headcount = (combatants: Combatant[], side: Side) =>
  combatants.filter((c) => c.side === side).reduce((sum, c) => sum + c.count, 0);

/** AC and HP the fighter still lacks; it cannot be saved or run without them. */
export const missingStats = (c: Combatant) => [c.ac === null && "AC", c.hp === null && "HP"].filter((label): label is string => !!label);

/** What setup still lacks before a run, in the GM's words; empty when it can run. */
export function problems(draft: EncounterDraft): string[] {
  const found: string[] = [];
  if (!headcount(draft.combatants, "party")) found.push("Add the party.");
  if (!headcount(draft.combatants, "foes")) found.push("Add at least one foe.");
  if (draft.combatants.reduce((sum, c) => sum + c.count, 0) > MAX_FIGHTERS) found.push(`At most ${MAX_FIGHTERS} fighters.`);
  for (const c of draft.combatants) {
    const absent = missingStats(c);
    if (absent.length) found.push(`${c.name} has no ${absent.join(" or ")}.`);
    if (!c.attacks.length && !c.spells.length) found.push(`${c.name} has no attack.`);
  }
  return found;
}

/** "d20 17 + 6 = 23" and the like; `2d8+4`, `1d6-1` or `5` is a damage expression. */
export const DICE = /^\s*(\d+d\d+)?\s*([+-]?\s*\d+)?\s*$/i;
export const validDamage = (text: string) =>
  text.trim() !== "" && DICE.test(text) && !/^\s*\d+d\d+\s+\d+\s*$/i.test(text) && !/^\s*[1-9]\d*d0+(?!\d)/i.test(text);
