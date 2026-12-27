import { useEffect, useRef, useState } from "react";
import { portraitFileName } from "./fileName";
import styles from "./PortraitViewer.module.css";

type PortraitViewerProps = {
  /** A blob URL of the stored image. */
  src: string;
  name: string;
  /** An image model made it (ADR-0036 decision 5). */
  generated: boolean;
  onClose: () => void;
};

/** The portrait at full size over the page. A native modal dialog, so focus stays inside and
 *  Escape closes it; a click outside the picture closes it too. */
export function PortraitViewer({ src, name, generated, onClose }: PortraitViewerProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [failed, setFailed] = useState(false);
  const who = name.trim() || "this character";

  useEffect(() => {
    const node = dialog.current;
    if (node && !node.open) node.showModal();
  }, []);

  const close = () => dialog.current?.close();

  const download = async () => {
    setFailed(false);
    try {
      // The blob URL does not say the image's type, and the file needs its extension.
      const { type } = await (await fetch(src)).blob();
      const link = document.createElement("a");
      link.href = src;
      link.download = portraitFileName(name, type);
      link.click();
    } catch {
      setFailed(true);
    }
  };

  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-label={`Portrait of ${who}`}
      // Escape closes this only, not the Quillbert panel listening on the window.
      onKeyDown={(event) => {
        if (event.key === "Escape") event.stopPropagation();
      }}
      onClose={onClose}
      // The dialog has no padding, so a click on it is a click on the backdrop.
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div className={styles.frame}>
        <img className={styles.image} src={src} alt={`Portrait of ${who}`} />
        <div className={styles.bar}>
          <p className={styles.caption}>
            {failed ? <span role="alert">The portrait did not download. Try again.</span> : generated && "Generated image"}
          </p>
          <button type="button" className={styles.button} onClick={() => void download()}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M12 4v12M7 11l5 5 5-5M5 20h14" />
            </svg>
            Download
          </button>
          <button type="button" className={styles.close} onClick={close} aria-label="Close">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
      </div>
    </dialog>
  );
}
