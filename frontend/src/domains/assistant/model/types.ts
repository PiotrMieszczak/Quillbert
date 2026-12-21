/** Shapes the panel renders. The backend's wire shapes stay in api/ (ADR-0015). */

export type Citation = {
  label: string;
  /** The library document the passage came from; the chip opens it in Documents.
   *  Null for a source outside the index (an MCP connection). */
  documentId: string | null;
  filename: string;
  page: number | null;
  heading: string | null;
  attribution: string | null;
};

export type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations: Citation[];
  /** The retrieval step's label, e.g. "Searched 2 documents · 6 passages". */
  searched?: string;
  /** The reply is the refusal: nothing in the material answered it, so the bubble offers next steps. */
  refused?: boolean;
  /** The token ceiling cut the reply, so the bubble says it is incomplete. */
  truncated?: boolean;
  /** What a tool the reply called did on screen, e.g. "Opened a draft of Selma Varde". */
  action?: { text: string; failed: boolean };
  /** Set only on the live reply: the drafts being written so far, e.g. ["Yae", "a character"]. */
  drafting?: string[];
  /** Set only on the live reply: `waiting` (nothing arrived yet), `streaming`, then `done` until the
   *  stored history replaces it. Unset for history, which renders without animation. */
  phase?: "waiting" | "streaming" | "done";
};

/** A UI tool the reply called (ADR-0037); `args` is the model's JSON text, unchecked. */
export type ToolCall = { id: string; name: string; args: string; messageId?: string };

/** Runs a tool call on screen and says what happened, in a line the chat shows. */
export type RunTool = (call: ToolCall, citations: Citation[]) => { text: string; failed: boolean };

/** The UI tools this browser can run. The server offers the model its own schema for each
 *  name and ignores the rest of this declaration (ADR-0037). */
export const UI_TOOLS = [
  { name: "open_character_draft", description: "", parameters: {} },
  { name: "open_quest_draft", description: "", parameters: {} },
  { name: "open_region_draft", description: "", parameters: {} },
];
