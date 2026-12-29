import { requestTalk } from "../domains/assistant";
import { charactersByName } from "../domains/cast";
import { apiBlob } from "../lib/api";

/** Quillbert's `open_talk` (ADR-0051): a talk with the NPC of that exact name, opened once the
 *  reply ends. Nothing is drafted for a name the campaign does not have. */
export async function openTalkFromChat(campaignId: string, args: unknown): Promise<{ text: string; failed: boolean }> {
  const name = (args as { name?: unknown } | null)?.name;
  if (typeof name !== "string" || !name.trim()) return { text: "Quillbert asked for a talk without naming the NPC.", failed: true };
  const npcs = (await charactersByName(campaignId, name.trim())).filter((character) => character.player === null);
  if (npcs.length === 0)
    return { text: `There is no NPC named ${name.trim()} in this campaign. Did you mean another NPC, or should Quillbert create ${name.trim()} first?`, failed: true };
  if (npcs.length > 1) return { text: `${npcs.length} NPCs are named ${name.trim()}. Open the talk from one’s page.`, failed: true };
  const [npc] = npcs;
  const portrait = npc.portraitUrl ? await apiBlob(npc.portraitUrl).then(URL.createObjectURL, () => null) : null;
  requestTalk({ campaignId, characterId: Number(npc.id), name: npc.name, portrait });
  return { text: `Opened a talk with ${npc.name}.`, failed: false };
}
