import { create } from "zustand";
import { fetchCast, fetchSheet, runForecast, runReplay } from "../api/crucible";
import { fromCharacter } from "./prefill";
import {
  KEPT_LABELS,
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
} from "./types";

export type CrucibleTab = "list" | "setup" | "forecast" | "replay";

/** Crucible's page state. It lives here, not in the component, so Quillbert's tools (ADR-0040)
 *  change what the GM sees whether or not the page is open, and the panel can describe it. */
type CrucibleState = {
  campaignId: string | null;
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
  tab: "list",
  draft: null,
  saved: null,
  handEdits: false,
  fromChat: false,
  forecast: null,
  forecastOf: null,
  running: false,
  error: null,
  replay: null,
  step: 0,
  mounted: false,
};

export const useCrucible = create<CrucibleState>(() => initial);

const set = useCrucible.setState;
const get = useCrucible.getState;

/** The setup as the engine reads it; a change to anything here makes a forecast stale. */
export const setupKey = (draft: EncounterDraft) => JSON.stringify([draft.posture, draft.baseSeed, draft.combatants]);

/** The open encounter differs from what is stored, or was never stored. */
export const isUnsaved = (state: Pick<CrucibleState, "draft" | "saved">) =>
  state.draft !== null &&
  (state.saved === null || state.saved.name !== state.draft.name || setupKey(state.saved) !== setupKey(state.draft));

export const isStale = (state: Pick<CrucibleState, "draft" | "forecast" | "forecastOf">) =>
  state.forecast !== null && state.draft !== null && state.forecastOf !== setupKey(state.draft);

/** A new campaign starts on its list with nothing open. */
export function enterCampaign(campaignId: string) {
  if (get().campaignId !== campaignId) set({ ...initial, campaignId, mounted: get().mounted });
}

/** Signing out leaves nothing of the last GM's setup behind. */
export const resetCrucible = () => set(initial);

export const setMounted = (mounted: boolean) => set({ mounted });
export const showTab = (tab: CrucibleTab) => set({ tab });

const opened = (draft: EncounterDraft, saved: Encounter | null, fromChat = false) =>
  set({ draft, saved, handEdits: false, fromChat, forecast: null, forecastOf: null, replay: null, step: 0, error: null, tab: "setup" });

export const openNew = () => opened(emptyEncounter(), null);

export function openSaved(encounter: Encounter) {
  const { id: _id, engineVersion: _engine, ...draft } = encounter;
  opened(structuredClone(draft), encounter);
}

/** The GM's own edit in setup. */
export function edit(change: (draft: EncounterDraft) => EncounterDraft) {
  const { draft } = get();
  if (draft) set({ draft: change(draft), handEdits: true });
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
    set({ forecast, forecastOf: setupKey(draft), running: false, tab: "forecast", replay: null });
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

type FoeArgs = { name: string; count: number; ac: number | null; hp: number | null; attack: Combatant["attacks"][number] | null; multiattack: number };

/** Checks `open_encounter_draft`'s arguments against the schema the server offered. */
export function parseEncounterDraft(args: unknown): { name: string; posture: Posture; party: string[]; foes: FoeArgs[] } | { error: string } {
  const given = record(args);
  if (!given) return { error: "The draft was not a set of fields." };
  const name = text(given.name, 200);
  if (!name) return { error: "The encounter had no name." };
  const posture = POSTURES.includes(given.posture as Posture) ? (given.posture as Posture) : "steady";
  const party = Array.isArray(given.party) ? given.party.map((n) => text(n, 120)).filter((n): n is string => !!n).slice(0, 8) : [];
  if (!Array.isArray(given.foes) || !given.foes.length) return { error: "The encounter had no foes." };
  const foes: FoeArgs[] = [];
  for (const raw of given.foes.slice(0, 12)) {
    const foe = record(raw);
    const foeName = foe && text(foe.name, 120);
    if (!foe || !foeName) return { error: "A foe had no name." };
    const damage = text(foe.damage, 20);
    const toHit = int(foe.toHit, -2, 20);
    foes.push({
      name: foeName,
      count: int(foe.count, 1, 20) ?? 1,
      ac: int(foe.ac, 5, 30),
      hp: int(foe.hp, 1, 700),
      attack: damage && validDamage(damage) && toHit !== null ? { name: text(foe.attackName, 60) ?? "Attack", toHit, damage } : null,
      multiattack: int(foe.multiattack, 1, 6) ?? 1,
    });
  }
  return { name, posture, party, foes };
}

const sameName = (a: string, b: string) => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

/** Fills setup from the chat: the party and any foe named like a cast character take their sheet's
 *  values; any other foe is the stat line Quillbert gave, marked as its idea (BND-008). */
export async function openEncounterDraft(campaignId: string, args: unknown): Promise<ToolResult> {
  const parsed = parseEncounterDraft(args);
  if ("error" in parsed) return no(`Quillbert’s encounter couldn’t open: ${parsed.error}`);
  if (get().handEdits) return no(UNSAVED);
  enterCampaign(campaignId);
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
      combatants.push(fromCharacter(await fetchSheet(campaignId, match.id), "party", taken()));
    } catch {
      notFound.push(name);
    }
  }
  for (const foe of parsed.foes) {
    const match = cast.find((c) => !c.isPlayer && sameName(c.name, foe.name));
    if (match) {
      try {
        const fighter = fromCharacter(await fetchSheet(campaignId, match.id), "foes", taken());
        const attacks = fighter.attacks.length ? fighter.attacks : foe.attack ? [foe.attack] : [];
        const filled = { ...fighter, count: foe.count, attacks, ac: fighter.ac ?? foe.ac, hp: fighter.hp ?? foe.hp };
        // A value the sheet lacked is Quillbert's, so the row says so (BND-008).
        const idea = attacks.length !== fighter.attacks.length || filled.ac !== fighter.ac || filled.hp !== fighter.hp;
        combatants.push(idea ? { ...filled, source: "idea" } : filled);
        continue;
      } catch {
        // Falls through to Quillbert's stat line.
      }
    }
    const fighter = blankFighter("foes", foe.name, taken());
    combatants.push({
      ...fighter,
      count: foe.count,
      ac: foe.ac ?? fighter.ac,
      hp: foe.hp ?? fighter.hp,
      attacks: foe.attack ? [foe.attack] : [],
      multiattack: foe.multiattack,
      source: "idea",
    });
  }
  opened({ name: parsed.name, posture: parsed.posture, baseSeed: newSeed(), combatants }, null, true);
  const missing = notFound.length ? ` Not in Players: ${notFound.join(", ")}.` : "";
  return ok(`Set up ${parsed.name} in Crucible.${missing}`);
}

export function setPostureFromChat(args: unknown): ToolResult {
  const posture = record(args)?.posture;
  if (!POSTURES.includes(posture as Posture)) return no("Quillbert asked for a posture Crucible doesn’t have.");
  const { draft, handEdits } = get();
  if (!draft) return no("Open an encounter in Crucible first.");
  if (handEdits) return no(UNSAVED);
  set({ draft: { ...draft, posture: posture as Posture }, tab: get().tab === "list" ? "setup" : get().tab });
  return ok(`Switched the party to ${posture}.`);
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

// ——— The view the panel sends as AG-UI context (ADR-0040 decision 3). ———

const sideNames = (combatants: Combatant[], side: Combatant["side"]) =>
  combatants.filter((c) => c.side === side).map((c) => (c.count > 1 ? `${c.name} ×${c.count}` : c.name));

/** What the Crucible page shows, or nothing when it is not on screen. */
export function crucibleView(): { description: string; value: string }[] {
  const state = get();
  if (!state.mounted || !state.draft) return [];
  const forecast = state.forecast && !isStale(state) ? state.forecast : null;
  const view = {
    encounter: state.draft.name,
    saved: !isUnsaved(state),
    party: sideNames(state.draft.combatants, "party"),
    foes: sideNames(state.draft.combatants, "foes"),
    posture: state.draft.posture,
    forecast: forecast && {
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
