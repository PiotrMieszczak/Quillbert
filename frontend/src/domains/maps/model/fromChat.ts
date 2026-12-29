import { listMaps, listMarkers } from "../api/maps";
import { openFromChat, useMapInbox, type MarkerLink } from "./inbox";
import type { TargetType } from "./types";

/** `place` is the address of the map and marker found, never one the model gave. */
type Result = { text: string; failed: boolean; place?: string };
/** The ids of the campaign's records of this type with exactly this name. */
export type FindRecord = (type: Exclude<TargetType, "map">, name: string) => Promise<number[]>;

const LINK_TYPES: TargetType[] = ["region", "character", "faction", "map"];
const WHAT: Record<TargetType, string> = { region: "place", character: "character", faction: "faction", map: "map" };

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const fail = (text: string): Result => ({ text, failed: true });
const text = (args: unknown, key: string) => {
  const value = (args as Record<string, unknown> | null)?.[key];
  return typeof value === "string" ? value.trim() : "";
};

/** The one record a name stands for, or why there is none: a name is never guessed. */
function only<T>(found: T[], what: string, name: string): T | string {
  if (found.length === 1) return found[0];
  return found.length === 0 ? `No ${what} named ${name} in this campaign.` : `${found.length} ${what}s are named ${name}, so nothing opened. Pick it on the page.`;
}

const UNSAVED = "The open marker has unsaved changes. Save or close it, then ask again.";

/** Quillbert's `open_map` and `link_marker` tools (ADR-0043). `link_marker` fills the marker's
 *  "Links to" and stops there: the GM presses Save. */
export async function mapToolFromChat(name: "open_map" | "link_marker", campaignId: string, args: unknown, find: FindRecord): Promise<Result> {
  const mapName = text(args, "map");
  const title = text(args, "marker");
  if (!mapName) return fail("Quillbert didn’t say which map.");
  if (useMapInbox.getState().unsaved) return fail(UNSAVED);
  try {
    const maps = await listMaps(campaignId);
    const map = only(maps.filter((candidate) => same(candidate.name, mapName)), "map", mapName);
    if (typeof map === "string") return fail(map);

    let marker = null;
    if (title) {
      const markers = await listMarkers(campaignId, map.id);
      const found = only(markers.filter((candidate) => same(candidate.title, title)), "marker", title);
      if (typeof found === "string") return fail(found.replace("in this campaign", `on ${map.name}`));
      marker = found;
    }

    let link: MarkerLink | null = null;
    const targetName = text(args, "targetName");
    if (name === "link_marker") {
      const type = LINK_TYPES.find((candidate) => candidate === text(args, "targetType"));
      if (!marker || !type || !targetName) return fail("Quillbert didn’t say which marker to link, or to what.");
      const ids =
        type === "map" ? maps.filter((candidate) => candidate.id !== map.id && same(candidate.name, targetName)).map(({ id }) => id) : await find(type, targetName);
      const id = only(ids, WHAT[type], targetName);
      if (typeof id === "string") return fail(id);
      if (marker.targetType !== type || marker.targetId !== id) link = { type, id };
    }

    // The GM may have started typing while the names were looked up.
    if (useMapInbox.getState().unsaved) return fail(UNSAVED);
    openFromChat(marker && link && { ...link, markerId: marker.id });
    const place = `maps/${map.id}${marker ? `?marker=${marker.id}` : ""}`;
    if (name === "link_marker")
      return {
        failed: false,
        place,
        text: link ? `Filled in ${marker!.title}’s link to ${targetName}. Press Save on the marker to keep it.` : `${marker!.title} already links to ${targetName}.`,
      };
    return { failed: false, place, text: marker ? `Opened ${marker.title} on ${map.name}.` : `Opened ${map.name}.` };
  } catch {
    return fail("Couldn’t look that up. Check your connection and ask again.");
  }
}
