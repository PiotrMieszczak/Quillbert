import { blankFighter, keyFor, type Attack, type Combatant, type Side } from "./types";

type StatValue = number | string | unknown[];
export type SheetStats = Record<string, Record<string, StatValue>>;

const AC = /^(ac|armou?r[ _-]?class)$/i;
const HP = /^(max[ _-]?hp|hp[ _-]?max|hp|hit[ _-]?points|max[ _-]?hit[ _-]?points)$/i;
const SAVE = /^(str|dex|con|int|wis|cha)[ _-]?(save|saving[ _-]?throw)?$/i;
const SAVES_SECTION = /^sav(es|ing[ _-]?throws?)$/i;
const INITIATIVE = /^init(iative)?([ _-]?(bonus|mod))?$/i;
const SPELL_SECTION = /spell/i;
const ABILITIES = ["STR", "DEX", "CON", "INT", "WIS", "CHA"];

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

/** Saves the sheet names as saving throws ("wis_save": 7, or WIS in a saves section); ability
 *  scores alone are not saves. */
function saves(stats: SheetStats): Record<string, number> {
  const found: Record<string, number> = {};
  for (const [name, section] of Object.entries(stats)) {
    for (const [key, value] of Object.entries(section ?? {})) {
      const match = key.match(SAVE);
      if (match && (match[2] || SAVES_SECTION.test(name)) && typeof value === "number") found[match[1].toUpperCase()] = value;
    }
  }
  return found;
}

/** The dice of "1d6 + 2 slashing": 1d6+2. */
const dice = (damage: string) => (damage.match(/^\s*(\d+d\d+(\s*[+-]\s*\d+)?|\d+)/i)?.[0] ?? damage.split(/\s/)[0]).replace(/\s/g, "");

/** Slots per level from the sheet's one text field: "4/3/2", or "1st: 4, 2nd: 3". */
function slots(text: unknown): Record<string, number> {
  if (typeof text !== "string") return {};
  const found: Record<string, number> = {};
  if (/^\s*\d(\s*\/\s*\d)*\s*$/.test(text)) text.split("/").forEach((n, at) => (found[at + 1] = Number(n)));
  else for (const [, level, n] of text.matchAll(/\b([1-9])(?:st|nd|rd|th)?(?:[ -]?level)?\s*[:=(]\s*(\d)\b/gi)) found[level] = Number(n);
  return found;
}

/** What a spellcasting section gives: spells, attack bonus, save DC, ability modifier, slots. */
function spellcasting(stats: SheetStats): Partial<Combatant> {
  const section = Object.entries(stats).find(([name]) => SPELL_SECTION.test(name))?.[1];
  if (!section) return {};
  const rows = Array.isArray(section.spells) ? section.spells : [];
  const spells = rows.flatMap((row) => {
    const { name, prepared } = (typeof row === "object" && row !== null ? row : {}) as Record<string, unknown>;
    // A sheet may list a whole spellbook; one marked "no" is not ready for this fight.
    return typeof name === "string" && name.trim() && !/^\s*(no|false|0)\s*$/i.test(String(prepared ?? "")) ? [name.trim().slice(0, 120)] : [];
  });
  const given: Partial<Combatant> = { spells: spells.slice(0, 30), slots: slots(section.slots) };
  if (typeof section.attack_bonus === "number") given.spellAttack = section.attack_bonus;
  if (typeof section.save_dc === "number") given.spellDc = section.save_dc;
  const ability = typeof section.ability === "string" ? section.ability.trim().slice(0, 3).toUpperCase() : "";
  const score = ABILITIES.includes(ability) ? stats.abilities?.[ability] : undefined;
  if (typeof score === "number") given.spellMod = Math.floor((score - 10) / 2);
  return given;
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
        return [{ name: name.slice(0, 120), toHit: bonus, damage: dice(damage) }];
      });
      if (rows.length) return rows.slice(0, 6);
    }
  }
  return [];
}

/** A cast character as a fighter: what its sheet has. A missing AC or HP stays missing for the GM
 *  to fill, never a stand-in number (ADR-0038 decision 6). The character itself is never changed. */
export function fromCharacter(
  character: { id: string; name: string; level: number | null; isPlayer: boolean; stats: SheetStats },
  side: Side,
  taken: string[],
): Combatant {
  const fighter = blankFighter(side, character.name, taken);
  return {
    ...fighter,
    key: keyFor(character.name, taken),
    ac: find(character.stats, AC),
    hp: find(character.stats, HP),
    level: character.level ?? 0,
    initiative: find(character.stats, INITIATIVE) ?? 0,
    ...spellcasting(character.stats),
    saves: saves(character.stats),
    attacks: attacks(character.stats),
    isPc: character.isPlayer,
    source: character.isPlayer ? "sheet" : "npc",
    characterId: Number(character.id),
  };
}

/** Which values the sheet gave, for the row's tag: a fighter with no attack needs one filled. */
export const missing = (c: Combatant) => (!c.attacks.length && !c.spells.length ? "attack" : null);
