import type { LibraryDocument } from "./types";

/** How processing ended, as the GM is told about it. */
export type Outcome = "ready" | "failed" | "needsOcr";

const OUTCOME: Partial<Record<LibraryDocument["status"], Outcome>> = {
  Indexed: "ready",
  Failed: "failed",
  "Awaiting OCR": "needsOcr",
};

/** Documents whose status changed to an end state between two reads of the list. One never seen
 *  before is not a change: it was already finished. */
export function finishedSince(before: LibraryDocument[], now: LibraryDocument[]) {
  const was = new Map(before.map((document) => [document.id, document.status]));
  return now.flatMap((document) => {
    const outcome = OUTCOME[document.status];
    const status = was.get(document.id);
    return outcome && status !== undefined && status !== document.status ? [{ document, outcome }] : [];
  });
}

/** What the notice for one or more documents with the same outcome says. */
export function finishedNotice(outcome: Outcome, documents: LibraryDocument[]): { title: string; detail?: string } {
  const [first] = documents;
  const many = documents.length > 1;
  if (outcome === "ready") return { title: many ? `${documents.length} documents are ready` : `${first.name} is ready` };
  if (outcome === "failed")
    return many
      ? { title: `${documents.length} documents couldn’t be processed`, detail: documents.map((document) => document.name).join(", ") }
      : { title: `${first.name} couldn’t be processed`, detail: first.meta };
  return {
    title: many ? `${documents.length} documents need text recognition` : `${first.name} needs text recognition`,
    detail: many ? "They are scans, so Quillbert can’t read them yet." : "It is a scan, so Quillbert can’t read it yet.",
  };
}
