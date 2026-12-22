import { blankFighter, keyFor, type Attack, type Combatant, type Side } from "./types";

type StatValue = number | string | unknown[];
export type SheetStats = Record<string, Record<string, StatValue>>;

const AC = /^(ac|armou?r[ _-]?class)$/i;
const HP = /^(max[ _-]?hp|hp[ _-]?max|hp|hit[ _-]?points|max[ _-]?hit[ _-]?points)$/i;
const SAVE = /^(str|dex|con|int|wis|cha)[ _-]?(save|saving[ _-]?throw)?$/i;

/** The first number under a field whose key matches, in any section. */
function find(stats: SheetStats, pattern: RegExp): number | null {
  for (const section of Object.values(stats)) {
    for (const [key, value] of Object.entries(section ?? {})) {
      const n = typeof value === "number" ? value : typeof value === "string" ? Number.parseInt(value, 10) : NaN;
      if (pattern.test(key) && Number.isFinite(n)) return n;
    }
  }
  return null;
}

/** Saves the sheet names as saving throws ("wis_save": 7); ability scores alone are not saves. */
function saves(stats: SheetStats): Record<string, number> {
  const found: Record<string, number> = {};
  for (const section of Object.values(stats)) {
    for (const [key, value] of Object.entries(section ?? {})) {
      const match = key.match(SAVE);
      if (match?.[2] && typeof value === "number") found[match[1].toUpperCase()] = value;
    }
  }
  return found;
}

/** Rows a sheet stores as a list of attacks: name, a to-hit bonus and damage dice. */
function attacks(stats: SheetStats): Attack[] {
  for (const section of Object.values(stats)) {
    for (const value of Object.values(section ?? {})) {
      if (!Array.isArray(value)) continue;
      const rows = value.flatMap((row) => {
        if (typeof row !== "object" || row === null) return [];
        const cells = row as Record<string, unknown>;
        const name = Object.entries(cells).find(([k]) => /name|weapon|attack/i.test(k))?.[1];
        const toHit = Object.entries(cells).find(([k]) => /hit|bonus/i.test(k))?.[1];
        const damage = Object.entries(cells).find(([k]) => /damage|dmg/i.test(k))?.[1];
        const bonus = typeof toHit === "number" ? toHit : typeof toHit === "string" ? Number.parseInt(toHit, 10) : NaN;
        if (typeof name !== "string" || !Number.isFinite(bonus) || typeof damage !== "string") return [];
        return [{ name: name.slice(0, 120), toHit: bonus, damage: damage.split(/\s/)[0] }];
      });
      if (rows.length) return rows.slice(0, 6);
    }
  }
  return [];
}

/** A cast character as a fighter: the AC, HP, saves and attacks its sheet has, the rest left for
 *  the GM (ADR-0038 decision 6). The character itself is never changed. */
export function fromCharacter(
  character: { id: string; name: string; level: number | null; isPlayer: boolean; stats: SheetStats },
  side: Side,
  taken: string[],
): Combatant {
  const fighter = blankFighter(side, character.name, taken);
  return {
    ...fighter,
    key: keyFor(character.name, taken),
    ac: find(character.stats, AC) ?? fighter.ac,
    hp: find(character.stats, HP) ?? fighter.hp,
    level: character.level ?? fighter.level,
    saves: saves(character.stats),
    attacks: attacks(character.stats),
    isPc: character.isPlayer,
    source: character.isPlayer ? "sheet" : "npc",
    characterId: Number(character.id),
  };
}

/** Which values the sheet gave, for the row's tag: a fighter with no attack needs one filled. */
export const missing = (c: Combatant) => (!c.attacks.length && !c.spells.length ? "attack" : null);
