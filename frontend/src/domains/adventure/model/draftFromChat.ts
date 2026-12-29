import { create } from "zustand";
import { useShallow } from "zustand/react/shallow";
import { deskOf, isDirty, NEW, openDesk } from "./desk";
import { emptyAdventure, HOOK_KINDS, MOST, newHook, newScene, withoutIdeaWord, type AdventureDraft, type Involved } from "./written";
import type { HookKind } from "./types";

/** A record the draft names: linked when the campaign has it, listed as new when it does not. */
export type NamedPart = { name: string; role: string };

/** An adventure Quillbert drafted (ADR-0055): the outline, the names it uses, and where each part
 *  came from. `sources` is keyed like a desk's ideas ("premise", "new-3.hook", "new-4"); a part
 *  with no source is an idea. */
export type ChatAdventure = {
  draft: AdventureDraft;
  place: string;
  /** The place each scene names, by the scene's id. */
  scenePlaces: Record<string, string>;
  /** The player character a hook starts from, by the hook's id. */
  hookFor: Record<string, string>;
  characters: NamedPart[];
  factions: NamedPart[];
  sources: Record<string, string[]>;
};

const CITED = ["premise", "background", "timeline"] as const;
const TEXT = { title: MOST.short, premise: MOST.story, background: MOST.story, timeline: MOST.story, levelRange: MOST.levels, place: MOST.short } as const;
const LISTS = ["hooks", "scenes", "endings", "characters", "factions"] as const;
/** What the model says first, to settle whether it may draft and in which language (ADR-0055). */
const SAID_FIRST = ["about", "language", "sources"];

type Fields = Record<string, unknown>;
const isFields = (value: unknown): value is Fields => typeof value === "object" && value !== null && !Array.isArray(value);
class Bad extends Error {}

function text(from: Fields, key: string, most: number): string {
  const value = from[key] ?? "";
  if (typeof value !== "string" || value.length > most) throw new Bad(`The draft’s ${key} is not text of up to ${most} characters.`);
  return withoutIdeaWord(value);
}

/** Only the fields read below are kept: the model sometimes adds read-aloud text to a scene, which
 *  the card does not show and so must not be saved. */
function items(from: Fields, key: string, most: number): Fields[] {
  const value = from[key] ?? [];
  if (!Array.isArray(value) || value.length > most || !value.every(isFields)) throw new Bad(`The draft’s ${key} are not a list of up to ${most}.`);
  return value as Fields[];
}

/** Checks a call's arguments against the schema the server offered. Anything else is an error, and
 *  nothing opens. `sourceName` turns an `S` label into what the GM reads. */
export function parseAdventureDraft(args: unknown, sourceName: (label: string) => string | undefined): ChatAdventure | { error: string } {
  // A label the reply never showed is not a source: the part counts as an idea.
  const cited = (labels: unknown) => [...new Set((Array.isArray(labels) ? labels : []).map((label) => (typeof label === "string" ? sourceName(label) : undefined)).filter((name): name is string => name !== undefined))];
  try {
    if (!isFields(args)) throw new Bad("The draft was not a set of fields.");
    const odd = Object.keys(args).find((key) => !(key in TEXT) && !(LISTS as readonly string[]).includes(key) && !SAID_FIRST.includes(key));
    if (odd) throw new Bad(`The draft has a field the page doesn’t: ${odd}.`);
    const sources: Record<string, string[]> = {};
    const scenePlaces: Record<string, string> = {};
    const hookFor: Record<string, string> = {};
    const own = isFields(args.sources) ? args.sources : {};
    for (const key of CITED) sources[key] = cited(own[key]);

    const hooks = items(args, "hooks", MOST.hooks).map((item) => {
      if (!HOOK_KINDS.includes(item.kind as HookKind)) throw new Bad(`“${String(item.kind)}” is not a kind of hook.`);
      const hook = newHook({ text: text(item, "text", MOST.long), kind: item.kind as HookKind, motivation: text(item, "motivation", MOST.short), isProactive: item.isProactive === true });
      sources[`${hook.id}.hook`] = cited(item.sources);
      const whose = text(item, "playerCharacter", MOST.short);
      if (whose) hookFor[hook.id] = whose;
      return hook;
    });
    const scenes = items(args, "scenes", MOST.scenes).map((item) => {
      const scene = newScene({ title: text(item, "title", MOST.short), purpose: text(item, "purpose", MOST.short), summary: text(item, "summary", MOST.long), isOptional: item.isOptional === true });
      sources[scene.id] = cited(item.sources);
      const place = text(item, "place", MOST.short);
      if (place) scenePlaces[scene.id] = place;
      return scene;
    });
    const endings = args.endings ?? [];
    if (!Array.isArray(endings) || endings.length > MOST.endings || !endings.every((ending) => typeof ending === "string" && ending.length <= MOST.long)) throw new Bad("The draft’s endings are not a list of text.");
    const parts = (key: "characters" | "factions"): NamedPart[] => {
      const all = items(args, key, MOST.involved).map((item) => ({ name: text(item, "name", MOST.short), role: text(item, "role", MOST.short) }));
      // Whoever a hook starts from is in it, listed or not.
      if (key === "characters") all.push(...Object.values(hookFor).map((name) => ({ name, role: "" })));
      return all.filter(({ name }, at) => name && all.findIndex((one) => same(one.name, name)) === at);
    };
    const draft: AdventureDraft = {
      ...emptyAdventure(),
      title: text(args, "title", TEXT.title),
      premise: text(args, "premise", TEXT.premise),
      background: text(args, "background", TEXT.background),
      timeline: text(args, "timeline", TEXT.timeline),
      levelRange: text(args, "levelRange", TEXT.levelRange),
      hooks: hooks.filter((hook) => hook.text),
      scenes,
      endings: (endings as string[]).map((ending) => ending.trim()).filter(Boolean),
    };
    if (!draft.title) throw new Bad("The draft has no title.");
    if (!scenes.length) throw new Bad("The draft has no scenes.");
    return { draft, place: text(args, "place", TEXT.place), scenePlaces, hookFor, characters: parts("characters"), factions: parts("factions"), sources };
  } catch (error) {
    if (error instanceof Bad) return { error: error.message };
    throw error;
  }
}

const same = (a: string, b: string) => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

type Known = { id: string; name: string };
export type MissingName = NamedPart & { type: "character" | "faction" | "region"; /** More than one record has this name. */ twice: boolean };

/** The draft as the page takes it, its names matched to the campaign's records by exact name. What
 *  matches none, or two, is reported and never guessed. */
export function resolveAdventure({ draft, place, scenePlaces, characters: people, factions: powers }: ChatAdventure, records: { characters: Known[]; factions: Known[]; regions: Known[] }) {
  const missing: MissingName[] = [];
  const find = (type: MissingName["type"], among: Known[], name: string, role = ""): string | null => {
    const found = among.filter((record) => same(record.name, name));
    if (found.length === 1) return found[0].id;
    if (!missing.some((one) => one.type === type && same(one.name, name))) missing.push({ type, name, role, twice: found.length > 1 });
    return null;
  };
  const linked = (type: "character" | "faction", among: Known[], parts: NamedPart[]): Involved[] =>
    parts.flatMap(({ name, role }) => {
      const id = find(type, among, name, role);
      return id ? [{ id, role }] : [];
    });
  const characters = linked("character", records.characters, people);
  const factions = linked("faction", records.factions, powers);
  const regionId = place ? find("region", records.regions, place) : null;
  const scenes = draft.scenes.map((scene) => (scenePlaces[scene.id] ? { ...scene, regionId: find("region", records.regions, scenePlaces[scene.id]) } : scene));
  return { draft: { ...draft, characters, factions, regionId, scenes }, missing };
}

/** What the page marks as Quillbert's idea: every filled part that has no source. */
function ideasIn(draft: AdventureDraft, sources: ChatAdventure["sources"]): string[] {
  const idea = (key: string) => !sources[key]?.length;
  return [
    "title",
    ...(draft.levelRange ? ["levelRange"] : []),
    ...(draft.regionId ? ["place"] : []),
    ...CITED.filter((key) => draft[key] && idea(key)),
    ...draft.hooks.map(({ id }) => `${id}.hook`).filter(idea),
    ...draft.scenes.filter(({ id }) => idea(id)).flatMap((scene) => (["title", "purpose", "summary", "regionId"] as const).filter((key) => scene[key]).map((key) => `${scene.id}.${key}`)),
    ...(draft.endings.length ? ["endings"] : []),
    ...draft.characters.map(({ id }) => `character.${id}`),
    ...draft.factions.map(({ id }) => `faction.${id}`),
  ];
}

type Inbox = {
  /** Drafts shown as cards in the chat until created or discarded, keyed by origin: the reply's
   *  message id and the call's id, "57/call_1" (ADR-0037). */
  chat: Record<string, ChatAdventure & { campaignId: string }>;
  /** Adventures created from a draft, by origin. */
  created: Record<string, string>;
};
const EMPTY: Inbox = { chat: {}, created: {} };
export const useAdventureInbox = create<Inbox>(() => EMPTY);

/** Shows a drafted adventure as a card under the reply that drafted it. */
export const putAdventureInChat = (drafted: ChatAdventure, campaignId: string, messageId: string, callId: string) =>
  useAdventureInbox.setState(({ chat }) => ({ chat: { ...chat, [`${messageId}/${callId}`]: { ...drafted, campaignId } } }));

/** The drafted and created adventures under one reply, in the order they were drafted. */
export const useReplyAdventures = (messageId: string): string[] =>
  useAdventureInbox(useShallow(({ chat, created }) => [...new Set([...Object.keys(chat), ...Object.keys(created)])].filter((origin) => origin.startsWith(`${messageId}/`))));

export function dropAdventureFromChat(origin: string) {
  useAdventureInbox.setState(({ chat: { [origin]: _dropped, ...chat } }) => ({ chat }));
}

/** The drafted adventure was created: its card shows the saved one. */
export function recordAdventureCreated(origin: string, id: string) {
  dropAdventureFromChat(origin);
  useAdventureInbox.setState(({ created }) => ({ created: { ...created, [origin]: id } }));
}

/** A drafted adventure of this title still waiting on its card. */
export const waitsInChat = (campaignId: string, title: string) => Object.values(useAdventureInbox.getState().chat).some((one) => one.campaignId === campaignId && same(one.draft.title, title));

/** Opens a draft as the page's new adventure. False, and nothing changes, while another new one has
 *  writing in it. */
export function openAdventureOnPage(campaignId: string, origin: string, draft: AdventureDraft, sources: ChatAdventure["sources"]): boolean {
  if (isDirty(deskOf(campaignId, NEW))) return false;
  openDesk(campaignId, NEW, emptyAdventure(), { draft, ideas: ideasIn(draft, sources), origin });
  return true;
}

export const clearAdventureDrafts = () => useAdventureInbox.setState(EMPTY);
