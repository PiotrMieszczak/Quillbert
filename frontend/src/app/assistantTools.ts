import type { Citation, RunTool } from "../domains/assistant";
import { offerDraft, parseAssistantDraft } from "../domains/cast";

/** How a source reads beside a drafted field: "Paal.pdf, p. 4". */
const sourceName = (citations: Citation[]) => (label: string) => {
  const citation = citations.find((candidate) => candidate.label === label);
  return citation && [citation.attribution ?? citation.filename, citation.page && `p. ${citation.page}`].filter(Boolean).join(", ");
};

/** Runs the UI tools Quillbert may call (ADR-0037). Each changes only what is on screen: nothing
 *  is saved until the GM clicks Create. `showList` switches to the NPC list or the party, where the
 *  draft opens. */
export function assistantTools(campaignId: string | null, showList: (isPlayer: boolean) => void): RunTool {
  return (call, citations) => {
    if (call.name !== "open_character_draft") return { text: `Quillbert asked for an action this app doesn’t have (${call.name}).`, failed: true };
    let args: unknown;
    try {
      args = JSON.parse(call.args);
    } catch {
      return { text: "Quillbert’s NPC draft was malformed, so nothing opened. Ask again.", failed: true };
    }
    const parsed = parseAssistantDraft(args, sourceName(citations));
    if ("error" in parsed) return { text: `Quillbert’s NPC draft couldn’t open: ${parsed.error}`, failed: true };
    if (!campaignId) return { text: "Open a campaign first.", failed: true };
    if (!offerDraft(parsed, campaignId, call.messageId))
      return { text: `Save or discard the record you’re editing, then ask again to open ${parsed.draft.name}.`, failed: true };
    showList(parsed.draft.isPlayer);
    const page = parsed.draft.isPlayer ? "Party" : "NPC";
    return { text: `Opened a draft of ${parsed.draft.name} on the ${page} page. Nothing is saved until you click Create.`, failed: false };
  };
}
