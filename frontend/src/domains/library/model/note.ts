import { create } from "zustand";
import { useShallow } from "zustand/react/shallow";
import type { LibraryDocument } from "./types";

export const NOTE_TITLE_MAX = 120;
export const NOTE_TEXT_MAX = 20000;

/** A note under a reply (#91): the card's text, and the document it became once saved. */
export type Note = {
  campaignId: string;
  title: string;
  text: string;
  /** `twin`: the campaign already held these very bytes, so Undo would delete the older note. */
  saved?: { documentId: string; twin: boolean };
};

export type NoteSource = { label: string; filename: string; page: number | null; attribution: string | null };

const CITE_GROUP = /[ \t]*\[(S\d+(?:[,\s]+S\d+)*)\]/g;
const MARKS = /[ \t]*\[(?:crucible|screen)\]/gi;
const IDEA = /^([ \t]*(?:[-*•][ \t]+)?)(?:\*\*idea:\*\*|(\*\*)?idea:)[ \t]*/gim;

/** A reply's text as a note. `[S1]` names another source in a later chat, so it becomes the file and
 *  page, or goes when the reply resolved no such source; the panel's own marks go too. */
export function noteText(reply: string, sources: NoteSource[]): string {
  const names = new Map(sources.map(({ label, filename, page, attribution }) => [label, [attribution ?? filename, page && `p. ${page}`].filter(Boolean).join(", ")]));
  return reply
    .replace(CITE_GROUP, (_, group: string) => {
      const named = [...new Set((group.match(/S\d+/g) ?? []).flatMap((label) => names.get(label) ?? []))];
      return named.length ? ` (${named.join("; ")})` : "";
    })
    .replace(MARKS, "")
    .replace(IDEA, "$1$2")
    .trim();
}

/** The first line of the GM's question, cut at a word, as a title to start from. */
export function noteTitle(question: string): string {
  const line = question.trim().split("\n")[0].trim();
  if (line.length <= NOTE_TITLE_MAX) return line;
  return `${line.slice(0, NOTE_TITLE_MAX - 1).replace(/\s+\S*$/, "")}…`;
}

const slug = (text: string) =>
  text
    .normalize("NFC")
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");

/** Whether `name`, as Quillbert or the GM puts it, is this document: a file's name with or without
 *  the extension, or a note's title, also as replies cite it ("note-the-bell.md"). */
export function isNamed(document: Pick<LibraryDocument, "name" | "isNote">, name: string): boolean {
  const bare = (text: string) => slug(text.replace(/\.(pdf|md|txt|docx)$/i, ""));
  const wanted = bare(name);
  const own = document.isNote ? slug(document.name) : bare(document.name);
  return wanted !== "" && (own === wanted || (document.isNote && `note-${own}` === wanted));
}

/** Checks Quillbert's `open_note_draft` arguments; anything else is an error, and nothing opens. */
export function parseNoteDraft(args: unknown, sources: NoteSource[]): { title: string; text: string } | { error: string } {
  const given = (typeof args === "object" && args !== null ? args : {}) as Record<string, unknown>;
  const title = typeof given.title === "string" ? given.title.trim() : "";
  const text = typeof given.text === "string" ? noteText(given.text, sources) : "";
  if (!title || title.length > NOTE_TITLE_MAX) return { error: `The note needs a title of up to ${NOTE_TITLE_MAX} characters.` };
  if (!text || text.length > NOTE_TEXT_MAX) return { error: `The note needs text of up to ${NOTE_TEXT_MAX} characters.` };
  return { title, text };
}

/** Notes by origin: the reply's message id and the call's id, or "button" for the GM's own. They
 *  live in the browser only, so nothing here is stored until the GM saves (BND-007). */
export const useNotes = create<{ notes: Record<string, Note> }>(() => ({ notes: {} }));

export function putNoteInChat(note: Pick<Note, "title" | "text">, campaignId: string, messageId: string, callId: string) {
  useNotes.setState(({ notes }) => ({ notes: { ...notes, [`${messageId}/${callId}`]: { ...note, campaignId } } }));
}

export function changeNote(origin: string, change: Partial<Pick<Note, "title" | "text" | "saved">>) {
  useNotes.setState(({ notes }) => (notes[origin] ? { notes: { ...notes, [origin]: { ...notes[origin], ...change } } } : {}));
}

export function dropNote(origin: string) {
  useNotes.setState(({ notes: { [origin]: _dropped, ...notes } }) => ({ notes }));
}

/** An edited note is a new document. Its card follows it, without Undo, which would take the GM's
 *  later changes too. */
export function followNote(from: string, to: string) {
  useNotes.setState(({ notes }) => ({
    notes: Object.fromEntries(Object.entries(notes).map(([origin, note]) => [origin, note.saved?.documentId === from ? { ...note, saved: { documentId: to, twin: true } } : note])),
  }));
}

export const clearNotes = () => useNotes.setState({ notes: {} });

/** The notes under one reply, in the order they were opened. */
export const useReplyNotes = (messageId: string): string[] =>
  useNotes(useShallow(({ notes }) => Object.keys(notes).filter((origin) => origin.startsWith(`${messageId}/`))));
