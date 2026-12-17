import { useEffect, useRef } from "react";
import type { GameSystem } from "../../../campaign";
import { type StagedFile, UploadReview } from "../UploadReview";
import { UploadZone } from "../UploadZone";
import styles from "./UploadDialog.module.css";

type UploadDialogProps = {
  open: boolean;
  /** Where the files go, for the title: "this campaign" or "your library". */
  target: string;
  staged: StagedFile[];
  systems: GameSystem[];
  /** Library uploads pick a system per file (ADR-0027); campaign uploads don't. */
  pickSystem: boolean;
  onFiles: (files: File[]) => void;
  onChange: (id: string, patch: Partial<StagedFile>) => void;
  onRemove: (id: string) => void;
  onClose: () => void;
  onUpload: () => void;
};

/** The upload popup: a drop zone, then the files waiting to be added. A native modal dialog,
 *  so focus stays inside, Escape closes it and focus returns to the Upload button. */
export function UploadDialog({
  open,
  target,
  staged,
  systems,
  pickSystem,
  onFiles,
  onChange,
  onRemove,
  onClose,
  onUpload,
}: UploadDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (open && !node.open) node.showModal();
    if (!open && node.open) node.close();
  }, [open]);

  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby="upload-title"
      // Escape closes this popup only, not the Quillbert panel listening on the window.
      onKeyDown={(event) => {
        if (event.key === "Escape") event.stopPropagation();
      }}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className={styles.head}>
        <div>
          <h2 id="upload-title" className={styles.title}>
            Upload to {target}
          </h2>
          <p className={styles.sub}>Files are indexed in the background, so you can keep playing.</p>
        </div>
        <button type="button" className={styles.close} onClick={onClose} aria-label="Close">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
            <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      <UploadZone onFiles={onFiles} />
      {staged.length > 0 ? (
        <UploadReview
          files={staged}
          systems={systems}
          pickSystem={pickSystem}
          onChange={onChange}
          onRemove={onRemove}
          onCancel={onClose}
          onUpload={onUpload}
        />
      ) : (
        <div className={styles.footer}>
          <button type="button" className={styles.ghost} onClick={onClose}>
            Cancel
          </button>
        </div>
      )}
    </dialog>
  );
}
