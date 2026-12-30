import { create } from "zustand";
import type { FieldNotes } from "./rewrite";
import { sceneName, type Adventure, type AdventureDraft } from "./written";

/** One adventure being written. It outlives the page, so looking an NPC up loses nothing; closing
 *  the tab or signing out asks first. */
export type Desk = {
  draft: AdventureDraft;
  /** The draft as it was opened, to tell whether anything changed. */
  from: AdventureDraft;
  /** What Quillbert filled in and the GM has not touched since: "premise", "12.summary". */
  ideas: string[];
  /** Where a field's text is from, and how it read before a fix (ADR-0057). */
  notes: FieldNotes;
  /** The desk before Quillbert's last change, until the GM writes on. */
  undo: Desk | null;
  /** The open scene while it is not saved yet, so has no address. */
  scene: string | null;
  /** The id a new adventure was saved under; its page clears this desk once it shows. */
  savedAs: string | null;
  /** The chat draft it was opened from, so that card shows the adventure once it is saved. */
  origin: string | null;
};

type AdventureDesks = {
  desks: Record<string, Desk>;
  /** The adventure on screen, and its open scene. */
  shown: { campaignId: string; id: string; scene: string | null } | null;
};

const EMPTY: AdventureDesks = { desks: {}, shown: null };
const useDesks = create<AdventureDesks>(() => EMPTY);
const { getState: get, setState: set } = useDesks;

/** The key of an adventure that is not saved yet, as its address reads. */
export const NEW = "new";
const keyOf = (campaignId: string, id: string) => `${campaignId}/${id}`;
const put = (campaignId: string, id: string, desk: Desk) => set(({ desks }) => ({ desks: { ...desks, [keyOf(campaignId, id)]: desk } }));

export const deskOf = (campaignId: string, id: string): Desk | undefined => get().desks[keyOf(campaignId, id)];
export const useDesk = (campaignId: string, id: string) => useDesks(({ desks }) => desks[keyOf(campaignId, id)]);

export const isDirty = (desk: Desk | undefined) => desk !== undefined && desk.savedAs === null && JSON.stringify(desk.draft) !== JSON.stringify(desk.from);
/** The ids of this campaign's adventures with writing that is not saved. */
export const useUnsavedAdventures = (campaignId: string) =>
  useDesks(({ desks }) =>
    Object.keys(desks)
      .filter((key) => key.startsWith(`${campaignId}/`) && isDirty(desks[key]))
      .map((key) => key.slice(campaignId.length + 1))
      .join(","),
  ).split(",").filter(Boolean);
export const anyUnsavedAdventure = () => Object.values(get().desks).some(isDirty);

export const draftOf = ({ id: _id, sourceId: _source, ...draft }: Adventure): AdventureDraft => draft;

/** Starts writing: from a saved adventure, or under NEW from a layout or a draft from the chat. */
export function openDesk(campaignId: string, id: string, from: AdventureDraft, filled: Partial<Pick<Desk, "draft" | "ideas" | "notes" | "scene" | "origin">> = {}): Desk {
  const desk: Desk = { draft: from, from, ideas: [], notes: {}, undo: null, scene: null, savedAs: null, origin: null, ...filled };
  put(campaignId, id, desk);
  return desk;
}

/** The GM's own change. `touched` names what is no longer Quillbert's idea. */
export function write(campaignId: string, id: string, draft: AdventureDraft, touched?: string) {
  const desk = deskOf(campaignId, id);
  if (!desk) return;
  const { ideas, notes } = desk;
  // Their own words are no longer the file's; how it read before a fix still helps them write.
  const kept = touched && notes[touched] ? { ...notes, [touched]: { before: notes[touched].before } } : notes;
  put(campaignId, id, { ...desk, draft, undo: null, ideas: touched ? ideas.filter((idea) => idea !== touched) : ideas, notes: kept });
}

/** Quillbert's change, kept apart from the GM's writing until they save. */
export function fill(campaignId: string, id: string, base: AdventureDraft, change: { draft: AdventureDraft; ideas: string[]; notes?: FieldNotes; scene: string | null }) {
  const desk = deskOf(campaignId, id) ?? openDesk(campaignId, id, base);
  put(campaignId, id, { ...desk, draft: change.draft, ideas: [...new Set([...desk.ideas, ...change.ideas])], notes: { ...desk.notes, ...change.notes }, scene: change.scene, undo: { ...desk, undo: null } });
}

export function undoFill(campaignId: string, id: string) {
  const undo = deskOf(campaignId, id)?.undo;
  if (undo) put(campaignId, id, undo);
}

/** Opens a scene that has no address yet; null hands it back to the address. */
export function openUnsavedScene(campaignId: string, id: string, scene: string | null) {
  const desk = deskOf(campaignId, id);
  if (desk && desk.scene !== scene) put(campaignId, id, { ...desk, scene });
}

export const markSavedAs = (campaignId: string, savedAs: string) => {
  const desk = deskOf(campaignId, NEW);
  if (desk) put(campaignId, NEW, { ...desk, savedAs });
};

export function closeDesk(campaignId: string, id: string) {
  set(({ desks }) => {
    const { [keyOf(campaignId, id)]: _closed, ...rest } = desks;
    return { desks: rest };
  });
}

export const showAdventure = (shown: AdventureDesks["shown"]) => set({ shown });
export const shownAdventure = () => get().shown;
export const resetDesks = () => set(EMPTY);

/** Longest text sent for one field; the server cuts the scenes that are not open further. */
const CUT = 1500;

/** The AG-UI context entry for the form on screen while it is not saved (ADR-0054). A saved
 *  adventure needs none: the server reads it. GM notes never go this way. */
export function formView(): { description: string; value: string }[] {
  const { shown } = get();
  const desk = shown ? deskOf(shown.campaignId, shown.id) : undefined;
  if (!shown || !desk || (shown.id !== NEW && !isDirty(desk))) return [];
  const { title, premise, background, timeline, endings, hooks, scenes } = desk.draft;
  const cut = (text: string) => text.slice(0, CUT);
  const form = {
    title,
    premise: cut(premise),
    background: cut(background),
    timeline: cut(timeline),
    endings: endings.map(cut),
    hooks: hooks.map(({ text }) => cut(text)),
    scenes: scenes.map((scene, at) => ({ title: sceneName(scene, at), purpose: scene.purpose, summary: cut(scene.summary), readAloud: cut(scene.readAloud) })),
    openScene: scenes.findIndex(({ id }) => id === shown.scene) + 1,
  };
  return [{ description: "adventure_form", value: JSON.stringify(form) }];
}
