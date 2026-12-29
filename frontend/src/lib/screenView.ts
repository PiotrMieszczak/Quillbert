import { useEffect } from "react";

/** What the open page shows, sent to Quillbert with each message (ADR-0046). Ids and known
 *  words only: the server reads the record itself, so no page text goes this way. */
export type ScreenView = {
  /** The workspace view's id, e.g. "npcs". */
  page: string;
  /** The saved record open on it; null when the page shows its list. */
  recordId?: string | number | null;
  /** What `recordId` is, on the mind map; every other page implies it. */
  recordType?: string | null;
  /** The marker selected on the open map. */
  markerId?: number | null;
  /** On Adventures: `recordId` is a file being checked, not a written adventure. */
  checking?: boolean;
  /** The saved scene open in the written adventure. */
  sceneId?: number | null;
  /** A new record is being written there. */
  creating?: boolean;
  /** The open record has changes that are not saved. */
  unsaved?: boolean;
  /** What the list is narrowed to: a relationship, a quest status, a document shelf, or on the
   *  mind map the kinds of record and quest status shown, comma-separated. */
  filter?: string | null;
};

let current: ScreenView | null = null;

/** Called by each workspace page with what it shows now; leaving the page clears it. */
export function useScreenView(view: ScreenView) {
  useEffect(() => {
    current = view;
  });
  useEffect(
    () => () => {
      current = null;
    },
    [],
  );
}

export const screenView = () => current;

// Their writing outlives the page, so leaving them loses nothing.
const KEEPS_WRITING = new Set(["sessions", "crucible", "adventures"]);

const forms = new Set<symbol>();

/** For a form outside the workspace (Settings): it holds writing that leaving would drop. */
export function useUnsavedForm(unsaved: boolean) {
  useEffect(() => {
    if (!unsaved) return;
    const form = Symbol();
    forms.add(form);
    return () => void forms.delete(form);
  }, [unsaved]);
}

/** The open page has unsaved writing that going to another record or page would drop. */
export const leavingLosesWork = () => forms.size > 0 || (Boolean(current?.unsaved) && !KEEPS_WRITING.has(current?.page ?? ""));

/** The AG-UI context entry, or nothing when no workspace page is open. */
export function screenViewContext(): { description: string; value: string }[] {
  if (!current) return [];
  const { recordId, ...rest } = current;
  return [{ description: "screen_view", value: JSON.stringify({ ...rest, recordId: recordId == null ? null : Number(recordId) }) }];
}
