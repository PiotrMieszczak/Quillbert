import { create } from "zustand";
import { useShallow } from "zustand/react/shallow";
import { emptyRegion, REGION_KINDS, type Region, type RegionDraft, type RegionKind } from "./types";

/** Text fields Quillbert may fill, with the longest value the place form takes (ADR-0037).
 *  GM secrets and tags are never among them. */
const TEXT_FIELDS = { name: 120, summary: 2000, description: 20000, readAloud: 20000 } as const;
/** The place it sits inside, named by text and matched to the campaign's places on the card. */
const LINK_FIELDS = { parentName: 120 } as const;
export type RegionDraftField = keyof typeof TEXT_FIELDS | keyof typeof LINK_FIELDS | "kind" | "isNotable";

export const REGION_DRAFT_LABELS: Record<RegionDraftField, string> = {
  name: "Name",
  kind: "Kind",
  parentName: "Inside",
  isNotable: "Notable",
  summary: "Summary",
  description: "What the party sees",
  readAloud: "Read aloud",
};

/** A place Quillbert drafted: its fields, the place it named as its parent, and where each
 *  filled field came from (the sources' display names; an empty list is an idea). */
export type AssistantRegionDraft = {
  region: Pick<RegionDraft, "name" | "kind" | "isNotable" | "summary" | "description" | "readAloud">;
  parentName: string;
  sources: Partial<Record<RegionDraftField, string[]>>;
};

/** Checks a call's arguments against the schema the server offered. Anything else is an error,
 *  and nothing opens. `sourceName` turns an `S` label into what the GM reads. */
export function parseRegionDraft(args: unknown, sourceName: (label: string) => string | undefined): AssistantRegionDraft | { error: string } {
  if (typeof args !== "object" || args === null || Array.isArray(args)) return { error: "The draft was not a set of fields." };
  const given = args as Record<string, unknown>;
  const { parentId: _parent, notes: _notes, tags: _tags, ...fields } = emptyRegion();
  const drafted: AssistantRegionDraft = { region: fields, parentName: "", sources: {} };
  for (const [key, value] of Object.entries(given)) {
    if (key === "sources") continue;
    if (key === "kind") {
      if (!REGION_KINDS.includes(value as RegionKind)) return { error: `“${String(value)}” is not a kind of place.` };
      drafted.region.kind = value as RegionKind;
    } else if (key === "isNotable") {
      if (typeof value !== "boolean") return { error: "The draft’s isNotable is not true or false." };
      drafted.region.isNotable = value;
    } else if (key in TEXT_FIELDS || key in LINK_FIELDS) {
      const limit = { ...TEXT_FIELDS, ...LINK_FIELDS }[key as keyof typeof TEXT_FIELDS | keyof typeof LINK_FIELDS];
      if (typeof value !== "string" || value.length > limit) return { error: `The draft’s ${key} is not text of up to ${limit} characters.` };
      if (key === "parentName") drafted.parentName = value.trim();
      else drafted.region[key as keyof typeof TEXT_FIELDS] = value.trim();
    } else {
      return { error: `The draft has a field the place page doesn’t: ${key}.` };
    }
  }
  if (!drafted.region.name) return { error: "The draft has no name." };

  const cited = given.sources ?? {};
  if (typeof cited !== "object" || cited === null || Array.isArray(cited)) return { error: "The draft’s sources were not a map." };
  const filled = (Object.keys(REGION_DRAFT_LABELS) as RegionDraftField[]).filter((field) =>
    field === "kind" ? "kind" in given : field === "isNotable" ? drafted.region.isNotable : field === "parentName" ? drafted.parentName !== "" : drafted.region[field] !== "",
  );
  for (const field of filled) {
    const labels = (cited as Record<string, unknown>)[field];
    const names = Array.isArray(labels) ? labels.map((label) => (typeof label === "string" ? sourceName(label) : undefined)) : [];
    // A label the reply never showed is not a source: the field counts as an idea.
    drafted.sources[field] = [...new Set(names.filter((name): name is string => name !== undefined))];
  }
  return drafted;
}

const same = (a: string, b: string) => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

/** The draft as the place form takes it, with the parent it named matched to the campaign's
 *  places by exact name. A name with no match, or two places of that name, is reported, never
 *  guessed. */
export function resolveRegionDraft(drafted: AssistantRegionDraft, regions: Pick<Region, "id" | "name">[]) {
  const matches = drafted.parentName ? regions.filter((region) => same(region.name, drafted.parentName)) : [];
  const parent = matches.length === 1 ? matches[0] : undefined;
  const draft: RegionDraft = { ...emptyRegion(parent?.id ?? null), ...drafted.region };
  return {
    draft,
    parentMissing: drafted.parentName && matches.length === 0 ? drafted.parentName : null,
    parentAmbiguous: matches.length > 1 ? drafted.parentName : null,
  };
}

type RegionInbox = {
  /** Drafts shown as cards in the chat until created or discarded, keyed by origin: the reply's
   *  message id and the call's id, "57/call_1" (ADR-0037). */
  chat: Record<string, AssistantRegionDraft & { campaignId: string }>;
  /** Places created from a draft, by origin. */
  created: Record<string, string>;
  /** The draft the Regions page opens in its create state ("Edit on page"). */
  incoming: { draft: RegionDraft; at: number; campaignId: string; origin: string } | null;
  /** A place the chat asked the Regions page to show. */
  show: { id: string; at: number } | null;
  /** The Regions page has unsaved writing open; nothing may replace it. */
  unsaved: boolean;
};

export const useRegionInbox = create<RegionInbox>(() => ({ chat: {}, created: {}, incoming: null, show: null, unsaved: false }));

/** Shows a place draft as a card under the reply that drafted it. */
export function putRegionInChat(drafted: AssistantRegionDraft, campaignId: string, messageId: string, callId: string) {
  const origin = `${messageId}/${callId}`;
  useRegionInbox.setState((state) => ({ chat: { ...state.chat, [origin]: { ...drafted, campaignId } } }));
}

/** The place drafts and created places under one reply, in the order they were drafted. */
export function useReplyRegionDrafts(messageId: string): string[] {
  return useRegionInbox(
    useShallow((state) => {
      const prefix = `${messageId}/`;
      return [...new Set([...Object.keys(state.chat), ...Object.keys(state.created)])].filter((origin) => origin.startsWith(prefix));
    }),
  );
}

export function dropRegionFromChat(origin: string) {
  useRegionInbox.setState((state) => {
    const { [origin]: _dropped, ...chat } = state.chat;
    return { chat };
  });
}

/** The drafted place was created: its card shows the saved place. */
export function recordRegionCreated(origin: string, regionId: string) {
  useRegionInbox.setState((state) => {
    const { [origin]: _created, ...chat } = state.chat;
    return { chat, created: { ...state.created, [origin]: regionId }, incoming: state.incoming?.origin === origin ? null : state.incoming };
  });
}

/** Hands a draft to the Regions page. False, and nothing changes, while unsaved writing is open. */
export function offerRegionDraft(draft: RegionDraft, campaignId: string, origin: string): boolean {
  if (useRegionInbox.getState().unsaved) return false;
  useRegionInbox.setState({ incoming: { draft, at: Date.now(), campaignId, origin }, show: null });
  return true;
}

/** Asks the Regions page to show a place. False while unsaved writing is open. */
export function showRegion(id: string): boolean {
  if (useRegionInbox.getState().unsaved) return false;
  useRegionInbox.setState({ incoming: null, show: { id, at: Date.now() } });
  return true;
}

export const setRegionsUnsaved = (unsaved: boolean) => useRegionInbox.setState({ unsaved });
export const takeRegionInbox = () => useRegionInbox.setState({ incoming: null, show: null });

/** Drops every place draft, e.g. when the GM leaves the campaign. */
export function clearRegionDrafts() {
  useRegionInbox.setState({ chat: {}, created: {}, incoming: null, show: null });
}
