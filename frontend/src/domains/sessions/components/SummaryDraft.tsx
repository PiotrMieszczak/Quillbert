import { useState } from "react";
import { errorMessage } from "../model/errorMessage";
import { summaryText, type SummaryPart } from "../model/summary";
import styles from "./Sessions.module.css";

type SummaryDraftProps = {
  parts: SummaryPart[];
  /** A saved summary that saving this one replaces. */
  replaces: boolean;
  /** Other unsaved writing on the page: save or discard that first. */
  dirty: boolean;
  onSave: (text: string) => Promise<unknown>;
  /** Moves the text into the summary field, unsaved. */
  onEdit: (text: string) => void;
  onAgain: () => void;
  onDiscard: () => void;
  /** Shows a line of the log. False when the log no longer has it. */
  onShowLine: (text: string) => boolean;
};

/** Quillbert's summary of the log, before the GM saves it: each paragraph with the log lines it
 *  rests on, and ideas set apart, which are never saved with it (ADR-0042). */
export function SummaryDraft({ parts, replaces, dirty, onSave, onEdit, onAgain, onDiscard, onShowLine }: SummaryDraftProps) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const text = summaryText(parts);
  const save = async () => {
    setBusy(true);
    setNote(null);
    try {
      await onSave(text);
    } catch (error) {
      setNote(`The summary was not saved. ${errorMessage(error)}`);
      setBusy(false);
    }
  };
  const cite = (line: SummaryPart["sources"][number]) => (
    <button key={line.number} type="button" className={styles.cite} aria-label={`Show line ${line.number} in the log`} title={line.text} onClick={() => setNote(onShowLine(line.text) ? null : "That line of the log has changed since.")}>
      {line.number}
    </button>
  );
  return (
    <>
      <div className={styles.drafted} role="group" aria-label="Drafted summary">
        <p className={styles.draftedLabel}>Draft from this log, not saved</p>
        {parts.map((part, at) =>
          part.sources.length > 0 ? (
            <p key={at}>
              {part.text.slice(0, part.text.lastIndexOf(" ") + 1)}
              <span className={styles.keep}>
                {part.text.slice(part.text.lastIndexOf(" ") + 1)}
                {cite(part.sources[0])}
              </span>
              {part.sources.slice(1).map(cite)}
            </p>
          ) : (
            <div key={at} className={styles.ideaBox}>
              <p className={styles.ideaLabel}>✦ Idea, not from your log. It isn’t saved.</p>
              <p>{part.text}</p>
            </div>
          ),
        )}
      </div>
      {(note ?? (dirty || replaces)) && (
        <p className={styles.draftedNote} role="status">
          {note ?? (dirty ? "Save or discard your other changes to save this summary." : "Saving replaces the summary you have.")}
        </p>
      )}
      <div className={styles.draftedActions}>
        <button type="button" className={styles.save} disabled={busy || dirty} onClick={() => void save()}>
          {busy ? "Saving…" : "Save summary"}
        </button>
        <button type="button" className={styles.quiet} disabled={busy} onClick={() => onEdit(text)}>
          Edit
        </button>
        <button type="button" className={styles.quiet} disabled={busy || dirty} onClick={onAgain}>
          Draft again
        </button>
        <button type="button" className={styles.quiet} disabled={busy} onClick={onDiscard}>
          Discard draft
        </button>
      </div>
    </>
  );
}
