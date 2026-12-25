import { STATUS_LABEL, type Quest } from "../model/types";
import { QuestTile, StepButton, StepMarks } from "./QuestBits";
import styles from "./Quests.module.css";

type QuestListProps = {
  quests: Quest[];
  /** Every quest, so a subquest names a parent shown on another tab. */
  all: Quest[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onStep: (quest: Quest) => void;
  busyId: string | null;
};

/** The open tab's quests, beside the selected one (layout C, docs/design/overview.md). */
export function QuestList({ quests, all, selectedId, onSelect, onStep, busyId }: QuestListProps) {
  const titleOf = (id: string | null) => all.find((quest) => quest.id === id)?.title;
  return (
    <ul className={styles.list} aria-label="Quests">
      {quests.map((quest) => {
        const parent = titleOf(quest.parentId);
        return (
          <li key={quest.id} className={quest.id === selectedId ? styles.itemOn : styles.item}>
            <button type="button" className={styles.pick} onClick={() => onSelect(quest.id)} aria-current={quest.id === selectedId}>
              <QuestTile quest={quest} />
              <span className={styles.itemText}>
                <span className={styles.itemTitle}>{quest.title}</span>
                {parent && <span className={styles.subquest}>Subquest of {parent}</span>}
                {quest.summary && <span className={styles.itemSummary}>{quest.summary}</span>}
                <StepMarks quest={quest} />
              </span>
              <span className={styles.srOnly}>{STATUS_LABEL[quest.status]}</span>
            </button>
            <StepButton quest={quest} onStep={() => onStep(quest)} busy={busyId === quest.id} />
          </li>
        );
      })}
    </ul>
  );
}
