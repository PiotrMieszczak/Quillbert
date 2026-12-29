import { create } from "zustand";
import { fetchCast, fetchDifficulty, fetchSheet, runForecast, runReplay } from "../api/crucible";
import { DIFFICULTIES, DIFFICULTY_LABEL, fightSize, oddValues, resized, sizeText, xpText, type Difficulty, type SrdDifficulty } from "./difficulty";
import { dice, fromCharacter, sheetValues } from "./prefill";
import {
  KEPT_LABELS,
  NO_STATS,
  POSTURES,
  blankFighter,
  emptyEncounter,
  newSeed,
  problems,
  validDamage,
  type Combatant,
  type Encounter,
  type EncounterDraft,
  type Fight,
  type Forecast,
  type KeptLabel,
  type Posture,
  type Rules,
  type TravellerStats,
} from "./types";

export type CrucibleTab = "list" | "setup" | "forecast" | "replay";

/** Crucible's page state. It lives here, not in the component, so Quillbert's tools (ADR-0040)
 *  change what the GM sees whether or not the page is open, and the panel can describe it. */
type CrucibleState = {
  campaignId: string | null;
  /** The stat block this campaign fights with. */
  rules: Rules;
  /** The SRD's encounter budget; null while it loads and where the system has none. */
  srd: SrdDifficulty | null;
  /** The GM's own encounter rule Quillbert sized the open fight by. Not saved. */
  sizedBy: string | null;
  tab: CrucibleTab;
  /** The open encounter, saved or not. */
  draft: EncounterDraft | null;
  /** The stored copy when the open encounter is saved; null for an unsaved one. */
  saved: Encounter | null;
  /** The GM changed setup by hand since it was opened, filled or saved. Quillbert never acts
   *  over that (ADR-0040 decision 1). */
  handEdits: boolean;
  /** Quillbert filled setup from the chat, and it is not saved yet. */
  fromChat: boolean;
  forecast: Forecast | null;
  /** The setup the forecast was run on, so a changed setup shows its odds as out of date. */
  forecastOf: string | null;
  /** What each setup gave in this visit, newest last, so going back to one brings its results back. */
  ran: { of: string; forecast: Forecast }[];
  running: boolean;
  error: string | null;
  replay: { index: number; label: KeptLabel | null; fight: Fight } | null;
  /** How many of the replay's events are shown. */
  step: number;
  /** The page is on screen: only then does the panel send its view. */
  mounted: boolean;
};

const initial: CrucibleState = {
  campaignId: null,
  rules: "dnd5e",
  srd: null,
  sizedBy: null,
  tab: "list",
  draft: null,
  saved: null,
  handEdits: false,
  fromChat: false,
  forecast: null,
  forecastOf: null,
  ran: [],
  running: false,
  error: null,
  replay: null,
  step: 0,
  mounted: false,
};

export const useCrucible = create<CrucibleState>(() => initial);

const set = useCrucible.setState;
const get = useCrucible.getState;

/** The setup as the engine reads it; a change to anything here makes a forecast stale. A CR is
 *  not among it: it sizes the fight and changes no roll. */
export const setupKey = (draft: EncounterDraft) =>
  // Sorted keys: the server returns a combatant's fields in its own order.
  JSON.stringify([draft.posture, draft.baseSeed, draft.combatants], (key, value: unknown) =>
    key === "cr" ? undefined : record(value) ? Object.fromEntries(Object.entries(value as object).sort(([a], [b]) => (a < b ? -1 : 1))) : value,
  );

const ratings = (draft: EncounterDraft) => draft.combatants.map((c) => c.cr ?? "").join();

/** The open encounter differs from what is stored, or was never stored. */
export const isUnsaved = (state: Pick<CrucibleState, "draft" | "saved">) =>
  state.draft !== null &&
  (state.saved === null || state.saved.name !== state.draft.name || setupKey(state.saved) !== setupKey(state.draft) || ratings(state.saved) !== ratings(state.draft));

export const isStale = (state: Pick<CrucibleState, "draft" | "forecast" | "forecastOf">) =>
  state.forecast !== null && state.draft !== null && state.forecastOf !== setupKey(state.draft);

/** A new campaign starts on its list with nothing open. */
export function enterCampaign(campaignId: string, rules: Rules = "dnd5e") {
  if (get().campaignId !== campaignId) set({ ...initial, campaignId, rules, mounted: get().mounted });
  if (rules === "dnd5e" && !get().srd) void loadSrd(campaignId);
}

/** The SRD's budget for this campaign. Without it the page shows no size, and everything else works. */
async function loadSrd(campaignId: string): Promise<SrdDifficulty | null> {
  if (get().srd) return get().srd;
  const srd = await fetchDifficulty(campaignId).catch(() => null);
  if (get().campaignId !== campaignId) return null;
  if (srd) set({ srd });
  return srd;
}

/** Signing out leaves nothing of the last GM's setup behind. */
export const resetCrucible = () => set(initial);

export const setMounted = (mounted: boolean) => set({ mounted });
export const showTab = (tab: CrucibleTab) => set({ tab });

/** Where the Crucible page is now. */
export function cruciblePlace() {
  const { tab, draft, saved } = get();
  return tab === "list" || !draft ? "crucible" : `crucible/${saved?.id ?? "new"}`;
}

const RAN_KEPT = 20;

/** The setup changed to `draft`: if that one already ran, its own results come back (the engine
 *  gives the same ones for the same setup). If not, nothing here changes and the last results
 *  stay on screen as out of date. */
function resultsOf(draft: EncounterDraft): Partial<CrucibleState> {
  const { ran, forecastOf, tab } = get();
  const of = setupKey(draft);
  const known = of === forecastOf ? undefined : ran.find((r) => r.of === of);
  // The open replay is of the other setup's fight.
  return known ? { forecast: known.forecast, forecastOf: of, replay: null, step: 0, tab: tab === "replay" ? "forecast" : tab } : {};
}

const opened = (draft: EncounterDraft, saved: Encounter | null, fromChat = false, sizedBy: string | null = null) => {
  set({ draft, saved, handEdits: false, fromChat, sizedBy, forecast: null, forecastOf: null, replay: null, step: 0, error: null, tab: "setup" });
  set(resultsOf(draft));
};

export const openNew = () => opened(emptyEncounter(), null);

export function openSaved(encounter: Encounter) {
  const { id: _id, engineVersion: _engine, ...draft } = encounter;
  const combatants = structuredClone(draft.combatants);
  if (get().rules === "traveller") {
    // Saved before Crucible knew Traveller: its D&D stand-ins go, and the sheets fill it in again.
    const old = combatants.filter((c) => !c.traveller);
    for (const c of old) Object.assign(c, { ac: null, hp: null, attacks: [], traveller: { ...NO_STATS } });
    if (old.length) void refill(encounter.id, old);
  }
  opened({ ...draft, combatants }, encounter);
}

/** Gives rows of the open encounter their characters' own values again, unless the GM got there first. */
async function refill(encounterId: string, rows: Combatant[]) {
  const { campaignId } = get();
  const fresh = await Promise.all(
    rows.map((c) => (c.characterId === null || !campaignId ? null : fetchSheet(campaignId, String(c.characterId)).then((sheet) => fromCharacter(sheet, c.side, [], "traveller"), () => null))),
  );
  const { draft, saved, handEdits } = get();
  if (!draft || saved?.id !== encounterId || handEdits) return;
  const filled = new Map(rows.map((c, at) => [c.key, fresh[at]?.traveller]));
  set({ draft: { ...draft, combatants: draft.combatants.map((c) => ({ ...c, traveller: filled.get(c.key) ?? c.traveller })) } });
}

/** Reads the sheets of the open encounter's characters again, over the values it holds for them. It
 *  changes setup on screen only. What a sheet lacks, or a sheet that cannot be read, keeps the value in setup. */
export async function rereadSheets(): Promise<{ read: number; failed: string[] }> {
  const { campaignId, draft, rules, handEdits } = get();
  const rows = draft?.combatants.filter((c) => c.characterId !== null) ?? [];
  if (!campaignId || !rows.length) return { read: 0, failed: [] };
  const sheets = await Promise.all(rows.map((c) => fetchSheet(campaignId, String(c.characterId)).catch(() => null)));
  const fresh = new Map<string, Combatant>();
  rows.forEach((c, at) => {
    const sheet = sheets[at];
    if (sheet) fresh.set(c.key, refreshed(c, sheet, rules));
  });
  const now = get();
  // Another encounter was opened, or the GM began to edit this one, while the sheets loaded.
  if (now.campaignId !== campaignId || now.draft?.baseSeed !== draft?.baseSeed || now.handEdits !== handEdits) return { read: 0, failed: [] };
  if (fresh.size) edit((d) => ({ ...d, combatants: d.combatants.map((c) => fresh.get(c.key) ?? c) }));
  return { read: fresh.size, failed: rows.filter((c) => !fresh.has(c.key)).map((c) => c.name) };
}

/** The GM's own edit in setup. */
export function edit(change: (draft: EncounterDraft) => EncounterDraft) {
  const { draft } = get();
  if (!draft) return;
  const next = change(draft);
  set({ draft: next, handEdits: true, ...resultsOf(next) });
}

export function setPostureByHand(posture: Posture) {
  edit((draft) => ({ ...draft, posture }));
}

/** The stored copy after Save: setup now matches it. */
export function markSaved(encounter: Encounter) {
  const { draft } = get();
  set({ saved: encounter, handEdits: false, fromChat: false, draft: draft && { ...draft, name: encounter.name } });
}

/** Back to the stored copy, or closed when there is none. */
export function discard() {
  const { saved } = get();
  if (saved) openSaved(saved);
  else set({ draft: null, saved: null, handEdits: false, fromChat: false, forecast: null, forecastOf: null, replay: null, tab: "list" });
}

export function forgetDeleted(id: string) {
  if (get().saved?.id === id) set({ draft: null, saved: null, handEdits: false, forecast: null, forecastOf: null, replay: null, tab: "list" });
}

export const reseed = () => edit((draft) => ({ ...draft, baseSeed: newSeed() }));

const message = (failure: unknown) => (failure instanceof Error ? failure.message : "Something went wrong.");

/** Runs 1,000 fights of what is on screen; the stored encounter when nothing differs from it. */
export async function run(): Promise<string | null> {
  const state = get();
  if (!state.campaignId || !state.draft) return "Open an encounter first.";
  // One at a time (ADR-0039); the server refuses a second one too.
  if (state.running) return "A forecast is already running.";
  const blocked = problems(state.draft);
  if (blocked.length) {
    set({ error: blocked.join(" "), tab: "setup" });
    return blocked.join(" ");
  }
  const draft = state.draft;
  set({ running: true, error: null });
  try {
    const forecast = await runForecast(state.campaignId, isUnsaved(state) ? null : state.saved!.id, draft);
    const of = setupKey(draft);
    set({ forecast, forecastOf: of, ran: [...get().ran.filter((r) => r.of !== of), { of, forecast }].slice(-RAN_KEPT), running: false, tab: "forecast", replay: null });
    return null;
  } catch (failure) {
    set({ running: false, error: message(failure) });
    return message(failure);
  }
}

/** One fight of the forecast, from its start. */
export async function replay(index: number, label: KeptLabel | null = null): Promise<string | null> {
  const state = get();
  if (!state.campaignId || !state.draft || !state.forecast) return "Run the forecast first.";
  set({ error: null });
  try {
    const fight = await runReplay(state.campaignId, isUnsaved(state) ? null : state.saved!.id, state.draft, index);
    set({ replay: { index, label, fight }, step: Math.min(1, fight.events.length), tab: "replay" });
    return null;
  } catch (failure) {
    set({ error: message(failure) });
    return message(failure);
  }
}

export const setStep = (step: number) => {
  const total = get().replay?.fight.events.length ?? 0;
  set({ step: Math.max(0, Math.min(total, step)) });
};

// ——— Quillbert's tools (ADR-0040). Each changes the screen only; none saves. ———

const UNSAVED = "You have unsaved changes in Crucible, so Quillbert left them alone. Save or discard them, then ask again.";

type ToolResult = { text: string; failed: boolean };
const ok = (text: string): ToolResult => ({ text, failed: false });
const no = (text: string): ToolResult => ({ text, failed: true });

const record = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
const int = (value: unknown, low: number, high: number) =>
  typeof value === "number" && Number.isInteger(value) && value >= low && value <= high ? value : null;
const text = (value: unknown, limit: number) => (typeof value === "string" && value.trim() ? value.trim().slice(0, limit) : null);

type FoeArgs = { name: string; count: number; cr: string | null; traveller: TravellerStats | null; ac: number | null; hp: number | null; attacks: Combatant["attacks"]; multiattack: number; initiative: number; saves: Combatant["saves"]; magic: Magic | null };
/** A foe's spellcasting; a foe without any has none of the fields to overwrite. */
type Magic = Pick<Combatant, "level" | "spells" | "slots" | "spellDc" | "spellAttack" | "spellMod">;

const foeSaves = (value: unknown): Combatant["saves"] =>
  Object.fromEntries(Object.entries(record(value) ?? {}).filter(([key, bonus]) => /^(STR|DEX|CON|INT|WIS|CHA)$/.test(key) && int(bonus, -5, 20) !== null)) as Combatant["saves"];

/** What a foe casts with. Its attack bonus and modifier follow from the DC and level, as the rules
 *  have them: DC = 8 + proficiency + modifier. Quillbert may list more spells than it was asked for:
 *  all are kept, and the forecast names the ones it does not play. */
function foeMagic(foe: Record<string, unknown>): Magic | null {
  const spells = (Array.isArray(foe.spells) ? foe.spells : []).map((name) => text(name, 60)).filter((name): name is string => !!name).slice(0, 30);
  if (!spells.length) return null;
  // Left out by Quillbert: 0, and setup asks for it, never a stand-in.
  const level = int(foe.casterLevel, 1, 20) ?? 0;
  const spellDc = int(foe.saveDc, 8, 30) ?? 0;
  const spellAttack = spellDc ? spellDc - 8 : 0;
  const slots = Object.fromEntries(Object.entries(record(foe.slots) ?? {}).filter(([key, n]) => /^[1-9]$/.test(key) && int(n, 1, 9) !== null)) as Magic["slots"];
  return { level, spells, slots, spellDc, spellAttack, spellMod: spellDc && level ? Math.max(-5, spellAttack - 2 - Math.floor((level - 1) / 4)) : 0 };
}

/** A Traveller foe line; a characteristic Quillbert left out is an average 7. */
function travellerFoe(foe: Record<string, unknown>): TravellerStats {
  const listed = Array.isArray(foe.weapons) ? foe.weapons.slice(0, 4).map(record).filter((w) => !!w) : [];
  const weapons = listed.flatMap((w) => {
    const damage = text(w.damage, 20);
    const name = text(w.name, 60);
    // A weapon named without usable dice stays, and setup asks for its damage.
    return name || damage ? [{ name: name ?? "Weapon", skill: int(w.skill, -3, 6) ?? 0, melee: w.melee === true, damage: damage && validDamage(damage, "traveller") ? damage : "" }] : [];
  });
  return {
    ...NO_STATS,
    strength: int(foe.strength, 1, 30) ?? 7,
    dexterity: int(foe.dexterity, 1, 30) ?? 7,
    endurance: int(foe.endurance, 1, 30) ?? 7,
    protection: int(foe.protection, 0, 50) ?? 0,
    unarmed: 0,
    weapons,
  };
}

/** What the sheet has, and Quillbert's values where it has none (BND-008 marks the row).
 *  `armoured`: the sheet gives a Protection, 0 included. */
const mixed = (sheet: TravellerStats, idea: TravellerStats, armoured: boolean): TravellerStats => ({
  ...sheet,
  strength: sheet.strength ?? idea.strength,
  dexterity: sheet.dexterity ?? idea.dexterity,
  endurance: sheet.endurance ?? idea.endurance,
  protection: armoured ? sheet.protection : idea.protection,
  weapons: sheet.weapons.length ? sheet.weapons : idea.weapons,
});

const RATING = /^(0|1\/[248]|[12]?[1-9]|10|20|30)$/;

/** One row per kind of foe (#292). Quillbert may repeat a foe: with the full count on a row, a row
 *  for each, a row holding only the name, or a row for a second weapon. Rows of one name whose stats
 *  match apart from count and weapon become one foe with every weapon, and the largest count, or the
 *  number of rows when each stands for one foe. Same name with other stats stays apart. */
function mergeRepeats(rows: { foe: FoeArgs; nameOnly: boolean }[]): FoeArgs[] {
  const nameOf = (foe: FoeArgs) => foe.name.toLocaleLowerCase();
  const body = (foe: FoeArgs) => JSON.stringify([nameOf(foe), foe.ac, foe.hp, foe.traveller && { ...foe.traveller, weapons: [] }]);
  const distinct = <T>(items: T[]) => [...new Map(items.map((item) => [JSON.stringify(item), item])).values()];
  const groups = new Map<string, FoeArgs[]>();
  for (const { foe, nameOnly } of rows) {
    // A bare name repeats the described foe of that name, wherever it stands in the list.
    const described = nameOnly ? rows.find((row) => !row.nameOnly && nameOf(row.foe) === nameOf(foe)) : undefined;
    const key = body(described?.foe ?? foe);
    groups.set(key, described ? [...(groups.get(key) ?? []), { ...described.foe, count: foe.count }] : [...(groups.get(key) ?? []), foe]);
  }
  return [...groups.values()].map((same) => {
    const [first] = same;
    const largest = Math.max(...same.map((foe) => foe.count));
    const weapons = distinct(same.flatMap((foe) => foe.traveller?.weapons ?? [])).slice(0, 6);
    // Only rows that name the same weapon stand for one foe each; another weapon is the same foe's.
    const alike = Math.max(...distinct(same.map((foe) => arms(foe))).map((key) => same.filter((foe) => arms(foe) === key).length));
    return {
      ...first,
      count: largest === 1 ? alike : largest,
      attacks: distinct(same.flatMap((foe) => foe.attacks)).slice(0, 6),
      traveller: first.traveller && { ...first.traveller, weapons },
      magic: same.find((foe) => foe.magic)?.magic ?? null,
      cr: same.find((foe) => foe.cr)?.cr ?? null,
    };
  });
}
const arms = (foe: FoeArgs) => JSON.stringify([foe.attacks, foe.traveller?.weapons]);

/** A row with its sheet's values, and its own where the sheet has none. */
function refreshed(row: Combatant, character: Awaited<ReturnType<typeof fetchSheet>>, rules: Rules): Combatant {
  const sheet = fromCharacter(character, row.side, [], rules);
  const same = { key: row.key, count: row.count };
  let next: Combatant;
  if (sheet.traveller) {
    const armoured = typeof character.stats.combat?.protection === "number";
    next = { ...sheet, ...same, traveller: row.traveller ? mixed(sheet.traveller, row.traveller, armoured) : sheet.traveller };
  } else {
    const values = sheetValues(character);
    // A number of attacks worked out from the old sheet goes with it; one the GM typed stays.
    const turn = row.multiattackFrom ? { multiattack: 1, multiattackFrom: "" } : {};
    next = { ...row, ...turn, name: sheet.name, isPc: sheet.isPc, source: sheet.source, ...values, saves: { ...row.saves, ...values.saves } };
  }
  const kept = (Object.keys(sheet) as (keyof Combatant)[]).some((field) => !(field in same) && JSON.stringify(next[field]) !== JSON.stringify(sheet[field]));
  // A value of Quillbert's that stays keeps its mark (BND-008).
  return kept && row.source === "idea" ? { ...next, source: "idea" } : next;
}

/** The chat names the source; the page shows the rule without its [S1]. */
const withoutLabels = (rule: unknown) => (typeof rule === "string" ? rule.replace(/\s*\[S\d+(?:[,\s]+S\d+)*\]/g, "") : rule);

/** Checks `open_encounter_draft`'s arguments against the schema the server offered. */
export function parseEncounterDraft(args: unknown, rules: Rules = "dnd5e"): { name: string; posture: Posture; party: string[]; foes: FoeArgs[]; difficulty: Difficulty | null; rule: string | null } | { error: string } {
  const given = record(args);
  if (!given) return { error: "The draft was not a set of fields." };
  const name = text(given.name, 200);
  if (!name) return { error: "The encounter had no name." };
  const posture = POSTURES.includes(given.posture as Posture) ? (given.posture as Posture) : "steady";
  const party = Array.isArray(given.party) ? given.party.map((n) => text(n, 120)).filter((n): n is string => !!n).slice(0, 8) : [];
  if (!Array.isArray(given.foes) || !given.foes.length) return { error: "The encounter had no foes." };
  const foes: { foe: FoeArgs; nameOnly: boolean }[] = [];
  for (const raw of given.foes.slice(0, 12)) {
    const foe = record(raw);
    const foeName = foe && text(foe.name, 120);
    if (!foe || !foeName) return { error: "A foe had no name." };
    const attacks = (Array.isArray(foe.attacks) ? foe.attacks.slice(0, 4) : []).flatMap((raw) => {
      const attack = record(raw);
      const damage = text(attack?.damage, 20);
      const toHit = int(attack?.toHit, -2, 20);
      // Damage that is no dice stays empty, and setup asks for it.
      return damage && toHit !== null ? [{ name: text(attack?.name, 60) ?? "Attack", toHit, damage: dice(damage) }] : [];
    });
    const nameOnly = Object.keys(foe).every((key) => key === "name" || key === "count");
    foes.push({ nameOnly, foe: {
      name: foeName,
      count: int(foe.count, 1, 20) ?? 1,
      cr: typeof foe.cr === "string" && RATING.test(foe.cr) ? foe.cr : null,
      traveller: rules === "traveller" ? travellerFoe(foe) : null,
      ac: int(foe.ac, 5, 30),
      hp: int(foe.hp, 1, 700),
      attacks,
      multiattack: int(foe.multiattack, 1, 6) ?? 1,
      initiative: int(foe.initiative, -5, 20) ?? 0,
      saves: foeSaves(foe.saves),
      magic: rules === "traveller" ? null : foeMagic(foe),
    } });
  }
  const difficulty = DIFFICULTIES.find((d) => d === given.difficulty) ?? null;
  return { name, posture, party, foes: mergeRepeats(foes), difficulty, rule: text(withoutLabels(given.rule), 300) };
}

const sameName = (a: string, b: string) => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

/** Fills setup from the chat: the party and any foe named like a cast character take their sheet's
 *  values; any other foe is the stat line Quillbert gave, marked as its idea (BND-008). */
export async function openEncounterDraft(campaignId: string, args: unknown, rules: Rules = "dnd5e"): Promise<ToolResult> {
  const parsed = parseEncounterDraft(args, rules);
  if ("error" in parsed) return no(`Quillbert’s encounter couldn’t open: ${parsed.error}`);
  if (get().handEdits) return no(UNSAVED);
  enterCampaign(campaignId, rules);
  let cast: Awaited<ReturnType<typeof fetchCast>> = [];
  try {
    cast = await fetchCast(campaignId);
  } catch {
    // The party then stays empty and every foe is Quillbert's stat line; setup says so.
  }
  const combatants: Combatant[] = [];
  const taken = () => combatants.map((c) => c.key);
  const notFound: string[] = [];
  for (const name of parsed.party) {
    const match = cast.find((c) => c.isPlayer && sameName(c.name, name)) ?? cast.find((c) => sameName(c.name, name));
    if (!match) {
      notFound.push(name);
      continue;
    }
    try {
      combatants.push(fromCharacter(await fetchSheet(campaignId, match.id), "party", taken(), rules));
    } catch {
      notFound.push(name);
    }
  }
  for (const foe of parsed.foes) {
    const match = cast.find((c) => !c.isPlayer && sameName(c.name, foe.name));
    if (match) {
      try {
        const sheet = await fetchSheet(campaignId, match.id);
        const fighter = fromCharacter(sheet, "foes", taken(), rules);
        if (fighter.traveller && foe.traveller) {
          const traveller = mixed(fighter.traveller, foe.traveller, typeof sheet.stats.combat?.protection === "number");
          const idea = JSON.stringify(traveller) !== JSON.stringify(fighter.traveller);
          combatants.push({ ...fighter, count: foe.count, traveller, source: idea ? "idea" : fighter.source });
          continue;
        }
        const attacks = fighter.attacks.length ? fighter.attacks : foe.attacks;
        const magic = fighter.spells.length ? null : foe.magic;
        const filled = { ...fighter, count: foe.count, cr: foe.cr, attacks, ac: fighter.ac ?? foe.ac, hp: fighter.hp ?? foe.hp, ...magic, level: fighter.level || (magic?.level ?? 0) };
        // A value the sheet lacked is Quillbert's, so the row says so (BND-008).
        const idea = magic !== null || foe.cr !== null || attacks.length !== fighter.attacks.length || filled.ac !== fighter.ac || filled.hp !== fighter.hp;
        combatants.push(idea ? { ...filled, source: "idea" } : filled);
        continue;
      } catch {
        // Falls through to Quillbert's stat line.
      }
    }
    const fighter = blankFighter("foes", foe.name, taken(), rules);
    combatants.push({
      ...fighter,
      count: foe.count,
      cr: rules === "traveller" ? null : foe.cr,
      // Left out by Quillbert: setup asks for it, never a stand-in (#283).
      ac: rules === "traveller" ? null : foe.ac,
      hp: rules === "traveller" ? null : foe.hp,
      attacks: rules === "traveller" ? [] : foe.attacks,
      multiattack: foe.multiattack,
      initiative: foe.initiative,
      saves: foe.saves,
      ...foe.magic,
      traveller: foe.traveller,
      source: "idea",
    });
  }
  opened({ name: parsed.name, posture: parsed.posture, baseSeed: newSeed(), combatants }, null, true, parsed.rule);
  const srd = rules === "dnd5e" ? await loadSrd(campaignId) : null;
  const missing = notFound.length ? ` Not in Players: ${notFound.join(", ")}.` : "";
  return ok(`Set up ${parsed.name} in Crucible.${missing}${srd ? sizeSaid(fightSize(combatants, srd), parsed.rule ? null : parsed.difficulty) : ""}`);
}

/** The SRD size, and whether it is the one that was asked for. */
function sizeSaid(size: ReturnType<typeof fightSize>, asked: Difficulty | null): string {
  const said = sizeText(size);
  if (!said) return "";
  return ` By the SRD: ${said}.${asked && size.level !== asked ? ` That is not the ${DIFFICULTY_LABEL[asked]} fight Quillbert aimed for.` : ""}`;
}

/** Changes how many foes there are until the fight is the size asked for, on screen only. */
export async function setDifficultyFromChat(args: unknown): Promise<ToolResult> {
  const asked = DIFFICULTIES.find((d) => d === record(args)?.difficulty);
  if (!asked) return no("Quillbert asked for a difficulty the SRD doesn’t have.");
  const { campaignId, rules } = get();
  if (!campaignId || !get().draft) return no("Open an encounter in Crucible first.");
  const srd = rules === "dnd5e" ? await loadSrd(campaignId) : null;
  // Read after the wait: the GM may have gone on in the meantime.
  const { draft, handEdits, tab } = get();
  if (!draft || get().campaignId !== campaignId) return no("Open an encounter in Crucible first.");
  if (handEdits) return no(UNSAVED);
  if (!srd) return no("Crucible has no encounter budget for this campaign, so nothing was resized.");
  const size = fightSize(draft.combatants, srd);
  if (size.noLevel.length) return no(`Give ${size.noLevel.join(", ")} a level first: the budget comes from it.`);
  if (size.noCr.length) return no(`Give ${size.noCr.join(", ")} a CR first: the budget is spent on it.`);
  if (!size.level) return no("Add the party and at least one foe first.");
  if (size.level === asked) return ok(`Already ${sizeText(size)} by the SRD, so nothing changed.`);
  const combatants = resized(draft.combatants, srd, asked);
  if (!combatants) {
    const most = size.budget![DIFFICULTIES.indexOf(asked)];
    return no(`These foes can’t make a ${DIFFICULTY_LABEL[asked]} fight (up to ${xpText(most)} XP) in any number, so nothing changed. It needs other foes.`);
  }
  const next = { ...draft, combatants };
  // The SRD's budget sized it now, not the GM's rule.
  set({ draft: next, sizedBy: null, tab: tab === "list" ? "setup" : tab });
  set(resultsOf(next));
  return ok(`Resized to ${sizeText(fightSize(combatants, srd))}: ${sideNames(combatants, "foes").join(", ")}.`);
}

export function setPostureFromChat(args: unknown): ToolResult {
  const posture = record(args)?.posture;
  if (!POSTURES.includes(posture as Posture)) return no("Quillbert asked for a posture Crucible doesn’t have.");
  const { draft, handEdits, rules } = get();
  if (rules === "traveller") return no("Traveller fights have no party posture.");
  if (!draft) return no("Open an encounter in Crucible first.");
  if (handEdits) return no(UNSAVED);
  const next = { ...draft, posture: posture as Posture };
  set({ draft: next, tab: get().tab === "list" ? "setup" : get().tab });
  set(resultsOf(next));
  return ok(`Switched the party to ${posture}.`);
}

export async function rereadFromChat(): Promise<ToolResult> {
  const { draft, handEdits } = get();
  if (!draft) return no("Open an encounter in Crucible first.");
  if (handEdits) return no(UNSAVED);
  const { read, failed } = await rereadSheets();
  if (!read) return no(failed.length ? `Couldn’t read the sheets of ${failed.join(", ")}.` : "Nobody in this fight comes from a character sheet.");
  // The change is Quillbert's, not the GM's hand edit, so it may go on to run the fight.
  set({ handEdits: false, tab: "setup" });
  return ok(`Read ${read === 1 ? "1 sheet" : `${read} sheets`} again.${failed.length ? ` Couldn’t read: ${failed.join(", ")}.` : ""}`);
}

export async function runFromChat(): Promise<ToolResult> {
  if (!get().draft) return no("Open an encounter in Crucible first.");
  const failure = await run();
  return failure ? no(`The forecast didn’t run: ${failure}`) : ok("Ran 1,000 fights.");
}

export async function replayFromChat(args: unknown): Promise<ToolResult> {
  const given = record(args) ?? {};
  let { forecast } = get();
  if (!forecast || isStale(get())) {
    const failure = await run();
    if (failure) return no(`The forecast didn’t run: ${failure}`);
    forecast = get().forecast!;
  }
  const label = KEPT_LABELS.includes(given.kept as KeptLabel) ? (given.kept as KeptLabel) : null;
  const kept = label ? forecast.kept.find((k) => k.label === label) : undefined;
  if (label && !kept) return no(`This forecast has no ${label.toLowerCase()} fight.`);
  const index = kept?.index ?? int(given.index, 0, forecast.fights - 1) ?? forecast.kept[0]?.index ?? 0;
  const failure = await replay(index, kept?.label ?? null);
  return failure ? no(`The replay didn’t open: ${failure}`) : ok(`Opened fight ${index + 1}.`);
}

// ——— The view the panel sends as AG-UI context (ADR-0040 decision 3, ADR-0045). ———

const sideNames = (combatants: Combatant[], side: Combatant["side"]) =>
  combatants.filter((c) => c.side === side).map((c) => (c.count > 1 ? `${c.name} ×${c.count}` : c.name));

/** The fight's SRD size as setup shows it, and the GM's rule it was sized by. */
function sizeView({ draft, srd, sizedBy }: CrucibleState) {
  if (!srd) return sizedBy ? { rule: sizedBy } : null;
  const { combatants } = draft!;
  return { rule: sizedBy, ...fightSize(combatants, srd), odd: combatants.filter((c) => oddValues(c, srd).length).map((c) => c.name) };
}

/** What the Crucible page shows, or nothing when it is not on screen. */
export function crucibleView(): { description: string; value: string }[] {
  const state = get();
  if (!state.mounted || !state.draft) return [];
  const { forecast } = state;
  const stale = isStale(state);
  const view = {
    encounter: state.draft.name,
    saved: !isUnsaved(state),
    party: sideNames(state.draft.combatants, "party"),
    foes: sideNames(state.draft.combatants, "foes"),
    posture: state.rules === "traveller" ? null : state.draft.posture,
    difficulty: sizeView(state),
    // What still keeps it from running, in setup's words.
    missing: problems(state.draft),
    forecast: forecast && {
      // Out of date but still on screen: sent, and marked, so Quillbert doesn't say nothing ran.
      stale,
      ranPosture: stale && state.rules !== "traveller" ? (JSON.parse(state.forecastOf!) as [Posture])[0] : null,
      fights: forecast.fights,
      counts: Object.fromEntries(Object.entries(forecast.counts).map(([k, c]) => [k, c.n])),
      // Fights in which a PC died, wipes included: "death" alone counts only wins.
      deaths: forecast.deaths,
      medianRounds: forecast.medianRounds,
      kept: forecast.kept.map(({ label, index, outcome, rounds }) => ({ label, index, outcome, rounds })),
      notModelled: forecast.notModelled,
    },
    replay: state.tab === "replay" && state.replay ? { index: state.replay.index, outcome: state.replay.fight.outcome, rounds: state.replay.fight.rounds } : null,
  };
  return [{ description: "crucible_view", value: JSON.stringify(view) }];
}
