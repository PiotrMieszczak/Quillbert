import { useEffect, type MouseEvent } from "react";
import { PlaceLink } from "../../../../lib/PlaceLink";
import { useTalks } from "../../api/conversations";
import { firstName, startTalk, useTalkStore, type TalkWith } from "../../model/talk";
import { parseGmLine } from "../../model/talkReply";
import styles from "./NpcTalks.module.css";

/** A plain click, not one that opens a new tab. */
const opensHere = (event: MouseEvent) => event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

const DATE = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** The NPC page's Talk button, beside its menu (ADR-0051). */
export function TalkButton({ who }: { who: TalkWith }) {
  return (
    <button type="button" className={styles.talkButton} onClick={() => startTalk(who)}>
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
        <path d="M4 5h16v10H9l-5 4z" strokeLinejoin="round" />
      </svg>
      Talk to {firstName(who.name)}
    </button>
  );
}

/** The NPC page's Talks tab: every past talk with them, newest first, and a new one. `open` is the
 *  talk the address names; it opens in the panel. */
export function NpcTalks({ who, open = null }: { who: TalkWith; open?: number | null }) {
  const talks = useTalks(who.campaignId, who.characterId);
  const known = talks.data?.some((talk) => talk.id === open) ?? false;
  useEffect(() => {
    if (known && useTalkStore.getState().talk?.conversationId !== open) startTalk(who, open);
    // Once for each address: leaving the talk in the panel must not bring it back.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [open, known]);
  return (
    <section className={styles.panel} aria-labelledby="npc-talks-title">
      <header className={styles.head}>
        <div>
          <h2 id="npc-talks-title" className={styles.title}>
            Talks with {who.name}
          </h2>
          <p className={styles.lead}>Quillbert plays {firstName(who.name)} from this record. Nothing said in a talk is canon until you keep it in the notes.</p>
        </div>
        <button type="button" className={styles.primary} onClick={() => startTalk(who)}>
          New talk
        </button>
      </header>
      {open !== null && talks.data && !known && (
        <p className={styles.empty} role="alert">
          That talk is not here. It may have been deleted.
        </p>
      )}
      {talks.isPending ? (
        <p className={styles.empty}>Loading talks…</p>
      ) : talks.isError ? (
        <p className={styles.empty} role="alert">
          Couldn’t load the talks. {talks.error instanceof Error ? talks.error.message : ""}
        </p>
      ) : talks.data.length === 0 ? (
        <p className={styles.empty}>No talks yet.</p>
      ) : (
        <ul className={styles.list}>
          {talks.data.map((talk) => (
            <li key={talk.id}>
              <PlaceLink to={`npcs/${who.characterId}/talks/${talk.id}`} className={styles.row} onClick={(event) => opensHere(event) && startTalk(who, talk.id)}>
                <span className={styles.date}>{DATE.format(talk.startedAt)}</span>
                <span className={styles.lines}>
                  {talk.firstLine && <span className={styles.first}>{parseGmLine(talk.firstLine).text || talk.firstLine}</span>}
                  {talk.lastLine && <span className={styles.last}>{talk.lastLine}</span>}
                </span>
                <span className={styles.meta}>
                  {talk.lines} {talk.lines === 1 ? "line" : "lines"}
                  {talk.checks > 0 && <span className={styles.tag}>Check offered</span>}
                </span>
                <span className={styles.continue}>Continue ›</span>
              </PlaceLink>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
