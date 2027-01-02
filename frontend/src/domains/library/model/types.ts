/** A document on a shelf: a campaign or a GM's library. Mirrors docs/data-model.md Document. */

export type DocumentKind = "PDF" | "DOC" | "IMG";

/** "Uploading" exists only in the browser, before the API has the file. */
export type DocumentStatus =
  | "Indexed"
  | "Processing"
  | "Queued"
  | "Failed"
  | "Uploading"
  | "Awaiting OCR";

export type LibraryDocument = {
  id: string;
  /** The file name, or a note's title. */
  name: string;
  /** Written and edited in the app (ADR-0061), not an uploaded file. */
  isNote: boolean;
  kind: DocumentKind;
  /** Unknown until extraction counts them. */
  pages: number | null;
  meta: string;
  status: DocumentStatus;
  /** 0–100 */
  progress: number;
  /** Systems a library document applies to; empty means all. */
  systems: string[];
};

export type SavedNote = {
  id: string;
  title: string;
  text: string;
  /** ISO 8601. */
  savedAt: string;
};
