import { create } from "zustand";
import { NOTE_TEXT_MAX, NOTE_TITLE_MAX, noteText, type NoteSource } from "./note";
import type { SavedNote } from "./types";

type Writing = Pick<SavedNote, "title" | "text">;

/** What `edit_note` asks for: words to put in place of others, a paragraph to add, a new title. */
export type NoteChanges = { note: string; title: string; replace: { old: string; new: string }[]; add: string };

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

export function parseNoteChanges(args: unknown, sources: NoteSource[]): NoteChanges | { error: string } {
  const given = (typeof args === "object" && args !== null ? args : {}) as Record<string, unknown>;
  const replace = (Array.isArray(given.replace) ? given.replace : [])
    .map((item) => ({ old: text(item?.old), new: noteText(text(item?.new), sources) }))
    .filter((item) => item.old);
  const changes = { note: text(given.note), title: text(given.newTitle).replace(/\s+/g, " "), replace, add: noteText(text(given.addText), sources) };
  if (!changes.title && !changes.add && replace.length === 0) return { error: "It didn’t say what to change." };
  return changes;
}

const escaped = (part: string) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The words as the note may hold them: any spacing and quote style, whole words only. */
function wordsOf(old: string): RegExp {
  const words = old
    .split(/\s+/)
    .map((word) => escaped(word).replace(/['’‘]/g, "['’‘]").replace(/["“”„]/g, '["“”„]').replace(/[-–—]/g, "[-–—]"))
    .join("\\s+");
  return new RegExp(`${/^[\p{L}\p{N}]/u.test(old) ? "(?<![\\p{L}\\p{N}])" : ""}${words}${/[\p{L}\p{N}]$/u.test(old) ? "(?![\\p{L}\\p{N}])" : ""}`, "gu");
}

/** The note with the changes worked in, or why it cannot be: nothing is changed by half. */
export function withChanges(note: Writing, changes: NoteChanges): Writing | { error: string } {
  let body = note.text;
  for (const { old, new: instead } of changes.replace) {
    const words = wordsOf(old);
    if (!words.test(body)) return { error: `The note doesn’t say “${old.length > 80 ? `${old.slice(0, 80)}…` : old}”.` };
    // Words taken out leave no gap behind.
    body = instead ? body.replace(words, () => instead) : body.replace(new RegExp(`( *)${words.source}( *)`, "gu"), (_, before, after) => (before && after ? " " : "")).replace(/\n{3,}/g, "\n\n").trim();
  }
  if (changes.add) body = body ? `${body}\n\n${changes.add}` : changes.add;
  const title = changes.title || note.title;
  if (title === note.title && body === note.text) return { error: "It already says that." };
  if (title.length > NOTE_TITLE_MAX) return { error: `A title has up to ${NOTE_TITLE_MAX} characters.` };
  if (!body) return { error: "That would leave it empty. Delete it on its page instead." };
  if (body.length > NOTE_TEXT_MAX) return { error: `A note has up to ${NOTE_TEXT_MAX} characters.` };
  return { title, text: body };
}

/** Changes Quillbert made to a saved note, for its page to show unsaved (BND-007). */
export const useNoteFill = create<{ fill: ({ id: string } & Writing) | null }>(() => ({ fill: null }));
export const fillNote = (id: string, writing: Writing) => useNoteFill.setState({ fill: { id, ...writing } });
