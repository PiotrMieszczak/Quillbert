import { HttpAgent } from "@ag-ui/client";
import { accessToken } from "../../../lib/api";
import { UI_TOOLS, screenContext, type Citation, type ToolCall } from "../model/types";
import { messagesPath, toCitation, type CitationDto } from "./conversations";

export type RunHandlers = {
  /** Retrieval finished, e.g. "Searched 2 documents · 6 passages". */
  onSearched: (label: string) => void;
  /** The reply so far. */
  onText: (text: string) => void;
  onCitation: (citation: Citation) => void;
  /** The reply is the refusal (`dm.refused`). */
  onRefused: () => void;
  /** The token ceiling cut the reply (`dm.truncated`). */
  onTruncated: () => void;
  /** The provider's content filter stopped the reply (`dm.filtered`, #341). */
  onFiltered: () => void;
  /** A draft is being written: one label per tool call so far, e.g. ["Yae", "a character"]. */
  onDrafting: (names: string[]) => void;
  /** The reply called a UI tool; each call runs, in order, once the run has finished. */
  onToolCall: (call: ToolCall) => void | Promise<void>;
  onError: (message: string) => void;
};

/** The field each draft tool names its record by, and what to say before it has arrived. */
const DRAFT_NAME: Record<string, [string, string]> = {
  open_quest_draft: ["title", "a quest"],
  open_region_draft: ["name", "a place"],
  open_encounter_draft: ["name", "an encounter"],
  open_adventure_draft: ["title", "an adventure"],
  open_note_draft: ["title", "a note"],
};

/** Tools that write a draft card; the Crucible ones change the page and show no "Drafting…". */
const drafts = (calls: ToolCall[]) => calls.filter((call) => call.name in DRAFT_NAME || call.name === "open_character_draft");

/** The record's name once the streamed arguments have closed it, else a placeholder. */
export function draftingName(args: string, tool = "open_character_draft"): string {
  const [field, unnamed] = DRAFT_NAME[tool] ?? ["name", "a character"];
  const match = args.match(new RegExp(`"${field}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`));
  if (!match) return unnamed;
  try {
    return (JSON.parse(`"${match[1]}"`) as string).trim() || unnamed;
  } catch {
    return unnamed;
  }
}

/** The server runs this one itself and reports it as a tool call with a result. */
const SEARCH_TOOL = "search_documents";

/** Sends `content` as the user's turn and streams the reply (docs/api-contract.md → Assistant).
 *  `done` resolves when the run ends, however it ends; failures go to `onError`. `abort` is usable
 *  immediately, before the token fetch finishes, and silences the handlers. */
export function sendMessage(
  campaignId: string,
  conversationId: number,
  content: string,
  handlers: RunHandlers,
  extra: { description: string; value: string }[] = [],
) {
  // Read once, as the turn is sent: what the open page shows (ADR-0040), and a talk's GM secret switch.
  const context = [...screenContext(), ...extra];
  let agent: HttpAgent | undefined;
  let aborted = false;

  const done = (async () => {
    let text = "";
    let failure: string | undefined;
    let finished = false;
    const calls: ToolCall[] = [];
    try {
      const token = await accessToken();
      if (aborted) return;
      agent = new HttpAgent({
        url: `/api/v1${messagesPath(campaignId, conversationId)}`,
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        threadId: String(conversationId),
        initialMessages: [{ id: crypto.randomUUID(), role: "user", content }],
      });
      await agent.runAgent(
        { tools: UI_TOOLS, context },
        {
          onToolCallStartEvent: ({ event }) => {
            if (event.toolCallName === SEARCH_TOOL) return;
            calls.push({ id: event.toolCallId, name: event.toolCallName, args: "", messageId: event.parentMessageId });
            if (!aborted && drafts(calls).length) handlers.onDrafting(drafts(calls).map((call) => draftingName(call.args, call.name)));
          },
          onToolCallArgsEvent: ({ event }) => {
            const call = calls.find((candidate) => candidate.id === event.toolCallId);
            if (!call) return;
            const before = draftingName(call.args, call.name);
            call.args += event.delta;
            if (!aborted && draftingName(call.args, call.name) !== before && drafts(calls).includes(call)) handlers.onDrafting(drafts(calls).map((each) => draftingName(each.args, each.name)));
          },
          onTextMessageContentEvent: ({ event }) => {
            if (aborted) return;
            text += event.delta;
            handlers.onText(text);
          },
          onToolCallResultEvent: ({ event }) => {
            if (!aborted && typeof event.content === "string") handlers.onSearched(event.content);
          },
          onCustomEvent: ({ event }) => {
            if (aborted) return;
            if (event.name === "dm.citation") handlers.onCitation(toCitation(event.value as CitationDto));
            if (event.name === "dm.refused") handlers.onRefused();
            if (event.name === "dm.truncated") handlers.onTruncated();
            if (event.name === "dm.filtered") handlers.onFiltered();
          },
          onRunFinishedEvent: () => {
            finished = true;
          },
          onRunErrorEvent: ({ event }) => {
            failure = event.message;
          },
        },
      );
      // The client resolves on RUN_ERROR and on a dropped stream; only the network failing rejects.
      if (!aborted && !finished) handlers.onError(failure ?? "The connection dropped before the reply finished.");
      else if (!aborted) for (const call of calls) await handlers.onToolCall(call);
    } catch (error) {
      if (!aborted) handlers.onError(failure ?? (error instanceof Error ? error.message : "Something went wrong."));
    }
  })();

  return {
    done,
    abort: () => {
      aborted = true;
      agent?.abortRun();
    },
  };
}
