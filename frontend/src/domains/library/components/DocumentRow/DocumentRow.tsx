import { useEffect, useRef, useState } from "react";
import { PlaceLink } from "../../../../lib/PlaceLink";
import type { DocumentStatus, LibraryDocument } from "../../model/types";
import styles from "./DocumentRow.module.css";

const STATUS_TONE: Record<DocumentStatus, string> = {
  Indexed: "var(--success)",
  Processing: "var(--accent)",
  Queued: "var(--text-muted)",
  Uploading: "var(--accent)",
  Failed: "var(--rel-enemy)",
  "Awaiting OCR": "var(--text-muted)",
};

type DocumentRowProps = {
  document: LibraryDocument;
  /** System names a library document applies to; none means every system. */
  tags?: string[];
  /** A refused upload: clear the row. */
  onDismiss?: () => void;
  /** An upload in flight: stop it. */
  onCancel?: () => void;
  /** A stored document: delete it and its file, after the user confirms. */
  onRemove?: () => Promise<void>;
  /** An indexed document: look for plot holes in it, on the Adventures page. */
  onCheck?: () => void;
  /** Set (to a new value each time) to scroll this row into view and flash it. */
  flash?: string;
};

export function DocumentRow({ document, tags, onDismiss, onCancel, onRemove, onCheck, flash }: DocumentRowProps) {
  const rowRef = useRef<HTMLLIElement>(null);
  const [confirming, setConfirming] = useState(false);
  const [removing, setRemoving] = useState(false);
  const tone = STATUS_TONE[document.status];
  const failed = document.status === "Failed";

  useEffect(() => {
    if (!flash) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    rowRef.current?.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
  }, [flash]);

  async function remove() {
    setRemoving(true);
    try {
      await onRemove?.();
    } finally {
      setRemoving(false);
      setConfirming(false);
    }
  }

  return (
    <li ref={rowRef} className={styles.row}>
      {/* Keyed by the request, so a second click restarts the animation. */}
      {flash && <span key={flash} className={styles.flash} aria-hidden />}
      <span className={styles.thumb}>{document.isNote ? "NOTE" : document.kind}</span>
      <span className={styles.body}>
        <span className={styles.titleLine}>
          {document.isNote ? (
            <PlaceLink to={`documents/${document.id}`} className={`${styles.name} ${styles.open}`}>
              {document.name}
            </PlaceLink>
          ) : (
            <span className={styles.name}>{document.name}</span>
          )}
          {tags?.map((tag) => (
            <span key={tag} className={styles.tag}>
              {tag}
            </span>
          ))}
        </span>
        <span className={failed ? styles.metaError : styles.meta}>
          {[
            document.pages === null ? null : `${document.pages} pp`,
            document.meta,
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </span>
      <span className={styles.progress}>
        <span className={styles.statusLine}>
          <span className={styles.status} style={{ color: tone }}>
            {document.status}
          </span>
          {document.status !== "Uploading" && !failed && <span className={styles.pct}>{document.progress}%</span>}
        </span>
        <span
          className={styles.track}
          role="progressbar"
          aria-label={`${document.name} ${document.status.toLowerCase()}`}
          aria-valuenow={document.progress}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <span className={styles.fill} style={{ width: failed ? "100%" : `${document.progress}%`, background: tone }} />
        </span>
      </span>

      {onCheck && document.status === "Indexed" && !confirming && (
        <button type="button" className={`${styles.action} ${styles.check}`} title="Quillbert reads it all and shows its hooks and plot holes" aria-label={`Check ${document.name} for plot holes`} onClick={onCheck}>
          Check for plot holes
        </button>
      )}
      {onCancel && (
        <button type="button" className={styles.action} onClick={onCancel}>
          Cancel
        </button>
      )}
      {onDismiss && (
        <button type="button" className={styles.icon} aria-label={`Dismiss ${document.name}`} onClick={onDismiss}>
          ×
        </button>
      )}
      {onRemove && !confirming && (
        <button
          type="button"
          className={styles.icon}
          aria-label={`Remove ${document.name}`}
          title="Remove"
          onClick={() => setConfirming(true)}
        >
          <TrashGlyph />
        </button>
      )}
      {onRemove && confirming && (
        <span className={styles.confirm}>
          <button type="button" className={styles.danger} disabled={removing} onClick={() => void remove()}>
            {removing ? "Removing…" : "Remove"}
          </button>
          <button type="button" className={styles.action} disabled={removing} onClick={() => setConfirming(false)}>
            Keep
          </button>
        </span>
      )}
    </li>
  );
}

function TrashGlyph() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
    </svg>
  );
}
