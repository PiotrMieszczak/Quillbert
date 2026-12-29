import { showCharacter, showFaction } from "../../cast";
import { showQuest } from "../../quests";
import { showRegion } from "../../regions";
import { leavingLosesWork } from "../../../lib/screenView";
import type { NamedRecord } from "./types";

export const UNSAVED = "Save or discard your changes on this page first.";

/** Asks a record's page to show it, and gives that page's view id; null, and nothing changes,
 *  while the open page has unsaved writing. */
export function showRecord({ type, id, isPlayer = false }: NamedRecord): string | null {
  if (leavingLosesWork()) return null;
  if (type === "character") return showCharacter(id, isPlayer) ? (isPlayer ? "players" : "npcs") : null;
  if (type === "quest") return showQuest(id) ? "quests" : null;
  if (type === "region") return showRegion(id) ? "regions" : null;
  showFaction(id);
  return "factions";
}
