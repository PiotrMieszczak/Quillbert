import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type CSSProperties } from "react";
import { charactersKey, saveCharacter } from "../../api/characters";
import { useSheet } from "../../api/sheets";
import { dropFromChat, offerDraft, recordCreated, useDraftInbox } from "../../model/assistantDraft";
import { RELATIONSHIP_TONE } from "../../model/types";
import { CreatedCard } from "../CreatedCard";
import { errorMessage } from "../RecordPage";
import { DraftFields } from "./DraftFields";
import styles from "./DraftCard.module.css";

type DraftCardProps = {
  campaignId: string;
  /** The campaign's system, for the sheet's stat labels; undefined while it loads. */
  systemId: string | undefined;
  /** Where the draft came from: the reply and its tool call (draftOrigin). */
  origin: string;
  /** Shows the form, where the opened draft is. */
  onShowForm: (isPlayer: boolean) => void;
  /** The GM follows a link out of the chat. */
  onLeave: () => void;
};

/** A character Quillbert drafted, shown under the reply that drafted it (ADR-0037, AG-UI
 *  generative UI). Every field shows its source or an Idea mark. Nothing is saved until the GM
 *  clicks Create, which is the ordinary create call (BND-007); "Edit on page" opens the full form.
 *  Once created, the card becomes the created-character card. */
export function DraftCard({ campaignId, systemId, origin, onShowForm, onLeave }: DraftCardProps) {
  const drafted = useDraftInbox((state) => state.chat[origin]);
  const created = useDraftInbox((state) => state.created[origin]);
  const sheet = useSheet(systemId).data;
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (created || !drafted || drafted.campaignId !== campaignId) {
    return <CreatedCard campaignId={campaignId} origin={origin} onLeave={onLeave} />;
  }
  const { draft, sources } = drafted;
  const kind = draft.isPlayer ? "player character" : "NPC";

  const create = async () => {
    setSaving(true);
    setError(null);
    try {
      const saved = await saveCharacter(campaignId, null, draft);
      await queryClient.invalidateQueries({ queryKey: charactersKey(campaignId) });
      recordCreated(origin, saved.id);
    } catch (failure) {
      setError(`${draft.name} was not created. ${errorMessage(failure)} You can fix it on the page.`);
    } finally {
      setSaving(false);
    }
  };
  useEffect(() => void create(), []);
  const edit = () => {
    if (!offerDraft(drafted, campaignId, origin)) {
      setError("Save or discard the record you’re editing first.");
      return;
    }
    onShowForm(draft.isPlayer);
  };

  return (
    <article
      className={styles.card}
      style={{ "--tone": RELATIONSHIP_TONE[draft.relationship] } as CSSProperties}
      aria-label={`Draft of ${draft.name}`}
    >
      <p className={styles.kicker}>Draft {kind} · not saved</p>
      <div className={styles.head}>
        <div className={styles.portrait} aria-hidden>
          {draft.name.charAt(0)}
        </div>
        <div className={styles.titles}>
          <h3 className={styles.name}>{draft.name}</h3>
          <p className={sources.name?.length ? styles.from : styles.idea}>
            {sources.name?.length ? `Name from ${sources.name.join(" · ")}` : "✦ Name is an idea"}
          </p>
        </div>
      </div>
      <DraftFields drafted={drafted} sheet={sheet} skip={["name"]} />
      {drafted.portrait && (
        <p className={styles.note}>
          You asked for a portrait. It is generated here once {draft.name} is created, from the saved fields.
        </p>
      )}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.actions}>
        <button type="button" className={styles.primary} onClick={() => void create()} disabled={saving}>
          {saving ? "Creating…" : `Create ${draft.name}`}
        </button>
        <button type="button" className={styles.secondary} onClick={edit} disabled={saving}>
          Edit on page
        </button>
        <button type="button" className={styles.secondary} onClick={() => dropFromChat(origin)} disabled={saving}>
          Discard
        </button>
      </div>
    </article>
  );
}
