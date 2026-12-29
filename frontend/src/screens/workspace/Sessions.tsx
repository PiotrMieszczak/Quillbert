import { useState } from "react";
import {
  SessionPage,
  SessionStrip,
  discardWriting,
  deskOf,
  draftSummary,
  dropSummary,
  emptySession,
  errorMessage,
  openSession,
  sessionPlace,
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
import { useStorePlace } from "../../lib/place";
import { PlaceLink } from "../../lib/PlaceLink";
import { useScreenView } from "../../lib/screenView";
import { PageTitle } from "../../ui/components";
import { Missing } from "./Missing";
import type { PageProps } from "./page";
import styles from "./Sessions.module.css";

const FIRST = "Save or discard this session first.";

/** Sessions, layout A (docs/design/overview.md §4): every session along the top as date tiles,
 *  the open one below with its log beside its summary. */
export function Sessions({ campaign, record }: PageProps) {
  const sessions = useSessions(campaign.id);
  const desk = useDesk(campaign.id);
  const save = useSaveSession(campaign.id);
  const saveSummary = useSaveSummary(campaign.id);
  const summaryOf = useSummaries(campaign.id);
  const remove = useDeleteSession(campaign.id);
  const [notice, setNotice] = useState<string | null>(null);

  // The desk keeps unsaved writing while the GM is elsewhere, so the address follows the desk: with
  // writing open, any other session's address leads back to it.
  useStorePlace({
    here: record ? `sessions/${record}` : "sessions",
    arrive: () => {
      const { creating, draft, openId } = deskOf(campaign.id);
      if (record === "new" ? creating : !creating && openId === record) return true;
      const moved = record === "new" ? startSession(campaign.id) : openSession(campaign.id, record);
      setNotice(moved || draft === null || record === null ? null : FIRST);
      return true;
    },
    now: () => sessionPlace(campaign.id),
    // From one session to another is a step to go back from; a save or a delete is not.
    replace: (from, to) => from.endsWith("/new") || !from.includes("/") || !to.includes("/"),
  });

  const all = sessions.data ?? [];
  const current = desk.creating ? null : (all.find((session) => session.id === desk.openId) ?? (desk.openId === null ? all[0] : undefined) ?? null);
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

  if (record && record !== "new" && desk.openId === record && !current && !orphan && !desk.creating) return <Missing what="session" list="sessions" label="Sessions" />;

  const newSession = (
    <PlaceLink to="sessions/new" className={styles.add}>
      New session
    </PlaceLink>
  );

  return (
    <div className={styles.view}>
      <div className={styles.top}>
        <PageTitle>Sessions</PageTitle>
        {(all.length > 0 || desk.creating) && newSession}
      </div>
      {all.length > 0 && <SessionStrip sessions={all} currentId={current?.id ?? null} inDraft={(id) => summaryOf(id)?.status === "ready"} />}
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
