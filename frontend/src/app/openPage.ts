import { charactersByName, factionsByName, showCharacter, showFaction } from "../domains/cast";
import { questsByName, showQuest } from "../domains/quests";
import { regionsByName, showRegion } from "../domains/regions";
import { screenView } from "../lib/screenView";
import { NAV_ITEMS } from "./shell/navItems";

type Result = { text: string; failed: boolean };
type Named = { id: string };

const UNSAVED = "The open page has unsaved changes. Save or discard them, then ask again.";
// Their writing outlives the page, so leaving them loses nothing.
const KEEPS_WRITING = new Set(["sessions", "crucible"]);

/** Pages whose records open by name: how each finds one, and shows it (false: unsaved work there). */
const RECORDS: Record<string, { what: string; find: (campaignId: string, name: string) => Promise<Named[]>; show: (id: string) => boolean }> = {
  npcs: {
    what: "NPC",
    find: async (campaignId, name) => (await charactersByName(campaignId, name)).filter((character) => character.player === null),
    show: (id) => showCharacter(id, false),
  },
  players: {
    what: "player character",
    find: async (campaignId, name) => (await charactersByName(campaignId, name)).filter((character) => character.player !== null),
    show: (id) => showCharacter(id, true),
  },
  factions: {
    what: "faction",
    find: factionsByName,
    show: (id) => {
      showFaction(id);
      return true;
    },
  },
  quests: { what: "quest", find: questsByName, show: showQuest },
  regions: { what: "place", find: regionsByName, show: showRegion },
};

const fail = (text: string): Result => ({ text, failed: true });
const blocked = () => {
  const view = screenView();
  return view !== null && Boolean(view.unsaved) && !KEEPS_WRITING.has(view.page);
};

/** Quillbert's `open_page` tool (ADR-0046): shows a page, or one record on it by exact name.
 *  It never leaves unsaved changes and never guesses between two records of one name. */
export async function openPageFromChat(campaignId: string, args: unknown, showView: (view: string) => void): Promise<Result> {
  const given = (typeof args === "object" && args !== null ? args : {}) as Record<string, unknown>;
  const page = NAV_ITEMS.find((item) => item.id === given.page);
  if (!page) return fail("Quillbert asked for a page this app doesn’t have.");
  const name = typeof given.name === "string" ? given.name.trim() : "";
  if (blocked()) return fail(UNSAVED);
  const records = RECORDS[page.id];
  if (!name || !records) {
    showView(page.id);
    return { text: `Opened ${page.label}.`, failed: false };
  }
  let found: Named[];
  try {
    found = await records.find(campaignId, name);
  } catch {
    return fail("Couldn’t look that up. Check your connection and ask again.");
  }
  if (found.length === 0) return fail(`No ${records.what} named ${name} in this campaign.`);
  if (found.length > 1) return fail(`${found.length} records are named ${name}, so nothing opened. Pick it on the page.`);
  // The GM may have started typing while the name was looked up.
  if (blocked() || !records.show(found[0].id)) return fail(UNSAVED);
  showView(page.id);
  return { text: `Opened ${name}.`, failed: false };
}
