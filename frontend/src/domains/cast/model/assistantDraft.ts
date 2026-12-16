import { create } from "zustand";
import { emptyDraft, RELATIONSHIPS, type CharacterDraft, type Relationship } from "./types";

/** Fields Quillbert may fill, with the longest value the NPC form takes (ADR-0037). GM notes
 *  are never among them. */
const TEXT_FIELDS = { name: 120, role: 120, location: 120, disposition: 120, bio: 4000, quote: 300 } as const;
type DraftField = keyof typeof TEXT_FIELDS | "relationship";

export const DRAFT_FIELD_LABELS: Record<DraftField, string> = {
  name: "Name",
  role: "Role",
  relationship: "Relationship",
  location: "Location",
  disposition: "Disposition",
  bio: "Bio",
  quote: "Quote",
};

/** A draft Quillbert filled, with where each filled field came from: the sources' display
 *  names, or an empty list for a field that is its own idea. */
export type AssistantDraft = {
  draft: CharacterDraft;
  sources: Partial<Record<DraftField, string[]>>;
};

/** Checks a call's arguments against the schema the server offered. Anything else is an
 *  error, and nothing opens. `sourceName` turns an `S` label into what the GM reads. */
export function parseAssistantDraft(
  args: unknown,
  sourceName: (label: string) => string | undefined,
): AssistantDraft | { error: string } {
  if (typeof args !== "object" || args === null || Array.isArray(args)) return { error: "The draft was not a set of fields." };
  const draft = emptyDraft(false);
  const sources: AssistantDraft["sources"] = {};
  const given = args as Record<string, unknown>;
  for (const [key, value] of Object.entries(given)) {
    if (key === "sources") continue;
    if (key === "relationship") {
      if (!RELATIONSHIPS.includes(value as Relationship)) return { error: `“${String(value)}” is not a relationship.` };
      draft.relationship = value as Relationship;
      continue;
    }
    if (!(key in TEXT_FIELDS)) return { error: `The draft has a field the NPC page doesn’t: ${key}.` };
    const limit = TEXT_FIELDS[key as keyof typeof TEXT_FIELDS];
    if (typeof value !== "string" || value.length > limit) return { error: `The draft’s ${key} is not text of up to ${limit} characters.` };
    draft[key as keyof typeof TEXT_FIELDS] = value.trim();
  }
  if (!draft.name) return { error: "The draft has no name." };

  const cited = given.sources ?? {};
  if (typeof cited !== "object" || cited === null || Array.isArray(cited)) return { error: "The draft’s sources were not a map." };
  const filled = (Object.keys(DRAFT_FIELD_LABELS) as DraftField[]).filter((field) =>
    field === "relationship" ? "relationship" in given : draft[field] !== "",
  );
  for (const field of filled) {
    const labels = (cited as Record<string, unknown>)[field];
    const names = Array.isArray(labels) ? labels.map((label) => (typeof label === "string" ? sourceName(label) : undefined)) : [];
    // A label the reply never showed is not a source: the field counts as an idea.
    sources[field] = [...new Set(names.filter((name): name is string => name !== undefined))];
  }
  return { draft, sources };
}

type DraftInbox = {
  /** The draft the NPC page shows until it is created or closed. */
  incoming: (AssistantDraft & { at: number; campaignId: string }) | null;
  /** A record page with unsaved work is on screen; nothing may replace it. */
  unsaved: boolean;
  setUnsaved: (unsaved: boolean) => void;
  clear: () => void;
};

export const useDraftInbox = create<DraftInbox>((set) => ({
  incoming: null,
  unsaved: false,
  setUnsaved: (unsaved) => set({ unsaved }),
  clear: () => set({ incoming: null }),
}));

/** Hands a draft to the campaign's NPC page. False, and nothing changes, while unsaved work is open. */
export function offerDraft(draft: AssistantDraft, campaignId: string): boolean {
  if (useDraftInbox.getState().unsaved) return false;
  useDraftInbox.setState({ incoming: { ...draft, at: Date.now(), campaignId } });
  return true;
}

/** Drops a waiting draft, e.g. when the GM leaves the campaign it was made in. */
export function clearDraft() {
  useDraftInbox.getState().clear();
}
