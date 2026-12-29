import { PlaceLink } from "../../lib/PlaceLink";
import styles from "./Cast.module.css";

/** The address names a record that was deleted, or never was in this campaign. */
export function Missing({ what, list, label }: { what: string; list: string; label: string }) {
  return (
    <div className={styles.view}>
      <p className={styles.sub} role="alert">
        This {what} is not in this campaign. It may have been deleted.
      </p>
      <PlaceLink to={list} className={styles.add}>
        Go to {label}
      </PlaceLink>
    </div>
  );
}
