import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { ApiError } from "../../../../lib/api";
import { PlaceLink } from "../../../../lib/PlaceLink";
import { deleteDocument, documentsKey } from "../../api/documents";
import { useSaveNote } from "../../api/notes";
import { changeNote, dropNote, NOTE_TEXT_MAX, NOTE_TITLE_MAX, noteText, noteTitle, putNoteInChat, useNotes, useReplyNotes } from "../../model/note";
import styles from "./NoteCard.module.css";

type Reply = { id: string; content: string; refused?: boolean; citations: Parameters<typeof noteText>[1] };

type ReplyNotesProps = {
  campaignId: string;
  message: Reply;
  /** What the GM asked, which the note's title starts from. */
  question: string;
  /** The GM follows a link out of the chat. */
  onLeave: () => void;
};

/** Beside a reply's Copy: **Save to notes**, or the notes already open or saved from it (#91). */
export function ReplyNotes({ campaignId, message, question, onLeave }: ReplyNotesProps) {
  const origins = useReplyNotes(message.id);
  // Set by the button, so the card takes focus only when the GM asked for it here.
  const [asked, setAsked] = useState(false);
  if (origins.length > 0) return origins.map((origin) => <NoteCard key={origin} campaignId={campaignId} origin={origin} onLeave={onLeave} focus={asked} />);
  const text = noteText(message.content, message.citations);
  // A refusal says what the material lacks, which is no fact to keep.
  if (!text || message.refused) return null;
  return (
    <button
      type="button"
      className={styles.open}
      onClick={() => {
        setAsked(true);
        putNoteInChat({ title: noteTitle(question), text: text.slice(0, NOTE_TEXT_MAX) }, campaignId, message.id, "button");
      }}
    >
      <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M3.5 2h7v10L7 9.4 3.5 12z" />
      </svg>
      Save to notes
    </button>
  );
}

type NoteCardProps = { campaignId: string; origin: string; onLeave: () => void; focus?: boolean };

/** A note the GM can trim before saving. Once saved it is a document like
 *  any other, indexed and cited; until then it is only here (BND-007, BND-008). Undo deletes the
 *  document and brings the unsaved card back. */
export function NoteCard({ campaignId, origin, onLeave, focus = false }: NoteCardProps) {
  const note = useNotes((state) => state.notes[origin]);
  const queryClient = useQueryClient();
  const saveNote = useSaveNote(campaignId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const viewRef = useRef<HTMLAnchorElement>(null);
  // Save and Undo each replace the button that was pressed; focus follows to what took its place.
  const follow = useRef(focus);
  const saved = note?.saved;

  useEffect(() => {
    if (follow.current) (saved ? viewRef : titleRef).current?.focus();
    follow.current = false;
  }, [saved]);

  if (!note || note.campaignId !== campaignId) return null;
  const source = { campaignId };
  const refresh = () => queryClient.invalidateQueries({ queryKey: documentsKey(source) });

  const run = async (work: () => Promise<void>, failed: string) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      follow.current = true;
      void refresh();
    } catch (reason) {
      setError(`${failed} ${reason instanceof Error ? reason.message : "Something went wrong."}`);
    } finally {
      setBusy(false);
    }
  };
  const save = () =>
    run(async () => {
      const { note: kept, duplicate } = await saveNote(note);
      changeNote(origin, { saved: { documentId: kept.id, twin: duplicate } });
    }, "Not saved, your text is still here.");
  const undo = (documentId: string) =>
    run(async () => {
      try {
        await deleteDocument(source, documentId);
      } catch (reason) {
        // Already removed on the Documents page.
        if (!(reason instanceof ApiError && reason.status === 404)) throw reason;
      }
      changeNote(origin, { saved: undefined });
    }, "The note is still saved.");

  const problem = error && (
    <p className={styles.error} role="alert">
      {error}
    </p>
  );

  if (saved)
    return (
      <section className={`${styles.box} ${styles.saved}`} aria-label={`Note: ${note.title}`}>
        <div className={styles.savedRow}>
          <svg className={styles.mark} width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M4.5 2.5h9v13L9 12.2l-4.5 3.3z" />
            <path d="M7 7l1.5 1.5 2.7-2.7" />
          </svg>
          <div className={styles.savedText}>
            <p className={styles.savedTitle}>{note.title}</p>
            <p className={styles.state} role="status">
              {saved.twin ? "Already in your notes" : "Saved to notes"}
            </p>
          </div>
          <div className={styles.savedActions}>
            <PlaceLink ref={viewRef} to={`documents/${saved.documentId}`} className={styles.quiet} onClick={onLeave}>
              View
            </PlaceLink>
            {!saved.twin && (
              <button type="button" className={styles.quiet} disabled={busy} onClick={() => void undo(saved.documentId)}>
                {busy ? "Undoing…" : "Undo"}
              </button>
            )}
          </div>
        </div>
        {problem}
      </section>
    );

  return (
    <section className={`${styles.box} ${styles.card}`} aria-label="New note, not saved">
      <p className={styles.state}>Note · not saved</p>
      <input ref={titleRef} className={styles.title} aria-label="Note title" maxLength={NOTE_TITLE_MAX} value={note.title} readOnly={busy} onChange={(event) => changeNote(origin, { title: event.target.value })} />
      <textarea className={styles.text} aria-label="Note text" rows={3} maxLength={NOTE_TEXT_MAX} value={note.text} readOnly={busy} onChange={(event) => changeNote(origin, { text: event.target.value })} />
      <p className={styles.hint}>Keep only what is true in your campaign. Quillbert will cite it as fact.</p>
      {problem}
      <div className={styles.actions}>
        <button type="button" className={styles.primary} disabled={busy || !note.title.trim() || !note.text.trim()} onClick={() => void save()}>
          {busy ? "Saving…" : "Save note"}
        </button>
        <button type="button" className={styles.secondary} disabled={busy} onClick={() => dropNote(origin)}>
          Discard
        </button>
      </div>
    </section>
  );
}
