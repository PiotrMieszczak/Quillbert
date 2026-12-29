import { create } from "zustand";
import type { TargetType } from "./types";

export type MarkerLink = { type: TargetType; id: number };

type MapInbox = {
  /** A link Quillbert proposes for a marker (ADR-0043). That marker's form takes it once. */
  link: (MarkerLink & { markerId: number }) | null;
  /** Changes each time Quillbert opens a map, so the marker's form starts afresh and shows. */
  at: number;
  /** The marker form holds unsaved edits; no tool may replace them. */
  unsaved: boolean;
};

export const useMapInbox = create<MapInbox>(() => ({ link: null, at: 0, unsaved: false }));

/** Quillbert opens a map, with a link filled in for the marker when it proposes one. */
export const openFromChat = (link: MapInbox["link"] = null) =>
  // A proposed link is an unsaved edit from the start, before the form has drawn it.
  useMapInbox.setState(({ at }) => ({ link, at: at + 1, unsaved: link !== null }));

/** Leaving the campaign drops what waited for its maps. */
export const clearMapInbox = () => useMapInbox.setState({ link: null, unsaved: false });

export const takeMarkerLink = () => useMapInbox.setState({ link: null });
export const setMarkerUnsaved = (unsaved: boolean) => useMapInbox.setState({ unsaved });
