import { useQueryClient } from "@tanstack/react-query";
import { useState, type CSSProperties } from "react";
import { PlaceLink } from "../../../../lib/PlaceLink";
import { questsKey, saveQuest, useQuests } from "../../api/quests";
import {
  QUEST_DRAFT_LABELS,
  dropQuestFromChat,
  offerQuestDraft,
  recordQuestCreated,
  resolveQuestDraft,
  useQuestInbox,
  type AssistantQuestDraft,
  type QuestDraftField,
} from "../../model/assistantDraft";
import { errorMessage } from "../../model/errorMessage";
import { STATUS_LABEL, STATUS_TONE } from "../../model/types";
import { QuestTile, StepMarks } from "../QuestBits";
import type { Person } from "../QuestPane";
import styles from "./QuestDraftCard.module.css";

/** The order fields read in; the title is the card's heading. */
const ORDER: QuestDraftField[] = ["status", "parentTitle", "giverName", "summary", "description", "reward", "stepsTotal"];

type QuestDraftCardProps = {
  campaignId: string;
  /** Where the draft came from: the reply and its tool call. */
  origin: string;
  /** The campaign's characters, which a draft's giver is matched to. */
  people: Person[];
  /** Shows the form, where the opened draft is. */
  onShowForm: () => void;
  /** The GM follows a link out of the chat. */
  onLeave: () => void;
};

/** A quest Quillbert drafted, under the reply that drafted it (ADR-0037, AG-UI generative UI).
 *  Every field shows its source or an Idea mark. Nothing is saved until the GM clicks Create,
 *  the ordinary create call (BND-007); "Edit on page" opens the Quest Log's create state. Once
 *  created, the card shows the saved quest. */
export function QuestDraftCard({ campaignId, origin, people, onShowForm, onLeave }: QuestDraftCardProps) {
  const drafted = useQuestInbox((state) => state.chat[origin]);
  const createdId = useQuestInbox((state) => state.created[origin]);
  const quests = useQuests(campaignId).data ?? [];
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (createdId || !drafted || drafted.campaignId !== campaignId) {
    const quest = quests.find((candidate) => candidate.id === createdId);
    if (!quest) return null;
    return (
      <article className={styles.card} style={{ "--tone": STATUS_TONE[quest.status] } as CSSProperties} aria-label={`Created ${quest.title}`}>
        <p className={styles.kicker}>✓ Created quest</p>
        <div className={styles.head}>
          <QuestTile quest={quest} size="large" />
          <div className={styles.titles}>
            <h3 className={styles.name}>{quest.title}</h3>
            <p className={styles.from}>{STATUS_LABEL[quest.status]}</p>
          </div>
        </div>
        {quest.summary && <p className={styles.summary}>{quest.summary}</p>}
        <div className={styles.actions}>
          <PlaceLink to={`quests/${quest.id}`} className={styles.secondary} onClick={onLeave}>
            Open {quest.title}
          </PlaceLink>
        </div>
      </article>
    );
  }

  const { draft, parentMissing, giverMissing } = resolveQuestDraft(drafted, quests, people);
  const create = async () => {
    setSaving(true);
    setError(null);
    try {
      const saved = await saveQuest(campaignId, null, draft);
      await queryClient.invalidateQueries({ queryKey: questsKey(campaignId) });
      recordQuestCreated(origin, saved.id);
    } catch (failure) {
      setError(`${draft.title} was not created. ${errorMessage(failure)} You can fix it on the page.`);
    } finally {
      setSaving(false);
    }
  };
  const edit = () => {
    if (!offerQuestDraft(draft, campaignId, origin)) {
      setError("Save or discard the quest you’re writing first.");
      return;
    }
    onShowForm();
  };
  const titleSources = drafted.sources.title ?? [];

  return (
    <article className={styles.card} style={{ "--tone": STATUS_TONE[draft.status] } as CSSProperties} aria-label={`Draft of ${draft.title}`}>
      <p className={styles.kicker}>Draft {draft.parentId ? "subquest" : "quest"} · not saved</p>
      <div className={styles.head}>
        <QuestTile quest={draft} size="large" />
        <div className={styles.titles}>
          <h3 className={styles.name}>{draft.title}</h3>
          <p className={titleSources.length ? styles.from : styles.idea}>{titleSources.length ? `Title from ${titleSources.join(" · ")}` : "✦ Title is an idea"}</p>
        </div>
      </div>
      <DraftFields drafted={drafted} />
      {parentMissing && <p className={styles.note}>No quest in your log is called “{parentMissing}”, so this is created as a quest of its own.</p>}
      {giverMissing && <p className={styles.note}>{giverMissing} isn’t in your cast, so no giver is set. Add them, then set the giver on the page.</p>}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.actions}>
        <button type="button" className={styles.primary} onClick={() => void create()} disabled={saving}>
          {saving ? "Creating…" : `Create ${draft.title}`}
        </button>
        <button type="button" className={styles.secondary} onClick={edit} disabled={saving}>
          Edit on page
        </button>
        <button type="button" className={styles.secondary} onClick={() => dropQuestFromChat(origin)} disabled={saving}>
          Discard
        </button>
      </div>
    </article>
  );
}

/** Each field Quillbert filled, with its value and where it came from, or an Idea mark when it is
 *  not from the GM's material (ADR-0026, ADR-0037). */
function DraftFields({ drafted }: { drafted: AssistantQuestDraft }) {
  const shown = ORDER.filter((field) => field in drafted.sources);
  return (
    <dl className={styles.fields}>
      {shown.map((field) => {
        const names = drafted.sources[field] ?? [];
        return (
          <div key={field} className={styles.field}>
            <dt>{QUEST_DRAFT_LABELS[field]}</dt>
            <dd>
              {field === "status" ? (
                <p>{STATUS_LABEL[drafted.quest.status]}</p>
              ) : field === "stepsTotal" ? (
                <p>
                  <StepMarks quest={{ status: drafted.quest.status, stepsDone: 0, stepsTotal: drafted.quest.stepsTotal }} />
                </p>
              ) : field === "parentTitle" || field === "giverName" ? (
                <p>{drafted[field]}</p>
              ) : (
                <p>{drafted.quest[field as "summary" | "description" | "reward"]}</p>
              )}
              <p className={names.length ? styles.from : styles.idea}>{names.length ? `From ${names.join(" · ")}` : "✦ Idea, not from your material"}</p>
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
