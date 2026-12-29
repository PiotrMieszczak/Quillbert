import { create } from "zustand";
import { leavingLosesWork } from "../../../lib/screenView";
import type { QuestStatus } from "../../quests";
import type { FindNamed } from "./fromChat";
import { REF_TYPES, refKey, type Ref, type RefType } from "./types";

export const MIND_MAP = "mindmap";

/** The map's address with a record in focus: "mindmap?focus=character:4". */
export const mapPlaceOf = (focus: Ref | null) => (focus ? `${MIND_MAP}?focus=${refKey(focus)}` : MIND_MAP);
/** Where the map is now. */
export const mindMapPlace = () => mapPlaceOf(useMindMap.getState().focus);
/** The record an address puts in focus; null for none, or for one that makes no sense. */
export function focusIn(text: string | null): Ref | null {
  const [, type, id] = /^([a-z]+):(\d+)$/.exec(text ?? "") ?? [];
  return REF_TYPES.includes(type as RefType) ? { type: type as RefType, id } : null;
}

type MindMapView = {
  /** The record the map is about now; its neighbours stay lit and the rest dims. */
  focus: Ref | null;
  shown: readonly RefType[];
  /** Quests of one status only. */
  status: QuestStatus | null;
  /** Changes when something off the map asked for it, so it moves into view. */
  at: number;
};

const START: MindMapView = { focus: null, shown: REF_TYPES, status: null, at: 0 };

/** What the map shows. It outlives the page, so the GM comes back to the same view. */
export const useMindMap = create<MindMapView>(() => START);

export const focusOn = (focus: Ref | null) => useMindMap.setState({ focus: focus && { type: focus.type, id: focus.id } });

/** Turns one kind of record on or off; turning the last one off brings them all back. */
export const toggleShown = (type: RefType) =>
  useMindMap.setState(({ shown }) => {
    const next = REF_TYPES.filter((each) => shown.includes(each) !== (each === type));
    return { shown: next.length ? next : REF_TYPES };
  });

/** Asks the map to show one record with its neighbours, past any filter that hides it. */
export const showOnMap = (focus: Ref | null, shown: readonly RefType[] = REF_TYPES) =>
  useMindMap.setState(({ at }) => ({ focus: focus && { type: focus.type, id: focus.id }, shown, status: null, at: at + 1 }));

/** Moves the map to a record, bringing back its kind when a filter hides it. */
export const bringToMap = (ref: Ref) => {
  const { shown } = useMindMap.getState();
  showOnMap(ref, REF_TYPES.filter((type) => shown.includes(type) || type === ref.type));
};

export const resetMindMap = () => useMindMap.setState(START);

const fail = (text: string) => ({ text, failed: true });

/** Quillbert's `open_mind_map` tool (ADR-0050): shows the map, whole or around one record. It
 *  saves nothing, never leaves unsaved changes and never guesses between two records of one name. */
export async function mindMapFromChat(args: unknown, find: FindNamed, showView: (view: string) => void): Promise<{ text: string; failed: boolean }> {
  const given = (typeof args === "object" && args !== null ? args : {}) as Record<string, unknown>;
  const known = (type: unknown): type is RefType => REF_TYPES.includes(type as RefType);
  const name = typeof given.name === "string" ? given.name.trim() : "";
  const asked = Array.isArray(given.show) ? REF_TYPES.filter((type) => (given.show as unknown[]).includes(type)) : [];
  let focus: Ref | null = null;
  if (name) {
    try {
      const found = (await Promise.all((known(given.type) ? [given.type] : REF_TYPES).map((type) => find(type, name)))).flat();
      if (found.length === 0) return fail(`Nothing named ${name} in this campaign.`);
      if (found.length > 1) return fail(`${found.length} records are named ${name}, so nothing opened. Pick it on the map.`);
      focus = found[0];
    } catch {
      return fail("Couldn’t look that up. Check your connection and ask again.");
    }
  }
  if (leavingLosesWork()) return fail("The open page has unsaved changes. Save or discard them, then ask again.");
  // The record itself always shows, whatever kinds were asked for.
  const shown = asked.length ? REF_TYPES.filter((type) => asked.includes(type) || type === focus?.type) : REF_TYPES;
  showOnMap(focus, shown);
  showView(mapPlaceOf(focus));
  return { text: focus ? `Opened the mind map on ${name}.` : "Opened the mind map.", failed: false };
}
