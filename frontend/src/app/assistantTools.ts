import type { Citation, RunTool } from "../domains/assistant";
import { parseAssistantDraft, putInChat } from "../domains/cast";
import { parseQuestDraft, putQuestInChat } from "../domains/quests";

/** How a source reads beside a drafted field: "Paal.pdf, p. 4, “Port Authority”". */
const sourceName = (citations: Citation[]) => (label: string) => {
  const citation = citations.find((candidate) => candidate.label === label);
  return (
    citation &&
    [citation.attribution ?? citation.filename, citation.page && `p. ${citation.page}`, citation.heading && `“${citation.heading}”`]
      .filter(Boolean)
      .join(", ")
  );
};

/** Runs the UI tools Quillbert may call (ADR-0037): an NPC or player draft, or a quest draft.
 *  Each changes only what is on screen: a draft shows as a card under the reply, and nothing is
 *  saved until the GM clicks Create. */
export function assistantTools(campaignId: string | null): RunTool {
  return (call, citations) => {
    if (call.name !== "open_character_draft" && call.name !== "open_quest_draft") {
      return { text: `Quillbert asked for an action this app doesn’t have (${call.name}).`, failed: true };
    }
    const what = call.name === "open_quest_draft" ? "quest" : "NPC";
    let args: unknown;
    try {
      args = JSON.parse(call.args);
    } catch {
      return { text: `Quillbert’s ${what} draft was malformed, so nothing opened. Ask again.`, failed: true };
    }
    if (call.name === "open_quest_draft") {
      const quest = parseQuestDraft(args, sourceName(citations));
      if ("error" in quest) return { text: `Quillbert’s quest draft couldn’t open: ${quest.error}`, failed: true };
      if (!campaignId) return { text: "Open a campaign first.", failed: true };
      if (!call.messageId) return { text: "Quillbert’s draft arrived without its reply, so nothing opened. Ask again.", failed: true };
      putQuestInChat(quest, campaignId, call.messageId, call.id);
      return { text: `Drafted ${quest.quest.title}.`, failed: false };
    }
    const parsed = parseAssistantDraft(args, sourceName(citations));
    if ("error" in parsed) return { text: `Quillbert’s NPC draft couldn’t open: ${parsed.error}`, failed: true };
    if (!campaignId) return { text: "Open a campaign first.", failed: true };
    if (!call.messageId) return { text: "Quillbert’s draft arrived without its reply, so nothing opened. Ask again.", failed: true };
    // One card per call; a reply may draft several characters (ADR-0037).
    putInChat(parsed, campaignId, call.messageId, call.id);
    return { text: `Drafted ${parsed.draft.name}.`, failed: false };
  };
}
