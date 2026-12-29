import { useNewerVersion } from "../../api/version";
import { APP_VERSION } from "../../version";
import styles from "./VersionLabel.module.css";

/** The running version, or a reload button once the server is on a later one. It never reloads by
 *  itself, so unsaved work stays put. `detailClassName` styles the words the collapsed rail hides. */
export function VersionLabel({ detailClassName }: { detailClassName?: string }) {
  const newer = useNewerVersion();
  if (!newer) return <span className={styles.version}>v{APP_VERSION}</span>;
  const label = `Reload for v${newer}`;
  return (
    <button
      type="button"
      className={styles.reload}
      onClick={() => window.location.reload()}
      aria-label={label}
      title={`${label}. This page is v${APP_VERSION}.`}
    >
      Reload<span className={detailClassName}> for v{newer}</span>
    </button>
  );
}
