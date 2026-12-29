import { charactersByName } from "../api/characters";
import { showPortrait, useDraftInbox } from "./assistantDraft";

/** Quillbert's `show_portrait` tool (ADR-0037): opens the named character's page with the
 *  portrait full size. `onShow` brings that page on screen. Changes and saves nothing. */
export async function showPortraitFromChat(
  campaignId: string,
  args: unknown,
  onShow: (id: string, isPlayer: boolean) => void,
): Promise<{ text: string; failed: boolean }> {
  const given = (args as { name?: unknown } | null)?.name;
  const name = typeof given === "string" ? given.trim() : "";
  if (!name) return { text: "Quillbert didn’t say whose portrait to show.", failed: true };
  let found;
  try {
    found = await charactersByName(campaignId, name);
  } catch {
    return { text: `Couldn’t look up ${name}. Try again.`, failed: true };
  }
  if (found.length === 0) return { text: `No character named ${name} in this campaign.`, failed: true };
  const character = found.find((candidate) => candidate.portraitUrl !== null);
  if (!character) return { text: `${name} has no portrait yet.`, failed: true };
  const isPlayer = character.player !== null;
  if (useDraftInbox.getState().unsaved)
    return { text: "The open page has unsaved changes. Save or discard them, then ask again.", failed: true };
  showPortrait(character.id);
  onShow(character.id, isPlayer);
  return { text: `Opened ${character.name}’s portrait.`, failed: false };
}
