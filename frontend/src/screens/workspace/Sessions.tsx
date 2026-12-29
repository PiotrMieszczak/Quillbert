import { useState } from "react";
import type { Campaign } from "../../domains/campaign";
import {
  SessionPage,
  SessionStrip,
  discardWriting,
  draftSummary,
  dropSummary,
  emptySession,
  errorMessage,
  openSession,
  startSession,
  toDraft,
  useDeleteSession,
  useDesk,
  useSaveSession,
  useSaveSummary,
  useSessions,
  useSummaries,
  writeSession,
} from "../../domains/sessions";
import { useScreenView } from "../../lib/screenView";
import { PageTitle } from "../../ui/components";
import styles from "./Sessions.module.css";

const FIRST = "Save or discard this session first.";

/** Sessions, layout A (docs/design/overview.md §4): every session along the top as date tiles,
 *  the open one below with its log beside its summary. */
export function Sessions({ campaign }: { campaign: Campaign }) {
  const sessions = useSessions(campaign.id);
  const desk = useDesk(campaign.id);
  const save = useSaveSession(campaign.id);
  const saveSummary = useSaveSummary(campaign.id);
  const summaryOf = useSummaries(campaign.id);
  const remove = useDeleteSession(campaign.id);
  const [notice, setNotice] = useState<string | null>(null);

  const all = sessions.data ?? [];
  const current = desk.creating ? null : (all.find((session) => session.id === desk.openId) ?? all[0] ?? null);
  // The open session was deleted elsewhere: its unsaved text must not land on another one.
  const orphan = !desk.creating && desk.draft !== null && desk.openId !== current?.id;
  const shown = desk.draft ?? (current ? toDraft(current) : emptySession());

  useScreenView({ page: "sessions", recordId: orphan ? null : current?.id, creating: desk.creating || orphan, unsaved: desk.draft !== null });

  if (sessions.isPending) return <p className={styles.muted}>Loading sessions…</p>;
  if (sessions.error) {
    return (
      <div className={styles.loadError} role="alert">
        <span>{errorMessage(sessions.error)}</span>
        <button type="button" className={styles.retry} onClick={() => void sessions.refetch()}>
          Try again
        </button>
      </div>
    );
  }

  /** Unsaved writing is never thrown away by a click elsewhere. */
  const go = (moved: boolean) => setNotice(moved ? null : FIRST);
  const newSession = (
    <button type="button" className={styles.add} onClick={() => go(startSession(campaign.id))}>
      New session
    </button>
  );

  return (
    <div className={styles.view}>
      <div className={styles.top}>
        <PageTitle>Sessions</PageTitle>
        {(all.length > 0 || desk.creating) && newSession}
      </div>
      {all.length > 0 && <SessionStrip sessions={all} currentId={current?.id ?? null} inDraft={(id) => summaryOf(id)?.status === "ready"} onOpen={(id) => go(openSession(campaign.id, id))} />}
      {notice && desk.draft && (
        <p className={styles.notice} role="status">
          {notice}
        </p>
      )}
      {orphan && (
        <p className={styles.notice} role="status">
          This session was deleted. Create it again to keep what you wrote.
        </p>
      )}
      {current || desk.creating || orphan ? (
        <SessionPage
          key={desk.creating || orphan ? "new" : current!.id}
          isNew={desk.creating || orphan}
          shown={shown}
          dirty={desk.draft !== null}
          onWrite={(draft) => writeSession(campaign.id, desk.creating || orphan ? null : current!.id, draft)}
          onSave={() => save(orphan)}
          onDiscard={() => discardWriting(campaign.id)}
          onDelete={() => remove(current!.id)}
          summary={desk.creating || orphan ? undefined : summaryOf(current?.id)}
          onSummarise={() => void draftSummary(campaign.id, current!.id)}
          onSaveSummary={(text) => saveSummary(current!.id, text)}
          onDropSummary={() => dropSummary(campaign.id, current!.id)}
        />
      ) : (
        <div className={styles.empty}>
          <p>No sessions yet. Write down what happened after each game, or tell Quillbert how it went and it drafts the log. Saved logs are something Quillbert can cite.</p>
          {newSession}
        </div>
      )}
    </div>
  );
}
