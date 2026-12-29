import { create } from "zustand";
import { useShallow } from "zustand/react/shallow";
import { applyEdit, type AssistantSessionDraft, type SessionChange } from "./assistantDraft";
import type { SummaryPart } from "./summary";
import { emptySession, sameDraft, toDraft, type Session, type SessionDraft } from "./types";

/** What the Sessions page has open in one campaign. It lives here, not in the page, so a half
 *  written log survives a look at another page or another campaign. */
export type Desk = {
  /** The open session; null shows the newest one. */
  openId: string | null;
  /** A new session is being written, in place of the open one. */
  creating: boolean;
  /** Unsaved writing. Nothing may replace it but the GM's own Save or Discard. */
  draft: SessionDraft | null;
  /** The chat call the writing came from, so its card shows what became of it (ADR-0037). */
  origin: string | null;
};

/** Changes Quillbert filled into a session, shown as a card in the chat. */
export type SessionEdit = {
  campaignId: string;
  sessionId: string;
  title: string;
  changes: SessionChange[];
  /** The draft right after the changes: Undo refuses once the GM has written more. */
  after: SessionDraft;
  status: "open" | "saved" | "undone";
};

/** A summary Quillbert is drafting or has drafted from a session's log, not saved (ADR-0042). */
export type SummaryDraft = { status: "drafting"; run: symbol } | { status: "ready"; parts: SummaryPart[] } | { status: "failed"; error: string };

type SessionStore = {
  desks: Record<string, Desk>;
  /** Drafts shown as cards in the chat until created or discarded, keyed by origin: the reply's
   *  message id and the call's id, "57/call_1" (ADR-0037). */
  chat: Record<string, AssistantSessionDraft & { campaignId: string }>;
  created: Record<string, string>;
  edits: Record<string, SessionEdit>;
  /** Drafted summaries, keyed "campaign/session". */
  summaries: Record<string, SummaryDraft>;
};

const EMPTY: Desk = { openId: null, creating: false, draft: null, origin: null };

export const useSessionStore = create<SessionStore>(() => ({ desks: {}, chat: {}, created: {}, edits: {}, summaries: {} }));
const { getState: get, setState: set } = useSessionStore;

export const deskOf = (campaignId: string): Desk => get().desks[campaignId] ?? EMPTY;
export const useDesk = (campaignId: string): Desk => useSessionStore((state) => state.desks[campaignId] ?? EMPTY);

const setDesk = (campaignId: string, desk: Partial<Desk>) => set((state) => ({ desks: { ...state.desks, [campaignId]: { ...(state.desks[campaignId] ?? EMPTY), ...desk } } }));

/** Where the Sessions page is now. */
export function sessionPlace(campaignId: string) {
  const { creating, openId } = deskOf(campaignId);
  return creating ? "sessions/new" : openId ? `sessions/${openId}` : "sessions";
}

export const hasUnsaved = (campaignId: string) => deskOf(campaignId).draft !== null;
/** Writing that closing the tab or signing out would lose, a draft card in the chat and a
 *  drafted summary included. */
export const anyUnsaved = () =>
  Object.keys(get().chat).length > 0 ||
  Object.values(get().desks).some((desk) => desk.draft !== null) ||
  Object.values(get().summaries).some((summary) => summary.status === "ready");

/** Shows a session. False, and nothing changes, while there is unsaved writing. */
export function openSession(campaignId: string, id: string | null): boolean {
  if (hasUnsaved(campaignId)) return false;
  setDesk(campaignId, { ...EMPTY, openId: id });
  return true;
}

/** Starts an empty new session. False while there is unsaved writing. */
export function startSession(campaignId: string): boolean {
  if (hasUnsaved(campaignId)) return false;
  setDesk(campaignId, { ...EMPTY, openId: deskOf(campaignId).openId, creating: true });
  return true;
}

/** The GM's typing, on session `id` or on the new one. */
export const writeSession = (campaignId: string, id: string | null, draft: SessionDraft) => setDesk(campaignId, id ? { openId: id, draft } : { draft });

const closeEdit = (origin: string | null, status: SessionEdit["status"]) =>
  set((state) => (origin && state.edits[origin] ? { edits: { ...state.edits, [origin]: { ...state.edits[origin], status } } } : {}));

/** Drops the unsaved writing, at the GM's click. */
export function discardWriting(campaignId: string) {
  closeEdit(deskOf(campaignId).origin, "undone");
  setDesk(campaignId, { creating: false, draft: null, origin: null });
}

/** The server saved `sent`. Typing done while it was in flight stays unsaved. */
export function markSaved(campaignId: string, sent: SessionDraft, saved: Session) {
  const desk = deskOf(campaignId);
  if (desk.creating && desk.origin) recordCreated(desk.origin, saved.id);
  else closeEdit(desk.origin, "saved");
  setDesk(campaignId, { openId: saved.id, creating: false, draft: desk.draft === sent ? null : desk.draft, origin: null });
}

export function forgetSession(campaignId: string) {
  closeEdit(deskOf(campaignId).origin, "undone");
  setDesk(campaignId, EMPTY);
}

/** Shows a session draft as a card under the reply that drafted it. */
export const putSessionInChat = (drafted: AssistantSessionDraft, campaignId: string, messageId: string, callId: string) =>
  set((state) => ({ chat: { ...state.chat, [`${messageId}/${callId}`]: { ...drafted, campaignId } } }));

export const dropSessionFromChat = (origin: string) =>
  set((state) => {
    const { [origin]: _dropped, ...chat } = state.chat;
    return { chat };
  });

export function recordCreated(origin: string, id: string) {
  dropSessionFromChat(origin);
  set((state) => ({ created: { ...state.created, [origin]: id } }));
}

/** Opens a chat draft on the page as a new session. False while there is unsaved writing. */
export function offerSessionDraft(campaignId: string, origin: string): boolean {
  const drafted = get().chat[origin];
  if (!drafted || hasUnsaved(campaignId)) return false;
  setDesk(campaignId, { creating: true, draft: { ...emptySession(), ...drafted.draft }, origin });
  return true;
}

/** Fills Quillbert's changes into a saved session, unsaved, with a card to save or undo them.
 *  False, and nothing changes, while there is unsaved writing. */
export function fillSession(campaignId: string, session: Session, changes: SessionChange[], messageId: string, callId: string): boolean {
  if (hasUnsaved(campaignId)) return false;
  const origin = `${messageId}/${callId}`;
  const after = applyEdit(toDraft(session), changes);
  set((state) => ({ edits: { ...state.edits, [origin]: { campaignId, sessionId: session.id, title: session.title, changes, after, status: "open" } } }));
  setDesk(campaignId, { openId: session.id, creating: false, draft: after, origin });
  return true;
}

/** Takes Quillbert's changes back out. False once the GM has written more on the page. */
export function undoEdit(origin: string): boolean {
  const edit = get().edits[origin];
  const draft = edit && deskOf(edit.campaignId).draft;
  if (!draft || !sameDraft(draft, edit.after)) return false;
  discardWriting(edit.campaignId);
  return true;
}

/** The session cards under one reply, in the order they were made. */
export const useReplySessions = (messageId: string): string[] =>
  useSessionStore(
    useShallow((state) => {
      const prefix = `${messageId}/`;
      return [...new Set([...Object.keys(state.chat), ...Object.keys(state.created), ...Object.keys(state.edits)])].filter((origin) => origin.startsWith(prefix));
    }),
  );

/** The campaign's draft cards still waiting in the chat; one opened on the page is safe there. */
const waiting = (campaignId: string) =>
  Object.keys(get().chat).filter((origin) => get().chat[origin].campaignId === campaignId && deskOf(campaignId).origin !== origin);

export const hasChatDraft = (campaignId: string) => waiting(campaignId).length > 0;

/** Drops those cards, when the GM starts a new conversation, after asking. */
export const dropChatDrafts = (campaignId: string) => waiting(campaignId).forEach(dropSessionFromChat);

const setSummary = (key: string, summary: SummaryDraft) => set((state) => ({ summaries: { ...state.summaries, [key]: summary } }));

/** Marks a summary as being drafted, in place of an earlier draft. Null when one already is. */
export function startSummary(campaignId: string, id: string): symbol | null {
  const key = `${campaignId}/${id}`;
  if (get().summaries[key]?.status === "drafting") return null;
  const run = Symbol(key);
  setSummary(key, { status: "drafting", run });
  return run;
}

/** Keeps what a drafting run came to, unless it was dropped meanwhile. */
export function endSummary(campaignId: string, id: string, run: symbol, summary: SummaryDraft) {
  const key = `${campaignId}/${id}`;
  const current = get().summaries[key];
  if (current?.status === "drafting" && current.run === run) setSummary(key, summary);
}

export const dropSummary = (campaignId: string, id: string) =>
  set((state) => {
    const { [`${campaignId}/${id}`]: _dropped, ...summaries } = state.summaries;
    return { summaries };
  });

/** The campaign's drafted summaries, by session id. */
export const useSummaries = (campaignId: string): ((id: string | undefined) => SummaryDraft | undefined) => {
  const summaries = useSessionStore((state) => state.summaries);
  return (id) => (id === undefined ? undefined : summaries[`${campaignId}/${id}`]);
};

/** Drops everything, unsaved writing too: only for sign-out, after asking. */
export const resetSessions = () => set({ desks: {}, chat: {}, created: {}, edits: {}, summaries: {} });
