import { useState } from "react";
import { useSessions } from "../../api/sessions";
import { useCreateSession, useSaveSession } from "../../api/useSaveSession";
import { FIELD_LABELS, type SessionChange } from "../../model/assistantDraft";
import { errorMessage } from "../../model/errorMessage";
import { dropSessionFromChat, offerSessionDraft, recordCreated, undoEdit, useDesk, useSessionStore } from "../../model/store";
import { longDay } from "../../model/types";
import { DateTile } from "../DateTile";
import styles from "./SessionCards.module.css";

const UNSAVED = "Save or discard the session you’re writing first.";

type SessionCardProps = {
  campaignId: string;
  /** Where the card came from: the reply and its tool call. */
  origin: string;
  /** Show the Sessions page. */
  onShow: () => void;
  /** Show one session there. False when unsaved writing is in the way. */
  onOpen: (id: string) => boolean;
};

/** What Quillbert did with a session, under the reply that did it (ADR-0037): a draft of a new
 *  one, changes to a saved one, or the session a draft became. Nothing is saved until the GM
 *  clicks (BND-007). */
export function SessionCard(props: SessionCardProps) {
  const drafted = useSessionStore((state) => state.chat[props.origin]);
  const edit = useSessionStore((state) => state.edits[props.origin]);
  if (edit) return edit.campaignId === props.campaignId ? <EditCard {...props} /> : null;
  if (drafted) return drafted.campaignId === props.campaignId ? <DraftCard {...props} /> : null;
  return <CreatedCard {...props} />;
}

/** Runs a card's save, with what to say when it fails. */
function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (action: () => Promise<unknown>, failed: string) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (failure) {
      setError(`${failed} ${errorMessage(failure)}`);
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, setError, run };
}

function DraftCard({ campaignId, origin, onShow }: SessionCardProps) {
  const { draft, fields, dateGiven } = useSessionStore((state) => state.chat[origin]);
  const desk = useDesk(campaignId);
  const create = useCreateSession(campaignId);
  const save = useSaveSession(campaignId);
  const { busy, error, setError, run } = useAction();
  // Opened on the page, the page's text is the draft now: Create saves that, once.
  const onPage = desk.creating && desk.origin === origin;
  const title = (onPage && desk.draft?.title.trim()) || draft.title;
  const titleSources = fields.find(({ field }) => field === "title")?.sources ?? [];
  return (
    <article className={styles.card} aria-label={`Draft of ${title}`}>
      <p className={styles.kicker}>{onPage ? "Draft session, open on the page" : "Draft session, not saved"}</p>
      <div className={styles.head}>
        <DateTile day={draft.playedOn} />
        <div className={styles.titles}>
          <h3 className={styles.name}>{title}</h3>
          <Source sources={titleSources} what="Title" />
        </div>
      </div>
      {!onPage && (
        <>
          <Fields changes={fields.filter(({ field }) => field !== "title")} />
          {!dateGiven && <p className={styles.note}>No date was given, so this is dated today. Change it on the page.</p>}
        </>
      )}
      <Problem text={error} />
      <div className={styles.actions}>
        <button
          type="button"
          className={styles.primary}
          disabled={busy}
          onClick={() => void run(async () => (onPage ? save() : recordCreated(origin, (await create(draft)).id)), "The session was not created.")}
        >
          {busy ? "Creating…" : "Create session"}
        </button>
        <button
          type="button"
          className={styles.secondary}
          disabled={busy}
          onClick={() => {
            if (!onPage && !offerSessionDraft(campaignId, origin)) return setError(UNSAVED);
            setError(null);
            onShow();
          }}
        >
          {onPage ? "Show the page" : "Edit on page"}
        </button>
        {!onPage && (
          <button type="button" className={styles.secondary} disabled={busy} onClick={() => dropSessionFromChat(origin)}>
            Discard
          </button>
        )}
      </div>
    </article>
  );
}

const EDIT_KICKER = { open: "Changed on the page, not saved", saved: "✓ Saved", undone: "Not kept" } as const;

function EditCard({ campaignId, origin, onShow }: SessionCardProps) {
  const edit = useSessionStore((state) => state.edits[origin]);
  const save = useSaveSession(campaignId);
  const { busy, error, setError, run } = useAction();
  return (
    <article className={edit.status === "open" ? styles.card : styles.cardDone} aria-label={`Changes to ${edit.title}`}>
      <p className={styles.kicker}>{EDIT_KICKER[edit.status]}</p>
      <h3 className={styles.name}>{edit.title}</h3>
      <Fields changes={edit.changes} />
      <Problem text={error} />
      {edit.status === "open" && (
        <div className={styles.actions}>
          <button type="button" className={styles.primary} disabled={busy} onClick={() => void run(() => save(), "The changes were not saved.")}>
            {busy ? "Saving…" : "Save changes"}
          </button>
          <button
            type="button"
            className={styles.secondary}
            disabled={busy}
            onClick={() => {
              if (!undoEdit(origin)) setError("You’ve written more since. Discard it on the page instead.");
            }}
          >
            Undo
          </button>
          <button type="button" className={styles.secondary} disabled={busy} onClick={onShow}>
            Show the page
          </button>
        </div>
      )}
    </article>
  );
}

function CreatedCard({ campaignId, origin, onOpen }: SessionCardProps) {
  const id = useSessionStore((state) => state.created[origin]);
  const session = useSessions(campaignId).data?.find((candidate) => candidate.id === id);
  const [error, setError] = useState<string | null>(null);
  if (!session) return null;
  return (
    <article className={styles.cardDone} aria-label={`Created ${session.title}`}>
      <p className={styles.kicker}>✓ Created session</p>
      <div className={styles.head}>
        <DateTile day={session.playedOn} />
        <div className={styles.titles}>
          <h3 className={styles.name}>{session.title}</h3>
          <p className={styles.from}>{longDay(session.playedOn)}</p>
        </div>
      </div>
      <Problem text={error} />
      <div className={styles.actions}>
        <button type="button" className={styles.secondary} onClick={() => setError(onOpen(session.id) ? null : UNSAVED)}>
          Open session
        </button>
      </div>
    </article>
  );
}

const Problem = ({ text }: { text: string | null }) =>
  text && (
    <p className={styles.error} role="alert">
      {text}
    </p>
  );

/** Where a field came from, or an Idea mark when the GM's words and sources don't hold it
 *  (ADR-0026, ADR-0037). */
const Source = ({ sources, what = "" }: { sources: string[]; what?: string }) => (
  <p className={sources.length ? styles.from : styles.idea}>
    {sources.length ? `${what ? `${what} from` : "From"} ${sources.join(" · ")}` : what ? `✦ ${what} is an idea` : "✦ Idea, not from you or your material"}
  </p>
);

const Fields = ({ changes }: { changes: SessionChange[] }) => (
  <dl className={styles.fields}>
    {changes.map(({ field, text, sources }) => (
      <div key={field} className={styles.field}>
        <dt>{FIELD_LABELS[field]}</dt>
        <dd>
          <p className={styles.value}>{field === "playedOn" ? longDay(text) : text}</p>
          <Source sources={sources} />
        </dd>
      </div>
    ))}
  </dl>
);
