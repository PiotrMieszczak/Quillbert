import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useSystems } from "../../../campaign";
import {
  deleteDocument,
  documentsKey,
  type DocumentSource,
  type UploadTags,
  uploadDocument,
  useDocuments,
} from "../../api/documents";
import { pendingFromFile } from "../../model/queued";
import type { LibraryDocument } from "../../model/types";
import { DocumentRow } from "../DocumentRow";
import { UploadDialog } from "../UploadDialog";
import type { StagedFile } from "../UploadReview";
import { isAccepted } from "../UploadZone";
import styles from "./DocumentLibrary.module.css";

type DocumentLibraryProps = {
  /** A campaign's documents, or the GM's library (ADR-0027). */
  source: DocumentSource;
  /** System id new library uploads start on, e.g. the campaign's; none means every system. */
  defaultSystem?: string;
  /** Scroll to and flash this document, or with no document open the upload popup; `at` changes
   *  on every request, so a repeat flashes again. */
  focus?: { documentId?: string; at: string } | null;
  /** The upload popup that `focus` asked for was closed. */
  onUploadClosed?: () => void;
  /** In a campaign: check a document for plot holes. */
  onCheck?: (documentId: string) => void;
};

export function DocumentLibrary({ source, defaultSystem = "", focus, onUploadClosed, onCheck }: DocumentLibraryProps) {
  const documents = useDocuments(source);
  const systems = useSystems();
  // Files wait in the upload popup until the GM adds them; library files also pick a system (ADR-0027).
  const [staged, setStaged] = useState<StagedFile[]>([]);
  const [openedByButton, setOpenedByButton] = useState(false);
  // A refused reply's "Add documents" asks for the upload popup.
  const asked = Boolean(focus && !focus.documentId);
  const uploadOpen = openedByButton || asked;
  const [dragging, setDragging] = useState(false);
  const shared = typeof source === "string";
  const queryClient = useQueryClient();
  // Files the API has not accepted yet: in flight, or refused with the server's reason.
  const [pending, setPending] = useState<LibraryDocument[]>([]);
  const uploads = useRef(new Map<string, AbortController>());
  const [notice, setNotice] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const dismiss = (id: string) => setPending((rows) => rows.filter((row) => row.id !== id));
  const refresh = () => queryClient.invalidateQueries({ queryKey: documentsKey(source) });

  function stage(files: File[]) {
    const fresh = files.map((file) => ({ id: crypto.randomUUID(), file, system: defaultSystem }));
    setStaged((rows) => [...rows, ...fresh]);
  }

  function uploadStaged() {
    staged.forEach(({ file, system }) => void upload(file, shared ? { systems: system ? [system] : [] } : {}));
    closeUpload();
  }

  function openUpload(files: File[] = []) {
    setNotice(null);
    if (files.length) stage(files);
    setOpenedByButton(true);
  }

  function closeUpload() {
    setStaged([]);
    setOpenedByButton(false);
    if (asked) onUploadClosed?.();
  }

  async function upload(file: File, tags: UploadTags = {}) {
    const id = crypto.randomUUID();
    const controller = new AbortController();
    uploads.current.set(id, controller);
    setPending((rows) => [...rows, pendingFromFile(file, id)]);
    try {
      const { document, duplicate } = await uploadDocument(source, file, tags, controller.signal);
      if (duplicate) {
        const as = document.name === file.name ? "" : ` as “${document.name}”`;
        setNotice(`“${file.name}” is already in the library${as}.`);
      }
      // Refetch first, so the accepted row replaces the pending one without a gap.
      await refresh();
      dismiss(id);
    } catch (error) {
      if (controller.signal.aborted) return; // cancelled: its row is already gone
      const reason = error instanceof Error ? error.message : "Upload failed.";
      setPending((rows) => rows.map((row) => (row.id === id ? pendingFromFile(file, id, reason) : row)));
    } finally {
      uploads.current.delete(id);
    }
  }

  function cancel(id: string) {
    uploads.current.get(id)?.abort();
    dismiss(id);
  }

  async function remove(document: LibraryDocument) {
    setFailure(null);
    try {
      await deleteDocument(source, document.id);
      await refresh();
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Something went wrong.";
      setFailure(`Couldn’t remove “${document.name}”: ${reason}`);
    }
  }

  // Notes have their own tab (ADR-0061).
  const rows = (documents.data ?? []).filter(({ isNote }) => !isNote);

  return (
    <div
      className={[styles.library, dragging && styles.dragging].filter(Boolean).join(" ")}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        // Always claimed, so a file dropped anywhere, the open popup included, never opens in the tab.
        event.preventDefault();
        if (!uploadOpen) setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(event) => {
        // The popup's upload zone already took it.
        if (event.defaultPrevented) return;
        event.preventDefault();
        setDragging(false);
        const files = Array.from(event.dataTransfer.files).filter(isAccepted);
        if (!files.length) return;
        // Dropped on the open popup outside its zone: added to the files waiting there.
        if (uploadOpen) stage(files);
        else openUpload(files);
      }}
    >
      <div className={styles.toolbar}>
        <p className={styles.dropHint}>Drop files anywhere on this page to upload.</p>
        <button type="button" className={styles.upload} onClick={() => openUpload()}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
            <path d="M12 20V8M7 13l5-5 5 5M5 4h14" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          Upload
        </button>
      </div>
      <UploadDialog
        open={uploadOpen}
        target={shared ? "your library" : "this campaign"}
        staged={staged}
        systems={systems.data ?? []}
        pickSystem={shared}
        onFiles={stage}
        onChange={(id, patch) => setStaged((rows) => rows.map((row) => (row.id === id ? { ...row, ...patch } : row)))}
        onRemove={(id) => setStaged((rows) => rows.filter((row) => row.id !== id))}
        onClose={closeUpload}
        onUpload={uploadStaged}
      />

      {notice && (
        <p className={styles.notice} role="status">
          {notice}
        </p>
      )}
      {focus?.documentId && documents.isSuccess && !rows.some((row) => row.id === focus.documentId) && (
        <p className={styles.error} role="alert">
          That document is not here. It may have been removed.
        </p>
      )}
      {failure && (
        <p className={styles.error} role="alert">
          {failure}
        </p>
      )}
      {documents.isPending && (
        <p className={styles.message} role="status">
          Loading documents…
        </p>
      )}
      {documents.isError && (
        <p className={styles.error} role="alert">
          Couldn’t load the library: {documents.error.message}{" "}
          <button type="button" className={styles.retry} onClick={() => void documents.refetch()}>
            Try again
          </button>
        </p>
      )}
      {documents.isSuccess && rows.length === 0 && pending.length === 0 && (
        <p className={styles.message}>No documents yet. Upload a rulebook, a module or your notes.</p>
      )}

      {(rows.length > 0 || pending.length > 0) && (
        <ul className={styles.list}>
          {rows.map((document) => (
            <DocumentRow
              key={document.id}
              document={document}
              tags={document.systems.map((id) => systems.data?.find((system) => system.id === id)?.name ?? id)}
              flash={focus?.documentId === document.id ? focus.at : undefined}
              onRemove={() => remove(document)}
              onCheck={onCheck && (() => onCheck(document.id))}
            />
          ))}
          {pending.map((document) => (
            <DocumentRow
              key={document.id}
              document={document}
              onCancel={document.status === "Uploading" ? () => cancel(document.id) : undefined}
              onDismiss={document.status === "Failed" ? () => dismiss(document.id) : undefined}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

