import { DRAFT_FIELD_LABELS, type AssistantDraft, type DraftField } from "../../model/assistantDraft";
import { statLines } from "../../model/statLines";
import type { Sheet } from "../../model/types";
import styles from "./DraftCard.module.css";

/** The order fields read in. */
const ORDER: DraftField[] = ["name", "role", "relationship", "species", "location", "disposition", "appearance", "voice", "bio", "quote", "playerName", "class", "race", "background", "stats"];

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Each field Quillbert filled, with its value and where it came from: the source's name, page and
 *  heading, or an Idea mark when it is not from the GM's material (ADR-0026, ADR-0037). */
export function DraftFields(props: { drafted: AssistantDraft; sheet?: Sheet | null; skip?: DraftField[] }) {
  const { drafted, sheet, skip = [] } = props;
  const { draft, sources } = drafted;
  const shown = ORDER.filter((field) => field in sources && !skip.includes(field));
  return (
    <dl className={styles.fields}>
      {shown.map((field) => {
        const names = sources[field] ?? [];
        return (
          <div key={field} className={styles.field}>
            <dt>{DRAFT_FIELD_LABELS[field]}</dt>
            <dd>
              {field === "stats" ? (
                statLines(draft.stats, sheet).map((line) => (
                  <p key={line.label} className={styles.stat}>
                    <span className={styles.statLabel}>{line.label}</span> {line.text}
                  </p>
                ))
              ) : field === "relationship" ? (
                <p>{capital(draft.relationship)}</p>
              ) : field === "quote" ? (
                <p className={styles.quote}>“{draft.quote}”</p>
              ) : field in draft.profile ? (
                <p>{draft.profile[field as keyof typeof draft.profile]}</p>
              ) : (
                <p>{draft[field as "name" | "role" | "species" | "location" | "disposition" | "appearance" | "voice" | "bio"]}</p>
              )}
              <p className={names.length ? styles.from : styles.idea}>
                {names.length ? `From ${names.join(" · ")}` : "✦ Idea, not from your material"}
              </p>
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
