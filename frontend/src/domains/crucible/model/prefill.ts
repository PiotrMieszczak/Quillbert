import { NO_STATS, UNTRAINED, blankFighter, keyFor, slug, type Attack, type Combatant, type Rules, type Side, type TravellerStats, type Weapon } from "./types";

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

/** Letters without case or accents, so "Mądrość" is read like "madrosc". */
const plain = (text: string) => text.toLowerCase().replace(/ł/g, "l").normalize("NFKD").replace(/\p{M}/gu, "");

/** An ability by the start of its English or Polish name. */
const ABILITY: [string, RegExp][] = [
  ["STR", /^(str|sil)/],
  ["DEX", /^(dex|zre)/],
  ["CON", /^(con|kon|bud)/],
  ["INT", /^int/],
  ["WIS", /^(wis|mad)/],
  ["CHA", /^cha/],
];
const abilityOf = (text: string) => ABILITY.find(([, start]) => start.test(plain(text.trim())))?.[0];

/** Every ability score the sheet gives, as the modifier the rules make of it. */
function modifiers(stats: SheetStats): Record<string, number> {
  const found: Record<string, number> = {};
  for (const key of ABILITIES) {
    const score = stats.abilities?.[key];
    if (typeof score === "number") found[key] = Math.floor((score - 10) / 2);
  }
  return found;
}

/** Saves the sheet names as saving throws ("wis_save": 7, or WIS in a saves section). One it
 *  leaves out is the ability's modifier, as the rules have it. */
function saves(stats: SheetStats): Record<string, number> {
  const found = modifiers(stats);
  for (const [name, section] of Object.entries(stats)) {
    for (const [key, value] of Object.entries(section ?? {})) {
      const match = key.match(SAVE);
      if (match && (match[2] || SAVES_SECTION.test(name)) && typeof value === "number") found[match[1].toUpperCase()] = value;
    }
  }
  return found;
}

/** The dice of "2k6+5 cięte" (2d6+5), "13 (2d8+4) slashing plus 5 (2d4) fire" (2d8+4+2d4) or "8 fire";
 *  empty when it does not start with a number or dice, so setup asks and never fills in a part. */
export function dice(damage: string): string {
  // A stat block writes the average first and the dice in brackets.
  const text = damage.replace(/\d+\s*\(\s*(\d*\s*[dk]\s*\d+[^)]*)\)/gi, "$1");
  const part = /\s*(?:([\p{L}\s,/]*?)\s*(\+|-|−|(?<!\p{L})(?:plus|oraz|and|i)(?!\p{L}))\s*)?(?:(\d*)\s*[dk]\s*(\d+)|(\d+))(?![\p{L}\d])/iuy;
  let found = "";
  let end = 0;
  for (let match = part.exec(text); match; match = part.exec(text)) {
    const [, words, sign, count, sides, flat] = match;
    if (!found ? sign && !/^[+−-]$/.test(sign) : !sign) break;
    if (!found && words?.trim()) break;
    const minus = sign === "-" || sign === "−";
    // "1d6 - 1d4" is no damage we can roll.
    if (minus && sides) return "";
    const next = sides ? `${count || 1}d${sides}` : flat;
    end = part.lastIndex;
    found += found || minus ? `${minus ? "-" : "+"}${next}` : next;
  }
  // "2d6 + STR" goes on with something we cannot add, so 2d6 alone would be too little.
  return /^[\p{L}\s]*[+−-]/u.test(text.slice(end)) ? "" : found;
}

/** Slots per level from the sheet's one text field: "4/3/2", "1st: 4, 2nd: 3" or "1. poziom: 4". */
function slots(text: unknown): Record<string, number> {
  if (typeof text !== "string") return {};
  const found: Record<string, number> = {};
  if (/^\s*\d(\s*\/\s*\d)*\s*$/.test(text)) text.split("/").forEach((n, at) => (found[at + 1] = Number(n)));
  else for (const [, level, n] of text.matchAll(/(?<![\p{L}\d])([1-9])(?:st|nd|rd|th|\.)?(?:[ -]?(?:level|lvl|poziom\p{L}*|poz\.?|kr[ąę]g\p{L}*))?(?:\s*(?:slots?|kom[óo]r\p{L}*))?\s*(?:[:=(]|\s[–-]\s)\s*(\d)(?!\d)/giu)) found[level] = Number(n);
  return found;
}

const NOT_PREPARED = /^\s*(no|not prepared|false|0|nie|nieprzygotowan\p{L}*|nein)\s*$/iu;

/** What a spellcasting section gives: spells, attack bonus, save DC, ability modifier, slots. A bonus
 *  or DC it leaves out is worked out from the ability and the proficiency bonus, where it has both. */
function spellcasting(stats: SheetStats): Partial<Combatant> {
  const section = Object.entries(stats).find(([name]) => SPELL_SECTION.test(name))?.[1];
  if (!section) return {};
  const rows = Array.isArray(section.spells) ? section.spells : [];
  const spells = rows.flatMap((row) => {
    const { name, prepared } = (typeof row === "object" && row !== null ? row : {}) as Record<string, unknown>;
    // A sheet may list a whole spellbook; one marked "no" is not ready for this fight.
    return typeof name === "string" && name.trim() && !NOT_PREPARED.test(String(prepared ?? "")) ? [name.trim().slice(0, 120)] : [];
  });
  const given: Partial<Combatant> = {};
  if (rows.length) given.spells = spells.slice(0, 30);
  const listed = slots(section.slots);
  if (Object.keys(listed).length) given.slots = listed;
  const mod = typeof section.ability === "string" ? modifiers(stats)[abilityOf(section.ability) ?? ""] : undefined;
  const proficiency = stats.combat?.proficiency_bonus;
  const worked = mod !== undefined && typeof proficiency === "number" ? mod + proficiency : null;
  if (typeof section.attack_bonus === "number") given.spellAttack = section.attack_bonus;
  else if (worked !== null) given.spellAttack = worked;
  if (typeof section.save_dc === "number") given.spellDc = section.save_dc;
  else if (worked !== null) given.spellDc = 8 + worked;
  if (mod !== undefined) given.spellMod = mod;
  return given;
}

const cell = (cells: Record<string, unknown>, key: RegExp) => Object.entries(cells).find(([k]) => key.test(k))?.[1];

/** Rows a sheet stores as a list of attacks: name, a to-hit bonus and damage dice. Damage that is
 *  there but cannot be read stays empty, and setup asks for it. A row that never deals damage or
 *  rolls to hit is named in `unread`. */
function attacks(stats: SheetStats): { attacks: Attack[]; unread: string[] } {
  for (const section of Object.values(stats)) {
    for (const value of Object.values(section ?? {})) {
      if (!Array.isArray(value)) continue;
      const unread: string[] = [];
      const rows = value.flatMap((row) => {
        if (typeof row !== "object" || row === null) return [];
        const cells = row as Record<string, unknown>;
        const name = cell(cells, /name|weapon|attack/i);
        const toHit = cell(cells, /hit|bonus/i);
        const damage = cell(cells, /damage|dmg/i);
        const bonus = typeof toHit === "number" ? toHit : typeof toHit === "string" ? Number.parseInt(toHit, 10) : NaN;
        if (typeof name !== "string") return [];
        if (!Number.isFinite(bonus) || typeof damage !== "string" || !damage.trim()) {
          if (Number.isFinite(bonus) || damage) unread.push(name.slice(0, 120));
          return [];
        }
        return [{ name: name.slice(0, 120), toHit: bonus, damage: dice(damage) }];
      });
      if (rows.length) return { attacks: rows.slice(0, 6), unread: [...unread, ...rows.slice(6).map((row) => row.name)] };
    }
  }
  return { attacks: [], unread: [] };
}

/** Names in the sheet's list of features, with what each does. */
function features(stats: SheetStats): { name: string; text: string }[] {
  const rows = Object.values(stats.features ?? {}).find(Array.isArray) ?? [];
  return rows.flatMap((row) => {
    const { name, description } = (typeof row === "object" && row !== null ? row : {}) as Record<string, unknown>;
    return typeof name === "string" && name.trim() ? [{ name: name.trim().slice(0, 120), text: typeof description === "string" ? description : "" }] : [];
  });
}

/** Level from "17d10+68": one Hit Die a level, over every class. */
function levelFromHitDice(stats: SheetStats): number {
  const text = stats.combat?.hit_dice;
  if (typeof text !== "string") return 0;
  const total = [...text.matchAll(/(\d+)\s*[dk]\s*\d+/gi)].reduce((sum, [, n]) => sum + Number(n), 0);
  return total <= 30 ? total : 0;
}

const FIGHTER = /fighter|wojowni/;
const TWO_ATTACKS = /barbarian|barbarzyn|monk|mnich|paladin|paladyn|ranger|lowc|tropiciel/;
const EXTRA_ATTACK = /^(extra attack|dodatkowy atak)/;
const MULTIATTACK = /^(multiattack|wieloatak)/;
const COUNT = [/\b(two|twice|dwa|dwoch|dwukrotnie|2)\b/, /\b(three|trzy|trzech|3)\b/, /\b(four|cztery|czterech|4)\b/, /\b(five|piec|5)\b/];

/** Attacks a turn, and what that comes from: a stat block's Multiattack, an Extra Attack feature, or
 *  the class at its level (SRD class tables). A mix of classes counts only with a level for each. */
function attacksATurn(className: string, level: number, isPc: boolean, listed: { name: string; text: string }[]): { multiattack: number; multiattackFrom: string } {
  const multi = listed.find((f) => MULTIATTACK.test(plain(f.name)));
  const many = multi ? COUNT.findIndex((word) => word.test(plain(multi.text))) : -1;
  if (multi && many >= 0) return { multiattack: many + 2, multiattackFrom: multi.name };
  if (isPc) {
    const classes = className.split(/[/,+&]| i | and /).map((part) => ({ part: plain(part), level: Number(part.match(/\d+/)?.[0] ?? NaN) }));
    const best = Math.max(
      1,
      ...classes.map((one) => {
        const at = Number.isFinite(one.level) ? one.level : classes.length === 1 ? level : 0;
        if (FIGHTER.test(one.part)) return at >= 20 ? 4 : at >= 11 ? 3 : at >= 5 ? 2 : 1;
        return TWO_ATTACKS.test(one.part) && at >= 5 ? 2 : 1;
      }),
    );
    if (best > 1) return { multiattack: best, multiattackFrom: `${className.trim()}${/\d/.test(className) ? "" : ` ${level}`}`.slice(0, 80) };
  }
  const extra = listed.find((f) => EXTRA_ATTACK.test(plain(f.name)));
  return extra ? { multiattack: 2, multiattackFrom: extra.name } : { multiattack: 1, multiattackFrom: "" };
}

// ——— Traveller ———

const HAND = /(blade|sword|knife|dagger|cutlass|axe|spear|club|baton|staff|cudgel|claws?|bite|teeth|horns?)\b|miecz|nóż|sztylet|szabl|topór|pałk|pazur/i;
// The first pattern a weapon's name matches gives its skill; a gun is a slug thrower, a hand weapon a blade.
const GUN_SKILLS: [RegExp, string, string][] = [
  [/grenade|granat/i, "athletics", "dexterity"],
  [/launcher|rocket|missile|wyrzutni|rakiet/i, "heavy_weapons", "portable"],
  [/laser|plasma|fusion|energy|energet|plazm/i, "gun_combat", "energy"],
  [/bow\b|musket|łuk|kusz/i, "gun_combat", "archaic"],
  [/./, "gun_combat", "slug"],
];
const HAND_SKILLS: [RegExp, string, string][] = [
  [/claw|bite|teeth|horn|pazur/i, "melee", "natural"],
  [/club|baton|staff|cudgel|pałk/i, "melee", "bludgeon"],
  [/./, "melee", "blade"],
];

/** The sheet's skills by key, with the rows of its "Other speciality" list keyed the same way:
 *  Gun Combat, Slug is gun_combat_slug. */
function sheetSkills(stats: SheetStats): Record<string, StatValue> {
  const { skills: rows, ...skills } = stats.skills ?? {};
  for (const row of Array.isArray(rows) ? rows : []) {
    const { name, speciality, level } = (typeof row === "object" && row !== null ? row : {}) as Record<string, unknown>;
    if (typeof name !== "string" || typeof level !== "number") continue;
    const key = slug(typeof speciality === "string" ? `${name} ${speciality}` : name).replaceAll("-", "_");
    if (typeof skills[key] !== "number") skills[key] = level;
  }
  return skills;
}

/** Level in a skill's speciality. One speciality trained gives the others 0; none is untrained,
 *  which Jack of all Trades makes up for. */
function skillLevel(skills: Record<string, StatValue>, group: string, speciality: string): number {
  const own = skills[`${group}_${speciality}`] ?? skills[group];
  if (typeof own === "number") return own;
  if (Object.entries(skills).some(([key, value]) => key.startsWith(`${group}_`) && typeof value === "number")) return 0;
  const jack = skills.jack_of_all_trades;
  return Math.min(0, UNTRAINED + (typeof jack === "number" ? jack : 0));
}

/** "3D-3", "2d6 + 2" or "3k6" as Traveller writes it; empty when it is not dice, so setup asks. */
function travellerDice(damage: unknown): string {
  const match = typeof damage === "string" ? damage.match(/^\s*(\d*)\s*[dk]([36]?)(?![\p{L}\d])(?:\s*([+-])\s*(\d+))?/iu) : null;
  return match ? `${match[1] || 1}D${match[2] === "3" ? 3 : ""}${match[3] ? match[3] + match[4] : ""}` : "";
}

function weapons(stats: SheetStats): Weapon[] {
  const skills = sheetSkills(stats);
  const rows = Array.isArray(stats.combat?.weapons) ? stats.combat.weapons : [];
  return rows.slice(0, 6).flatMap((row) => {
    const { name, range, damage } = (typeof row === "object" && row !== null ? row : {}) as Record<string, unknown>;
    if (typeof name !== "string" || !name.trim()) return [];
    const melee = typeof range === "string" && range.trim() ? /melee|close|wręcz|zwarci/i.test(range) : HAND.test(name);
    const [, group, speciality] = (melee ? HAND_SKILLS : GUN_SKILLS).find(([pattern]) => pattern.test(name))!;
    return [{ name: name.trim().slice(0, 120), melee, skill: skillLevel(skills, group, speciality), damage: travellerDice(damage) }];
  });
}

function travellerStats(stats: SheetStats): TravellerStats {
  const score = (key: string) => (typeof stats.characteristics?.[key] === "number" ? (stats.characteristics[key] as number) : null);
  const protection = stats.combat?.protection;
  return {
    ...NO_STATS,
    strength: score("STR"),
    dexterity: score("DEX"),
    endurance: score("END"),
    intellect: score("INT"),
    protection: typeof protection === "number" ? protection : 0,
    unarmed: skillLevel(sheetSkills(stats), "melee", "unarmed"),
    weapons: weapons(stats),
  };
}

/** A cast character as a fighter: what its sheet has. A missing AC or HP stays missing for the GM
 *  to fill, never a stand-in number (ADR-0038 decision 6). The character itself is never changed. */
export function fromCharacter(
  character: { id: string; name: string; level: number | null; isPlayer: boolean; className?: string; stats: SheetStats },
  side: Side,
  taken: string[],
  rules: Rules = "dnd5e",
): Combatant {
  const fighter: Combatant = {
    ...blankFighter(side, character.name, taken, rules),
    key: keyFor(character.name, taken),
    isPc: character.isPlayer,
    source: character.isPlayer ? "sheet" : "npc",
    characterId: Number(character.id),
  };
  if (rules === "traveller") return { ...fighter, traveller: travellerStats(character.stats) };
  return { ...fighter, ac: null, hp: null, level: 0, ...sheetValues(character) };
}

/** The D&D values a sheet gives, and only those: one it says nothing about is left out, so reading a
 *  sheet again never wipes what the GM typed in setup. */
export function sheetValues(character: { level: number | null; isPlayer: boolean; className?: string; stats: SheetStats }): Partial<Combatant> {
  const { stats } = character;
  const level = character.level || levelFromHitDice(stats);
  const listed = features(stats);
  const turn = attacksATurn(character.className ?? "", level, character.isPlayer, listed);
  const read = attacks(stats);
  const defences = stats.identity?.defences;
  // Whatever the fight leaves out is named under Not modelled (ADR-0038 decision 5).
  const ignored = [
    ...(typeof defences === "string" && defences.trim() ? [defences.trim().slice(0, 120)] : []),
    ...read.unread,
    ...listed.map((f) => f.name).filter((name) => turn.multiattack === 1 || !(EXTRA_ATTACK.test(plain(name)) || MULTIATTACK.test(plain(name)))),
  ];
  const [ac, hp] = [find(stats, AC), find(stats, HP)];
  const initiative = find(stats, INITIATIVE) ?? modifiers(stats).DEX;
  return {
    ...(ac !== null && { ac }),
    ...(hp !== null && { hp }),
    ...(level > 0 && { level }),
    ...(initiative !== undefined && { initiative }),
    ...spellcasting(stats),
    ...(turn.multiattackFrom && turn),
    saves: saves(stats),
    ...(read.attacks.length > 0 && { attacks: read.attacks }),
    ...(ignored.length > 0 && { features: ignored.slice(0, 30) }),
  };
}

/** Which values the sheet gave, for the row's tag: a D&D fighter with no attack needs one filled. */
export const missing = (c: Combatant) => (!c.traveller && !c.attacks.length && !c.spells.length ? "attack" : null);
