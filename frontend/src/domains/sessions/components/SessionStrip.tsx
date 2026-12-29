import { useEffect, useRef } from "react";
import { PlaceLink } from "../../../lib/PlaceLink";
import { longDay, type Session } from "../model/types";
import { DateTile } from "./DateTile";
import styles from "./Sessions.module.css";

type SessionStripProps = { sessions: Session[]; currentId: string | null; /** Has a summary in draft. */ inDraft: (id: string) => boolean };

/** Every session along the top, newest first, as date tiles (layout A). */
export function SessionStrip({ sessions, currentId, inDraft }: SessionStripProps) {
  const current = useRef<HTMLAnchorElement>(null);
  // A session opened from the chat may sit far along the strip.
  useEffect(() => {
    // In braces: newer browsers return a promise here, which React would take for a cleanup.
    current.current?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [currentId]);
  return (
    <nav aria-label="All sessions">
      <ul className={styles.strip}>
        {sessions.map((session) => {
          const on = session.id === currentId;
          return (
            <li key={session.id}>
              <PlaceLink ref={on ? current : undefined} to={`sessions/${session.id}`} className={on ? styles.stripOn : styles.stripItem} aria-current={on ? "page" : undefined}>
                <DateTile day={session.playedOn} on={on} />
                <span className={styles.stripText}>
                  <span className={styles.stripTitle}>{session.title}</span>
                  <span className={styles.srOnly}>{longDay(session.playedOn)}</span>
                  <span className={styles.stripMeta}>{inDraft(session.id) ? "Summary in draft" : session.summary ? "Summary saved" : "No summary yet"}</span>
                </span>
              </PlaceLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
