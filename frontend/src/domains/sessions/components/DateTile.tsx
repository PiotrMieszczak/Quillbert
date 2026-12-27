import { tileDay } from "../model/types";
import styles from "./Sessions.module.css";

/** The day a session was played, as a small calendar leaf. Decorative: the date is also in text. */
export function DateTile({ day, on = false }: { day: string; on?: boolean }) {
  const tile = tileDay(day);
  return (
    <span className={on ? `${styles.tile} ${styles.tileOn}` : styles.tile} aria-hidden>
      <b>{tile.day || "–"}</b>
      <i>{tile.month || "date"}</i>
    </span>
  );
}
