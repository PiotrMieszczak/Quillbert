import { charactersByName, factionsByName } from "../domains/cast";
import { questsByName } from "../domains/quests";
import { regionsByName } from "../domains/regions";
import { leavingLosesWork } from "../lib/screenView";
import { SETTINGS_TABS, settingsTab } from "../screens/settings/tabs";
import { NAV_ITEMS } from "./shell/navItems";

type Result = { text: string; failed: boolean };
type Named = { id: string };

export const UNSAVED = "The open page has unsaved changes. Save or discard them, then ask again.";

/** Pages whose records open by name, and how each finds one. */
const RECORDS: Record<string, { what: string; find: (campaignId: string, name: string) => Promise<Named[]> }> = {
  npcs: { what: "NPC", find: async (campaignId, name) => (await charactersByName(campaignId, name)).filter((character) => character.player === null) },
  players: { what: "player character", find: async (campaignId, name) => (await charactersByName(campaignId, name)).filter((character) => character.player !== null) },
  factions: { what: "faction", find: factionsByName },
  quests: { what: "quest", find: questsByName },
  regions: { what: "place", find: regionsByName },
};

const fail = (text: string): Result => ({ text, failed: true });

/** Quillbert's `open_page` tool (ADR-0046): shows a page, My library or a Settings
 *  tab, or one record on a page by exact name.
 *  It never leaves unsaved changes and never guesses between two records of one name. */
export async function openPageFromChat(campaignId: string, args: unknown, showView: (view: string) => void): Promise<Result> {
  const given = (typeof args === "object" && args !== null ? args : {}) as Record<string, unknown>;
  // The two pages outside the campaign. The chat closes with it, so they open once the reply has ended.
  if (given.page === "library" || given.page === "settings") {
    const tab = given.page === "settings" ? settingsTab(typeof given.tab === "string" ? given.tab : "profile") : null;
    if (given.page === "settings" && !tab) return fail("Quillbert asked for a Settings tab this app doesn’t have.");
    if (leavingLosesWork()) return fail(UNSAVED);
    showView(tab ? `settings/${tab}` : "library");
    return { text: tab ? `Opened Settings, ${SETTINGS_TABS.find((item) => item.id === tab)?.label}.` : "Opened My library.", failed: false };
  }
  const page = NAV_ITEMS.find((item) => item.id === given.page);
  if (!page) return fail("Quillbert asked for a page this app doesn’t have.");
  const name = typeof given.name === "string" ? given.name.trim() : "";
  if (leavingLosesWork()) return fail(UNSAVED);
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
  if (leavingLosesWork()) return fail(UNSAVED);
  showView(`${page.id}/${found[0].id}`);
  return { text: `Opened ${name}.`, failed: false };
}
