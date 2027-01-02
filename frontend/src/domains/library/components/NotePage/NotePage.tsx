import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ApiError } from "../../../../lib/api";
import { useGoTo } from "../../../../lib/place";
import { PlaceLink } from "../../../../lib/PlaceLink";
import { useScreenView } from "../../../../lib/screenView";
import { deleteDocument, documentsKey } from "../../api/documents";
import { useEditNote, useNote } from "../../api/notes";
import { followNote, NOTE_TEXT_MAX, NOTE_TITLE_MAX } from "../../model/note";
import { useNoteFill } from "../../model/noteEdit";
import styles from "./NotePage.module.css";

const LIST = "documents?shelf=notes";

/** "1 January", with the time for today's, so a save just made shows. */
function savedOn(iso: string): string {
  const at = new Date(iso);
  const now = new Date();
  if (at.toDateString() === now.toDateString()) return `today at ${at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
  return at.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: at.getFullYear() === now.getFullYear() ? undefined : "numeric" });
}

type Draft = { id: string; title: string; text: string; filled: { title: boolean; text: boolean } };

/** One saved note, edited in place. Until Save changes, the saved version is what Quillbert reads;
 *  saving replaces it, so the page moves on to the new version's address (ADR-0061). */
export function NotePage({ campaignId, noteId }: { campaignId: string; noteId: string }) {
  const saved = useNote(campaignId, noteId);
  const edit = useEditNote(campaignId);
  const queryClient = useQueryClient();
  const goTo = useGoTo();
  const fill = useNoteFill((state) => state.fill);
  const [taken, setTaken] = useState<typeof fill>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [menu, setMenu] = useState<"closed" | "open" | "confirm">("closed");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const note = saved.data;
  const shown = draft?.id === noteId ? draft : null;
  const title = shown?.title ?? note?.title ?? "";
  const text = shown?.text ?? note?.text ?? "";
  const dirty = Boolean(note && shown && (title !== note.title || text !== note.text));
  useScreenView({ page: "documents", recordId: noteId, unsaved: dirty });

  if (note && fill && fill !== taken && fill.id === note.id) {
    setTaken(fill);
    setDraft({ ...fill, filled: { title: fill.title !== note.title, text: fill.text !== note.text } });
    setError(null);
  }
  useEffect(() => {
    // Once: coming back to this note later must not bring the same changes up again.
    if (taken) useNoteFill.setState(({ fill: now }) => (now === taken ? { fill: null } : {}));
  }, [taken]);

  const back = (
    <PlaceLink to={LIST} className={styles.back}>
      ‹ All notes
    </PlaceLink>
  );
  if (!note) {
    const gone = saved.error instanceof ApiError && saved.error.status === 404;
    return (
      <div className={styles.view}>
        {back}
        {!saved.error ? (
          <p className={styles.meta} role="status">
            Opening the note…
          </p>
        ) : gone ? (
          <p className={styles.error} role="alert">
            This note is not here. It may have been changed or deleted in another tab.
          </p>
        ) : (
          <p className={styles.error} role="alert">
            Couldn’t open the note: {saved.error.message}{" "}
            <button type="button" className={styles.quiet} onClick={() => void saved.refetch()}>
              Try again
            </button>
          </p>
        )}
      </div>
    );
  }

  const write = (change: { title?: string; text?: string }) => setDraft({ id: noteId, title, text, filled: shown?.filled ?? { title: false, text: false }, ...change });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: documentsKey({ campaignId }) });
  const discard = () => {
    setDraft(null);
    setError(null);
  };

  const run = async (work: () => Promise<void>, failed: string) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      refresh();
    } catch (reason) {
      setError(`${failed} ${reason instanceof Error ? reason.message : "Something went wrong."}`);
    } finally {
      setBusy(false);
    }
  };
  const save = () =>
    run(async () => {
      const kept = await edit(noteId, { title, text });
      setDraft(null);
      if (kept.id === noteId) return;
      followNote(noteId, kept.id);
      goTo(`documents/${kept.id}`, { replace: true, saved: true });
    }, "Not saved, your changes are still here.");
  const remove = () =>
    run(async () => {
      await deleteDocument({ campaignId }, noteId);
      goTo(LIST, { replace: true, saved: true });
    }, "The note is still here.");

  const missing = !title.trim() ? "Give the note a title to save it." : !text.trim() ? "Write something to save it, or delete the note." : null;
  const filled = dirty && shown ? shown.filled : { title: false, text: false };
  const mark = (base: string, on: boolean) => (on ? `${base} ${styles.filled}` : base);

  return (
    <div className={styles.view}>
      {back}
      <section className={styles.page} aria-label={title.trim() || "Note"}>
        <div className={styles.head}>
          <div className={styles.headText}>
            <textarea
              aria-label="Title"
              className={mark(styles.title, filled.title)}
              rows={1}
              maxLength={NOTE_TITLE_MAX}
              value={title}
              readOnly={busy}
              onChange={(event) => write({ title: event.target.value.replace(/\n/g, " ") })}
            />
            <p className={styles.meta} role="status">
              Your note, saved {savedOn(note.savedAt)}. Quillbert cites it as fact.
            </p>
          </div>
          <div className={styles.menuWrap}>
            <button type="button" className={styles.more} aria-label="More" aria-expanded={menu !== "closed"} onClick={() => setMenu(menu === "closed" ? "open" : "closed")}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                <circle cx="5" cy="12" r="1.6" />
                <circle cx="12" cy="12" r="1.6" />
                <circle cx="19" cy="12" r="1.6" />
              </svg>
            </button>
            {menu === "open" && (
              <div className={styles.menu}>
                <button type="button" className={styles.danger} onClick={() => setMenu("confirm")}>
                  Delete note
                </button>
              </div>
            )}
            {menu === "confirm" && (
              <div className={styles.menu} role="group" aria-label="Delete this note?">
                <p className={styles.confirm}>Delete this note? Quillbert can no longer cite it.</p>
                <div className={styles.actions}>
                  <button type="button" className={styles.quiet} onClick={() => setMenu("closed")}>
                    Keep
                  </button>
                  <button type="button" className={styles.dangerSolid} disabled={busy} onClick={() => void remove()}>
                    Delete
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
        <textarea aria-label="Note" className={mark(styles.text, filled.text)} rows={6} maxLength={NOTE_TEXT_MAX} value={text} readOnly={busy} onChange={(event) => write({ text: event.target.value })} />
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        {dirty && (
          <div className={styles.bar}>
            <span className={styles.barNote}>
              {missing ?? (filled.title || filled.text ? "Quillbert changed this. Until you save, it answers from the old text." : "Not saved yet. Until you save, Quillbert answers from the old text.")}
            </span>
            <button type="button" className={styles.quiet} disabled={busy} onClick={discard}>
              Discard
            </button>
            <button type="button" className={styles.save} disabled={busy || missing !== null} onClick={() => void save()}>
              {busy ? "Saving…" : "Save changes"}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
