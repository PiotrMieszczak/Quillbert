import { canStep, glyphOf, STATUS_TONE, type Quest } from "../model/types";
import styles from "./Quests.module.css";

/** The gradient tile: status colour, title letter, a person mark when someone gave the quest. */
export function QuestTile({ quest, size = "small" }: { quest: Pick<Quest, "title" | "status" | "giverId">; size?: "small" | "large" }) {
  const tone = STATUS_TONE[quest.status];
  return (
    <span className={size === "large" ? styles.tileLarge : styles.tile} style={{ background: `linear-gradient(135deg, ${tone}, color-mix(in srgb, ${tone} 33%, transparent))` }} aria-hidden>
      {glyphOf(quest.title)}
      {size === "large" && quest.giverId && (
        <span className={styles.person}>
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="8" r="4" />
            <path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" />
          </svg>
        </span>
      )}
    </span>
  );
}

/** Progress as one mark per step: done in gold, the next one outlined while under way. */
/** The most steps drawn one mark each. */
const MARKS_SHOWN = 16;

export function StepMarks({ quest }: { quest: Pick<Quest, "status" | "stepsDone" | "stepsTotal"> }) {
  if (quest.stepsTotal === 0) return <span className={styles.untracked}>Not tracked</span>;
  const label = `${quest.stepsDone} of ${quest.stepsTotal} steps`;
  // Past MARKS_SHOWN, one mark a step no longer fits a row: the marks become one track.
  if (quest.stepsTotal > MARKS_SHOWN) {
    return (
      <span className={styles.marks} role="img" aria-label={label}>
        <span className={styles.track}>
          <span className={styles.fill} style={{ width: `${(100 * quest.stepsDone) / quest.stepsTotal}%` }} />
        </span>
        <span className={styles.count} aria-hidden>
          {quest.stepsDone} / {quest.stepsTotal}
        </span>
      </span>
    );
  }
  return (
    <span className={styles.marks} role="img" aria-label={label}>
      {Array.from({ length: quest.stepsTotal }, (_, index) => (
        <span
          key={index}
          className={index < quest.stepsDone ? styles.done : index === quest.stepsDone && quest.status === "inprogress" ? styles.next : styles.mark}
        />
      ))}
      <span className={styles.count} aria-hidden>
        {quest.stepsDone} / {quest.stepsTotal}
      </span>
    </span>
  );
}

const Plus = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden>
    <path d="M8 3v10M3 8h10" strokeLinecap="round" />
  </svg>
);

/** The one-tap move mid-session: adds a step, shown only while a step can be added. */
export function StepButton({ quest, onStep, busy }: { quest: Quest; onStep: () => void; busy?: boolean }) {
  if (!canStep(quest)) return null;
  return (
    <button type="button" className={styles.step} onClick={onStep} disabled={busy} aria-label={`Add a step to ${quest.title}`} title="+1 step">
      <Plus />
    </button>
  );
}
