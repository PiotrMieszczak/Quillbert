import { draftSummary } from "../api/draftSummary";
import { fetchSessions } from "../api/sessions";
import { findSession, parseSessionDraft, parseSessionEdit, sessionIdIn } from "./assistantDraft";
import { errorMessage } from "./errorMessage";
import { deskOf, fillSession, hasUnsaved, openSession, putSessionInChat } from "./store";
import type { Session } from "./types";

type Result = { text: string; failed: boolean };
type SourceName = (label: string) => string | undefined;
const failed = (text: string): Result => ({ text, failed: true });
const NO_REPLY = "Quillbert’s draft arrived without its reply, so nothing opened. Ask again.";

/** `open_session_draft`: a new session as a card under the reply. */
export function draftSessionFromChat(campaignId: string, args: unknown, sourceName: SourceName, messageId: string | undefined, callId: string): Result {
  const drafted = parseSessionDraft(args, sourceName);
  if ("error" in drafted) return failed(`Quillbert’s session draft couldn’t open: ${drafted.error}`);
  if (!messageId) return failed(NO_REPLY);
  putSessionInChat(drafted, campaignId, messageId, callId);
  return { text: `Drafted ${drafted.draft.title}.`, failed: false };
}

/** The session a call means, once it is safe to act on: never over unsaved writing. */
async function target(campaignId: string, args: unknown): Promise<Session | Result> {
  const id = sessionIdIn(args);
  if (id === undefined) return failed("Quillbert named a session this campaign doesn’t have. Ask again.");
  if (hasUnsaved(campaignId)) return failed("You have unsaved writing on the Sessions page, so nothing changed. Save or discard it, then ask again.");
  let sessions: Session[];
  try {
    sessions = await fetchSessions(campaignId);
  } catch (error) {
    return failed(`Your sessions couldn’t load, so nothing changed. ${errorMessage(error)}`);
  }
  // With no id, the one the page shows: the open session, or the newest.
  const open = deskOf(campaignId).openId;
  const session = id === null ? (findSession(sessions, open) ?? sessions[0]) : findSession(sessions, id);
  return session ?? failed(id === null ? "There is no saved session to change yet." : "That session is no longer in this campaign.");
}

/** `open_session`: shows a session on the page. */
export async function openSessionFromChat(campaignId: string, args: unknown): Promise<Result> {
  const session = await target(campaignId, args);
  if ("failed" in session) return session;
  // The GM may have started writing while the list loaded.
  if (!openSession(campaignId, session.id)) return failed("You started writing on the Sessions page, so nothing changed.");
  return { text: `Opened ${session.title}.`, failed: false };
}

/** `summarise_session`: opens a session and starts drafting its summary there. The draft, or
 *  why there is none, shows on the page; the chat does not wait for it. */
export async function summariseFromChat(campaignId: string, args: unknown): Promise<Result> {
  const session = await target(campaignId, args);
  if ("failed" in session) return session;
  if (!session.log.trim()) return failed(`${session.title} has no log yet, so there is nothing to summarise.`);
  if (!openSession(campaignId, session.id)) return failed("You started writing on the Sessions page, so nothing changed.");
  void draftSummary(campaignId, session.id);
  return { text: `Drafting the summary of ${session.title} on the Sessions page. You save it there.`, failed: false };
}

/** `edit_session_draft`: fills changes into a session on the page, unsaved. */
export async function editSessionFromChat(campaignId: string, args: unknown, sourceName: SourceName, messageId: string | undefined, callId: string): Promise<Result> {
  const changes = parseSessionEdit(args, sourceName);
  if ("error" in changes) return failed(`Quillbert’s changes couldn’t open: ${changes.error}`);
  if (!messageId) return failed(NO_REPLY);
  const session = await target(campaignId, args);
  if ("failed" in session) return session;
  if (!fillSession(campaignId, session, changes, messageId, callId)) return failed("You started writing on the Sessions page, so nothing changed.");
  return { text: `Changed ${session.title} on the page. Not saved yet.`, failed: false };
}
