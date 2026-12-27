import { create } from "zustand";
import type { TargetType } from "./types";

export type MarkerLink = { type: TargetType; id: number };

type MapInbox = {
  /** The map and marker on screen, kept while the GM is on another page so Maps reopens there.
   *  `at` changes each time a marker is opened afresh. */
  open: { campaignId: string; mapId: number; markerId: number | null; at: number } | null;
  /** A link Quillbert proposes for the marker being opened (ADR-0041). The form takes it once. */
  link: MarkerLink | null;
  /** The marker form holds unsaved edits; no tool may replace them. */
  unsaved: boolean;
};

export const useMapInbox = create<MapInbox>(() => ({ open: null, link: null, unsaved: false }));

let opened = 0;

export function openMapAt(campaignId: string, mapId: number, markerId: number | null = null, link: MarkerLink | null = null) {
  // A proposed link is an unsaved edit from the start, before the form has drawn it.
  useMapInbox.setState({ open: { campaignId, mapId, markerId, at: ++opened }, link, unsaved: link !== null });
}

/** Back to the list of maps; also what leaving the campaign does. */
export const closeMap = () => useMapInbox.setState({ open: null, link: null, unsaved: false });

export const takeMarkerLink = () => useMapInbox.setState({ link: null });
export const setMarkerUnsaved = (unsaved: boolean) => useMapInbox.setState({ unsaved });
