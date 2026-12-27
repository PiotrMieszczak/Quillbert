import { useEffect, useRef } from "react";
import { finishedNotice, finishedSince, type LibraryDocument, type Outcome, useDocuments } from "../domains/library";
import { clearToasts, showToast, useToastStore } from "../ui/components";

/** Documents finishing this close together share one notice. */
const MERGE_MS = 2000;
const TONE = { ready: "success", needsOcr: "info", failed: "error" } as const;

type DocumentToastsProps = {
  campaignId: string;
  /** The Documents page is on screen and already shows it. */
  quiet: boolean;
  /** Opens Documents, on one document or on the list. */
  onView: (documentId?: string) => void;
};

/** Tells the GM when a document of the open campaign finishes processing, wherever they are (#54).
 *  Reading the list here also keeps it polling after the GM leaves Documents. */
export function DocumentToasts({ campaignId, quiet, onView }: DocumentToastsProps) {
  const documents = useDocuments({ campaignId }).data;
  const before = useRef<LibraryDocument[] | null>(null);
  const batches = useRef<Partial<Record<Outcome, { id: string; at: number; documents: LibraryDocument[] }>>>({});

  useEffect(() => clearToasts, []);

  useEffect(() => {
    if (!documents) return;
    const finished = before.current ? finishedSince(before.current, documents) : [];
    before.current = documents;
    if (quiet) return;
    for (const outcome of ["ready", "needsOcr", "failed"] as const) {
      const fresh = finished.filter((item) => item.outcome === outcome).map((item) => item.document);
      if (fresh.length === 0) continue;
      const last = batches.current[outcome];
      const merges = last && Date.now() - last.at < MERGE_MS && useToastStore.getState().toasts.some((toast) => toast.id === last.id);
      const batch = merges ? { ...last, documents: [...last.documents, ...fresh] } : { id: crypto.randomUUID(), at: Date.now(), documents: fresh };
      batches.current[outcome] = batch;
      showToast({
        id: batch.id,
        tone: TONE[outcome],
        ...finishedNotice(outcome, batch.documents),
        action: { label: "View", run: () => onView(batch.documents.length === 1 ? batch.documents[0].id : undefined) },
      });
    }
  }, [documents, quiet, onView]);

  return null;
}
