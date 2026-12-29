import { useState } from "react";
import { create } from "zustand";
import { useShallow } from "zustand/react/shallow";
import { emptyDraft, RELATIONSHIPS, type CharacterDraft, type Relationship, type Stats } from "./types";

/** Fields Quillbert may fill, with the longest value the NPC form takes (ADR-0037). GM notes
 *  are never among them. */
const TEXT_FIELDS = { name: 120, role: 120, location: 120, disposition: 120, species: 120, appearance: 2000, voice: 600, bio: 4000, quote: 300 } as const;
/** Player characters only: the profile the Player tab shows. */
const PROFILE_TEXT = { playerName: 120, class: 120, race: 120, background: 120 } as const;
export type DraftField = keyof typeof TEXT_FIELDS | keyof typeof PROFILE_TEXT | "relationship" | "stats";

export const DRAFT_FIELD_LABELS: Record<DraftField, string> = {
  name: "Name",
  role: "Role",
  relationship: "Relationship",
  location: "Location",
  disposition: "Disposition",
  species: "Species",
  appearance: "Appearance",
  voice: "Voice",
  bio: "Bio",
  quote: "Quote",
  playerName: "Player",
  class: "Class",
  race: "Race",
  background: "Background",
  stats: "Stats",
};

/** A draft Quillbert filled, with where each filled field came from: the sources' display
 *  names, or an empty list for a field that is its own idea. */
export type AssistantDraft = {
  draft: CharacterDraft;
  sources: Partial<Record<DraftField, string[]>>;
  /** The GM said yes to a portrait for this character. */
  portrait: boolean;
};

/** Checks a call's arguments against the schema the server offered. Anything else is an
 *  error, and nothing opens. `sourceName` turns an `S` label into what the GM reads. */
export function parseAssistantDraft(
  args: unknown,
  sourceName: (label: string) => string | undefined,
): AssistantDraft | { error: string } {
  if (typeof args !== "object" || args === null || Array.isArray(args)) return { error: "The draft was not a set of fields." };
  const given = args as Record<string, unknown>;
  if (given.isPlayer !== undefined && typeof given.isPlayer !== "boolean") return { error: "isPlayer must be true or false." };
  if (given.portrait !== undefined && typeof given.portrait !== "boolean") return { error: "portrait must be true or false." };
  const isPlayer = given.isPlayer === true;
  const draft = emptyDraft(isPlayer);
  const sources: AssistantDraft["sources"] = {};
  const text = (key: string, value: unknown, limit: number) =>
    typeof value === "string" && value.length <= limit ? value.trim() : { error: `The draft’s ${key} is not text of up to ${limit} characters.` };
  for (const [key, value] of Object.entries(given)) {
    if (key === "sources" || key === "isPlayer" || key === "portrait") continue;
    if (key === "stats") {
      // The server already cut the stats to the system's sheet (ADR-0037); Create checks them again.
      if (!isStats(value)) return { error: "The draft’s stats were not a stat block." };
      draft.stats = value;
    } else if (key === "relationship") {
      if (!RELATIONSHIPS.includes(value as Relationship)) return { error: `“${String(value)}” is not a relationship.` };
      draft.relationship = value as Relationship;
    } else if (key in TEXT_FIELDS) {
      const checked = text(key, value, TEXT_FIELDS[key as keyof typeof TEXT_FIELDS]);
      if (typeof checked !== "string") return checked;
      draft[key as keyof typeof TEXT_FIELDS] = checked;
    } else if (key in PROFILE_TEXT && isPlayer) {
      const checked = text(key, value, PROFILE_TEXT[key as keyof typeof PROFILE_TEXT]);
      if (typeof checked !== "string") return checked;
      draft.profile = { ...draft.profile, [key]: checked };
    } else {
      return { error: `The draft has a field the ${isPlayer ? "player" : "NPC"} page doesn’t: ${key}.` };
    }
  }
  if (!draft.name) return { error: "The draft has no name." };

  const cited = given.sources ?? {};
  if (typeof cited !== "object" || cited === null || Array.isArray(cited)) return { error: "The draft’s sources were not a map." };
  const filled = (Object.keys(DRAFT_FIELD_LABELS) as DraftField[]).filter((field) =>
    field === "relationship"
      ? "relationship" in given
      : field === "stats"
        ? Object.keys(draft.stats).length > 0
        : field in PROFILE_TEXT
        ? draft.profile[field as keyof typeof PROFILE_TEXT] !== ""
        : draft[field as keyof typeof TEXT_FIELDS] !== "",
  );
  for (const field of filled) {
    const labels = (cited as Record<string, unknown>)[field];
    const names = Array.isArray(labels) ? labels.map((label) => (typeof label === "string" ? sourceName(label) : undefined)) : [];
    // A label the reply never showed is not a source: the field counts as an idea.
    sources[field] = [...new Set(names.filter((name): name is string => name !== undefined))];
  }
  return { draft, sources, portrait: given.portrait === true };
}

function isStats(value: unknown): value is Stats {
  const isMap = (item: unknown): item is Record<string, unknown> =>
    typeof item === "object" && item !== null && !Array.isArray(item);
  return isMap(value) && Object.values(value).every(isMap);
}

type DraftInbox = {
  /** Drafts shown as cards in the chat until created or discarded, keyed by origin: the reply's
   *  message id and the call's id, "57/call_1" (ADR-0037). */
  chat: Record<string, AssistantDraft & { campaignId: string; messageId: string }>;
  /** The draft the NPC page shows until it is created or closed. */
  incoming: (AssistantDraft & { at: number; campaignId: string; origin?: string }) | null;
  /** Characters created from a draft, by the chat message that drafted them. */
  created: Record<string, string>;
  /** Created characters whose draft asked for a portrait, by the same chat message. */
  portraitAsked: Record<string, boolean>;
  /** A character the chat asked the NPC page to show. */
  show: { id: string; isPlayer: boolean; at: number; portrait?: boolean; keep?: string } | null;
  /** A record page with unsaved work is on screen; nothing may replace it. */
  unsaved: boolean;
  setUnsaved: (unsaved: boolean) => void;
  clear: () => void;
};

export const useDraftInbox = create<DraftInbox>((set) => ({
  chat: {},
  incoming: null,
  created: {},
  portraitAsked: {},
  show: null,
  unsaved: false,
  setUnsaved: (unsaved) => set({ unsaved }),
  clear: () => set({ incoming: null, show: null }),
}));

/** Where a drafted character came from: the reply and the tool call within it. */
export const draftOrigin = (messageId: string, callId: string) => `${messageId}/${callId}`;

/** Shows a draft as a card under the reply that drafted it. */
export function putInChat(draft: AssistantDraft, campaignId: string, messageId: string, callId: string) {
  const origin = draftOrigin(messageId, callId);
  useDraftInbox.setState((state) => ({ chat: { ...state.chat, [origin]: { ...draft, campaignId, messageId } } }));
}

/** The drafts and created characters under one reply, in the order they were drafted. */
export function useReplyDrafts(messageId: string): string[] {
  return useDraftInbox(
    useShallow((state) => {
      const prefix = `${messageId}/`;
      return [...new Set([...Object.keys(state.chat), ...Object.keys(state.created)])].filter((origin) => origin.startsWith(prefix));
    }),
  );
}

/** Takes the draft card off a reply: it was discarded, or created. */
export function dropFromChat(origin: string) {
  useDraftInbox.setState((state) => {
    const { [origin]: _dropped, ...chat } = state.chat;
    return { chat };
  });
}

/** Hands a draft to the campaign's NPC page. False, and nothing changes, while unsaved work is open. */
export function offerDraft(draft: AssistantDraft, campaignId: string, origin?: string): boolean {
  if (useDraftInbox.getState().unsaved) return false;
  useDraftInbox.setState({ incoming: { ...draft, at: Date.now(), campaignId, origin } });
  return true;
}

/** The drafted character was created: the chat message it came from can show it. */
export function recordCreated(origin: string, characterId: string) {
  useDraftInbox.setState((state) => {
    const { [origin]: drafted, ...chat } = state.chat;
    const asked = drafted?.portrait ?? (state.incoming?.origin === origin && state.incoming.portrait);
    return {
      chat,
      created: { ...state.created, [origin]: characterId },
      portraitAsked: { ...state.portraitAsked, [origin]: Boolean(asked) },
    };
  });
}

/** Asks the NPC page to show a character, with its portrait full size when `portrait` is set.
 *  False while unsaved work is open. */
export function showCharacter(id: string, isPlayer: boolean, portrait = false): boolean {
  if (useDraftInbox.getState().unsaved) return false;
  useDraftInbox.setState({ incoming: null, show: { id, isPlayer, at: Date.now(), portrait } });
  return true;
}

/** Opens an NPC's page with `text` added to its GM notes, unsaved, for the GM to save
 *  (ADR-0051, ADR-0011). False while unsaved work is open. */
export function keepInNotes(id: string, text: string): boolean {
  if (useDraftInbox.getState().unsaved) return false;
  useDraftInbox.setState({ incoming: null, show: { id, isPlayer: false, at: Date.now(), keep: text } });
  return true;
}

/** Drops a waiting draft and what was created, e.g. when the GM leaves the campaign. */
export function clearDraft() {
  useDraftInbox.setState({ chat: {}, incoming: null, show: null, created: {}, portraitAsked: {} });
}

type OpenRecord = { id: string | null; key: string | number; portrait?: boolean; keep?: string; drafted?: NonNullable<DraftInbox["incoming"]> };

/** Which character a cast list (NPCs or the party) shows in place of itself: a draft or a
 *  character the chat sent, else the one the GM picked. A created draft stays open as the saved
 *  record and can never reopen as a new one (ADR-0037). */
export function useOpenRecord(campaignId: string, isPlayer: boolean) {
  const [picked, setPicked] = useState<{ id: string | null; key?: number } | null>(null);
  const incoming = useDraftInbox((state) => state.incoming);
  const show = useDraftInbox((state) => state.show);
  const clear = useDraftInbox((state) => state.clear);
  // A draft from another campaign, or for the other list, never opens here.
  const drafted = incoming?.campaignId === campaignId && incoming.draft.isPlayer === isPlayer ? incoming : null;
  const sent = show?.isPlayer === isPlayer ? show : null;
  const open: OpenRecord | null = drafted
    ? { id: null, key: drafted.at, drafted }
    : sent
      ? { id: sent.id, key: sent.at, portrait: sent.portrait, keep: sent.keep }
      : picked && { id: picked.id, key: picked.key ?? picked.id ?? "new" };
  return {
    open,
    pick: (id: string | null) => setPicked({ id }),
    close: () => {
      clear();
      setPicked(null);
    },
    created: (id: string) => {
      if (!drafted) return;
      if (drafted.origin) recordCreated(drafted.origin, id);
      clear();
      setPicked({ id, key: drafted.at });
    },
  };
}
