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
  /** The provider's content filter stopped the reply, so the bubble says why it may end early (#341). */
  filtered?: boolean;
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
/** A draft card opens at once; a Crucible tool waits for the page's request (ADR-0040). */
export type ToolResult = { text: string; failed: boolean };
export type RunTool = (call: ToolCall, citations: Citation[]) => ToolResult | Promise<ToolResult>;

/** The UI tools this browser can run. The server offers the model its own schema for each
 *  name and ignores the rest of this declaration (ADR-0037). */
export const UI_TOOLS = [
  { name: "open_character_draft", description: "", parameters: {} },
  { name: "open_quest_draft", description: "", parameters: {} },
  { name: "open_region_draft", description: "", parameters: {} },
  { name: "open_session", description: "", parameters: {} },
  { name: "open_session_draft", description: "", parameters: {} },
  { name: "edit_session_draft", description: "", parameters: {} },
  { name: "summarise_session", description: "", parameters: {} },
  // Crucible (ADR-0040): they change the Crucible page only.
  { name: "open_encounter_draft", description: "", parameters: {} },
  { name: "set_posture", description: "", parameters: {} },
  { name: "set_difficulty", description: "", parameters: {} },
  { name: "reread_sheets", description: "", parameters: {} },
  { name: "run_forecast", description: "", parameters: {} },
  { name: "open_replay", description: "", parameters: {} },
  // The chat's own width, and a character's portrait full size (ADR-0037).
  { name: "set_panel_width", description: "", parameters: {} },
  { name: "show_portrait", description: "", parameters: {} },
  // Maps (ADR-0043): show a map, or fill a marker's link for the GM to save.
  { name: "open_map", description: "", parameters: {} },
  { name: "link_marker", description: "", parameters: {} },
  // Any page, or a record on it by name (ADR-0046).
  { name: "open_page", description: "", parameters: {} },
  // Connections (ADR-0048): a draft card, or a saved one opened with a change filled in.
  { name: "open_connection_draft", description: "", parameters: {} },
  { name: "edit_connection", description: "", parameters: {} },
  // Adventures (ADR-0053): check an uploaded one, or open one of its findings.
  { name: "review_document", description: "", parameters: {} },
  { name: "show_finding", description: "", parameters: {} },
  // A whole new one as a draft card (ADR-0055).
  { name: "open_adventure_draft", description: "", parameters: {} },
  // Fills changes into a written one, for the GM to save (ADR-0054).
  { name: "edit_adventure_draft", description: "", parameters: {} },
  // The mind map, whole or around one record (ADR-0050).
  { name: "open_mind_map", description: "", parameters: {} },
  // A talk with a listed NPC, in character (ADR-0051).
  { name: "open_talk", description: "", parameters: {} },
  // A note to save from the chat (ADR-0060).
  { name: "open_note_draft", description: "", parameters: {} },
  // Fills changes into a saved note, for the GM to save (ADR-0061).
  { name: "edit_note", description: "", parameters: {} },
];

/** AG-UI context the open page describes itself with, e.g. Crucible's view (ADR-0040). The app
 *  registers it, so this domain needs no other; the server reads only entries it knows. */
export type ScreenContext = () => { description: string; value: string }[];
let screen: ScreenContext = () => [];
export const setScreenContext = (read: ScreenContext) => {
  screen = read;
};
export const screenContext = () => screen();
