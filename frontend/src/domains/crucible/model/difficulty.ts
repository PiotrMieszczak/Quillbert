import { MAX_FIGHTERS, headcount, type Combatant } from "./types";

type Range = [low: number, high: number];

/** How to size a fight, from the server's SRD tables (docs/api-contract.md → Crucible, ADR-0049). */
export type SrdDifficulty = {
  /** XP for one character by level: low, moderate, high. */
  budget: Record<string, [number, number, number]>;
  creatures: { cr: string; xp: number; ac: Range; hp: Range; damage: Range }[];
  credit: string;
};

export const DIFFICULTIES = ["low", "moderate", "high"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];
export const DIFFICULTY_LABEL: Record<Difficulty | "over", string> = { low: "Low", moderate: "Moderate", high: "High", over: "Over budget" };

export type FightSize = {
  /** Null until every character has a level and every foe a CR. */
  level: Difficulty | "over" | null;
  /** What the foes with a CR are worth. */
  xp: number;
  budget: [number, number, number] | null;
  noLevel: string[];
  noCr: string[];
  aboveParty: string[];
  /** More than two foes per character. */
  crowded: boolean;
};

const ratio = (cr: string) => (cr.includes("/") ? 1 / Number(cr.split("/")[1]) : Number(cr));
const creatureOf = (srd: SrdDifficulty, cr: string | null) => srd.creatures.find((c) => c.cr === cr);
const names = (list: Combatant[]) => list.map((c) => c.name);

/** The size of the fight in setup by the SRD: how big, never who wins. */
export function fightSize(combatants: Combatant[], srd: SrdDifficulty): FightSize {
  const party = combatants.filter((c) => c.side === "party");
  const foes = combatants.filter((c) => c.side === "foes");
  const levelled = party.filter((c) => c.level > 0);
  const noLevel = party.filter((c) => c.level <= 0);
  const noCr = foes.filter((c) => !creatureOf(srd, c.cr));
  const budget = party.length && !noLevel.length ? (DIFFICULTIES.map((_, at) => party.reduce((sum, c) => sum + srd.budget[Math.min(c.level, 20)][at] * c.count, 0)) as [number, number, number]) : null;
  const xp = foes.reduce((sum, c) => sum + (creatureOf(srd, c.cr)?.xp ?? 0) * c.count, 0);
  const at = budget ? budget.findIndex((most) => xp <= most) : -1;
  const highest = Math.max(0, ...levelled.map((c) => c.level));
  return {
    level: !budget || !foes.length || noCr.length ? null : at < 0 ? "over" : DIFFICULTIES[at],
    xp,
    budget,
    noLevel: names(noLevel),
    noCr: names(noCr),
    aboveParty: highest ? names(foes.filter((c) => c.cr !== null && ratio(c.cr) > highest)) : [],
    crowded: party.length > 0 && headcount(combatants, "foes") > 2 * headcount(combatants, "party"),
  };
}

/** The average of a damage expression such as 2d8+4. */
function average(damage: string): number {
  return [...damage.matchAll(/([+-]?)\s*(\d+)(?:\s*[dk]\s*(\d+))?/gi)].reduce((sum, [, sign, n, sides]) => sum + (sign === "-" ? -1 : 1) * Number(n) * (sides ? (Number(sides) + 1) / 2 : 1), 0);
}

/** Where a foe Quillbert made up is far from SRD creatures of about its CR, so a wrong stat line
 *  does not hide behind a right CR. A caster's damage is in its spells, so only too much is odd. */
export function oddValues(c: Combatant, srd: SrdDifficulty): { what: string; value: number; range: Range }[] {
  const like = creatureOf(srd, c.cr);
  if (!like || c.source !== "idea") return [];
  const damage = Math.round(c.multiattack * Math.max(0, ...c.attacks.map((a) => average(a.damage))));
  const checks: [string, number | null, Range][] = [
    ["AC", c.ac, like.ac],
    ["HP", c.hp, like.hp],
    ["damage", c.attacks.length ? damage : null, c.spells.length ? [0, like.damage[1]] : like.damage],
  ];
  return checks.flatMap(([what, value, range]) => (value !== null && (value < range[0] || value > range[1]) ? [{ what, value, range }] : []));
}

/** The same kinds of foe in other numbers, so that their XP fits `target`: over the budget below it
 *  and as near its own as the mix allows. Null when these foes cannot. */
export function resized(combatants: Combatant[], srd: SrdDifficulty, target: Difficulty): Combatant[] | null {
  const { budget, noCr } = fightSize(combatants, srd);
  const foes = combatants.filter((c) => c.side === "foes");
  if (!budget || noCr.length || !foes.length) return null;
  const at = DIFFICULTIES.indexOf(target);
  const [floor, most] = [at ? budget[at - 1] : 0, budget[at]];
  const characters = headcount(combatants, "party");
  const kinds = foes.map((c) => ({ key: c.key, was: c.count, count: c.count, xp: creatureOf(srd, c.cr)!.xp }));
  const xp = () => kinds.reduce((sum, k) => sum + k.xp * k.count, 0);
  const heads = () => kinds.reduce((sum, k) => sum + k.count, 0);
  // Too many: take from the kind furthest over its share, the costlier first.
  while (xp() > most) {
    const [kind] = kinds.filter((k) => k.count > 1).sort((a, b) => b.count / b.was - a.count / a.was || b.xp - a.xp);
    if (!kind) return null;
    kind.count -= 1;
  }
  // Room left: add to the kind furthest under its share, the cheaper first. Once it is in the
  // band, a crowd is no better.
  while (heads() + characters < MAX_FIGHTERS && !(xp() > floor && heads() >= 2 * characters)) {
    const [kind] = kinds.filter((k) => k.count < 20 && xp() + k.xp <= most).sort((a, b) => a.count / a.was - b.count / b.was || a.xp - b.xp);
    if (!kind) break;
    kind.count += 1;
  }
  if (xp() <= floor) return null;
  const counts = new Map(kinds.map((k) => [k.key, k.count]));
  return combatants.map((c) => ({ ...c, count: counts.get(c.key) ?? c.count }));
}

const number = new Intl.NumberFormat("en-US");
export const xpText = (n: number) => number.format(n);

/** "High · 26,000 of 35,100 XP"; empty until the fight can be sized. */
export function sizeText({ level, xp, budget }: FightSize): string {
  if (!level || !budget) return "";
  return `${DIFFICULTY_LABEL[level]} · ${xpText(xp)} of ${xpText(budget[level === "over" ? 2 : DIFFICULTIES.indexOf(level)])} XP`;
}
