import { useQueryClient } from "@tanstack/react-query";
import { useState, type CSSProperties } from "react";
import { ApiError } from "../../../../lib/api";
import { RELATIONSHIP_TONE } from "../../../cast";
import { connectionsKey, createConnection, useConnections } from "../../api/connections";
import { useRecords } from "../../api/records";
import { dropConnectionDraft, useConnectionInbox } from "../../model/fromChat";
import { showRecord, UNSAVED } from "../../model/showRecord";
import { kindLabel, recordWord, refKey, type NamedRecord } from "../../model/types";
import styles from "./ConnectionDraftCard.module.css";

type ConnectionDraftCardProps = {
  campaignId: string;
  /** Where the draft came from: the reply and its tool call. */
  origin: string;
  onNavigate: (view: string) => void;
};

/** A connection Quillbert drafted, under its reply (ADR-0048). Nothing is saved until the GM
 *  presses Create; then the card shows the saved one. */
export function ConnectionDraftCard({ campaignId, origin, onNavigate }: ConnectionDraftCardProps) {
  const draft = useConnectionInbox((state) => state.drafts[origin]);
  const createdId = useConnectionInbox((state) => state.created[origin]);
  const connections = useConnections(campaignId).data;
  const saved = connections?.find((connection) => connection.id === createdId);
  const records = useRecords(campaignId);
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (saved) {
    // Past the lists' first page a name is not known; the card must still say it was saved.
    const [from, to] = [saved.source, saved.target].map((end): NamedRecord => records?.get(refKey(end)) ?? { ...end, name: `${recordWord(end)} not in the list` });
    const open = () => {
      const view = showRecord(from);
      setError(view ? null : UNSAVED);
      if (view) onNavigate(view);
    };
    return (
      <article className={styles.card} aria-label={`Connected ${from.name} and ${to.name}`}>
        <Pair from={from} to={to} tone={RELATIONSHIP_TONE[saved.kind]} />
        <p className={styles.how}>{[kindLabel(saved.kind), saved.label].filter(Boolean).join(" · ")}</p>
        <p className={styles.state}>Saved</p>
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        <div className={styles.actions}>
          <button type="button" className={styles.secondary} onClick={open}>
            Open {from.name}
          </button>
        </div>
      </article>
    );
  }
  if (!draft || draft.campaignId !== campaignId) return null;

  const create = async () => {
    setSaving(true);
    setError(null);
    try {
      const made = await createConnection(campaignId, draft.from, draft.to, draft.kind, draft.label);
      await queryClient.invalidateQueries({ queryKey: connectionsKey(campaignId) });
      dropConnectionDraft(origin, made.id);
    } catch (failure) {
      setError(`Not connected. ${failure instanceof ApiError ? failure.message : "Check your connection and try again."}`);
    } finally {
      setSaving(false);
    }
  };
  return (
    <article className={styles.card} aria-label={`Draft connection of ${draft.from.name} and ${draft.to.name}`}>
      <Pair from={draft.from} to={draft.to} tone={RELATIONSHIP_TONE[draft.kind]} />
      <dl className={styles.fields}>
        <Field name="Kind" value={kindLabel(draft.kind)} sources={draft.sources.kind} />
        {draft.label && <Field name="In a few words" value={draft.label} sources={draft.sources.label} />}
      </dl>
      <p className={styles.state}>Not saved yet</p>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.actions}>
        {/* Waits for the list: one still loading would come back without the new connection. */}
        <button type="button" className={styles.primary} disabled={saving || !connections} onClick={() => void create()}>
          {saving ? "Creating…" : "Create connection"}
        </button>
        <button type="button" className={styles.secondary} disabled={saving} onClick={() => dropConnectionDraft(origin)}>
          Discard
        </button>
      </div>
    </article>
  );
}

/** The two records, joined by a line in the kind's colour. */
function Pair({ from, to, tone }: { from: NamedRecord; to: NamedRecord; tone: string }) {
  return (
    <h3 className={styles.pair} style={{ "--tone": tone } as CSSProperties}>
      {[from, to].map((record) => (
        <span key={refKey(record)} className={styles.end}>
          <span className={styles.name}>{record.name}</span> <span className={styles.type}>{recordWord(record)}</span>
        </span>
      ))}
    </h3>
  );
}

function Field({ name, value, sources }: { name: string; value: string; sources: string[] }) {
  return (
    <div className={styles.field}>
      <dt>{name}</dt>
      <dd>
        <p>{value}</p>
        <p className={sources.length ? styles.from : styles.idea}>{sources.length ? `From ${sources.join(" · ")}` : "✦ Idea, not from your material"}</p>
      </dd>
    </div>
  );
}
