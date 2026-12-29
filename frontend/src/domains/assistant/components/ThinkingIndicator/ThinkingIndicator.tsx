import styles from "./ThinkingIndicator.module.css";

type ThinkingIndicatorProps = {
  /** The search step's label once the retrieval event has arrived. */
  searched?: string;
  /** The drafts being written, once the reply has started a character tool call. */
  drafting?: string[];
  /** The two step labels, for a talk: "Reading Vespera's record", "Vespera is answering". */
  labels?: { searching: string; writing: string };
};

/** Shown until the first words of a reply arrive. Its steps follow the run's real events, never a script. */
export function ThinkingIndicator({ searched, drafting = [], labels }: ThinkingIndicatorProps) {
  const steps = searched
    ? [{ label: searched, done: true }, ...(drafting.length ? draftSteps(drafting) : [{ label: labels?.writing ?? "Writing the answer", done: false }])]
    : [{ label: labels?.searching ?? "Searching your documents", done: false }];

  const done = steps.filter((step) => step.done);
  const current = steps.find((step) => !step.done);

  // One quiet status line (#227): finished steps above in muted text with a still check, then a
  // still mark beside the current step. The label's shimmer is the only thing that loops.
  return (
    <div className={styles.thinking} role="status" aria-live="polite">
      {done.length > 0 && (
        <ul className={styles.steps}>
          {done.map((step) => (
            <li key={step.label} className={styles.done}>
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden>
                <path className={styles.check} d="M2.5 7.2l3 3L11.5 4" />
              </svg>
              {step.label}
            </li>
          ))}
        </ul>
      )}
      {current && (
        <div className={styles.current}>
          <img className={styles.mark} src="/quillbert-mark.svg" alt="" />
          <span className={styles.label}>{current.label}</span>
        </div>
      )}
    </div>
  );
}

/** "Drafted Yae", then "Drafting Eihei…": every draft before the last has finished streaming. */
function draftSteps(drafting: string[]) {
  return drafting.map((name, index) =>
    index < drafting.length - 1 ? { label: `Drafted ${name}`, done: true } : { label: `Drafting ${name}…`, done: false },
  );
}
