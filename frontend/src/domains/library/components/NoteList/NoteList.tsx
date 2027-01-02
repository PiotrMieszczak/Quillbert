import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { deleteDocument, documentsKey, useDocuments } from "../../api/documents";
import type { LibraryDocument } from "../../model/types";
import styles from "../DocumentLibrary/DocumentLibrary.module.css";
import { DocumentRow } from "../DocumentRow";

/** The campaign's saved notes, newest first, apart from its files (ADR-0061). */
export function NoteList({ campaignId }: { campaignId: string }) {
  const source = { campaignId };
  const documents = useDocuments(source);
  const queryClient = useQueryClient();
  const [failure, setFailure] = useState<string | null>(null);
  const notes = (documents.data ?? []).filter(({ isNote }) => isNote).reverse();

  async function remove(note: LibraryDocument) {
    setFailure(null);
    try {
      await deleteDocument(source, note.id);
      await queryClient.invalidateQueries({ queryKey: documentsKey(source) });
    } catch (error) {
      setFailure(`Couldn’t remove “${note.name}”: ${error instanceof Error ? error.message : "Something went wrong."}`);
    }
  }

  return (
    <div className={styles.library}>
      {failure && (
        <p className={styles.error} role="alert">
          {failure}
        </p>
      )}
      {documents.isPending && (
        <p className={styles.message} role="status">
          Loading notes…
        </p>
      )}
      {documents.isError && (
        <p className={styles.error} role="alert">
          Couldn’t load your notes: {documents.error.message}{" "}
          <button type="button" className={styles.retry} onClick={() => void documents.refetch()}>
            Try again
          </button>
        </p>
      )}
      {documents.isSuccess && notes.length === 0 && <p className={styles.message}>No notes yet. Choose “Save to notes” under a reply, or ask Quillbert to remember something.</p>}
      {notes.length > 0 && (
        <ul className={styles.list}>
          {notes.map((note) => (
            <DocumentRow key={note.id} document={note} onRemove={() => remove(note)} />
          ))}
        </ul>
      )}
    </div>
  );
}
