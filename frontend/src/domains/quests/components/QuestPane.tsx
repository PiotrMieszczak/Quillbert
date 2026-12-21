import { useId, useState } from "react";
import { errorMessage } from "../model/errorMessage";
import { canReactivate, descendantsOf, MAX_STEPS, QUEST_STATUSES, STATUS_LABEL, STATUS_TONE, type Quest, type QuestDraft, type QuestStatus } from "../model/types";
import { QuestTile, StepMarks } from "./QuestBits";
import styles from "./Quests.module.css";

export type Person = { id: string; name: string };
/** A place a quest can happen in (#250), named with where it sits. */
export type Place = { id: string; name: string };

type QuestPaneProps = {
  /** The saved quest, or null for a new one started from `start`. */
  quest: Quest | null;
  start: QuestDraft;
  all: Quest[];
  people: Person[];
  places: Place[];
  /** Saves the whole page: creates when the quest is new. Resolves to the saved quest. */
  onSave: (draft: QuestDraft) => Promise<Quest>;
  /** One change from the controls row, saved at once (status, +1 or −1 step). */
  onQuick: (changes: Partial<Pick<Quest, "status" | "stepsDone">>) => Promise<unknown>;
  onDelete: () => Promise<unknown>;
  /** A new quest was created, or the GM backed out of one. */
  onDone: (savedId: string | null) => void;
  onOpen: (id: string) => void;
  onAddSubquest: (parentId: string) => void;
  /** Reported so the list can refuse to switch away from unsaved work. */
  onDirty: (dirty: boolean) => void;
  /** On a phone the pane fills the view; this goes back to the list. */
  onBack: () => void;
};

/** One quest, open beside the log and edited in place like the NPC page. Status and steps save
 *  as soon as they change, for use at the table; the writing saves with Save changes. */
export function QuestPane(props: QuestPaneProps) {
  const { quest, start, all, people, places, onSave, onQuick, onDelete, onDone, onOpen, onAddSubquest, onDirty, onBack } = props;
  const isNew = quest === null;
  const [draft, setDraftState] = useState<QuestDraft | null>(isNew ? start : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState<"closed" | "open" | "confirm">("closed");
  const ids = { title: useId(), status: useId(), summary: useId(), known: useId(), giver: useId(), where: useId(), parent: useId(), reward: useId(), steps: useId(), notes: useId() };

  const saved: QuestDraft | null = quest && { ...quest };
  const shown = (draft ?? saved)!;
  const setDraft = (next: QuestDraft | null) => {
    setDraftState(next);
    onDirty(next !== null);
  };
  const set = <K extends keyof QuestDraft>(key: K, value: QuestDraft[K]) => setDraft({ ...shown, [key]: value });

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      return true;
    } catch (failure) {
      setError(errorMessage(failure));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const quick = (changes: Partial<Pick<Quest, "status" | "stepsDone">>) => {
    if (isNew) return set("status", changes.status ?? shown.status);
    // Typed work stays: the quick change joins it, and Save keeps both.
    if (draft) setDraftState({ ...draft, ...changes });
    void run(() => onQuick(changes));
  };

  const save = () =>
    void run(async () => {
      const result = await onSave(shown);
      setDraft(null);
      if (isNew) onDone(result.id);
    });

  const parentChoices = all.filter((other) => other.id !== quest?.id && !(quest && descendantsOf(all, quest.id).has(other.id)));
  const parent = all.find((other) => other.id === shown.parentId);
  const kids = quest ? all.filter((other) => other.parentId === quest.id) : [];

  return (
    <section className={styles.pane} aria-label={isNew ? "New quest" : shown.title}>
      <button type="button" className={styles.back} onClick={onBack}>
        ← Quest Log
      </button>
      <div className={styles.head}>
        <QuestTile quest={shown} size="large" />
        <div className={styles.headText}>
          <label className={styles.srOnly} htmlFor={ids.title}>
            Title
          </label>
          <textarea
            id={ids.title}
            className={styles.titleField}
            rows={1}
            value={shown.title}
            maxLength={120}
            placeholder="Name this quest"
            onChange={(event) => set("title", event.target.value.replace(/\n/g, " "))}
          />
          {parent && (
            <button type="button" className={styles.subquestLink} onClick={() => onOpen(parent.id)}>
              Subquest of {parent.title}
            </button>
          )}
          <div className={styles.controls}>
            <label className={styles.inline} htmlFor={ids.status}>
              Status
            </label>
            <select id={ids.status} className={styles.select} value={shown.status} disabled={busy} onChange={(event) => quick({ status: event.target.value as QuestStatus })}>
              {QUEST_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {STATUS_LABEL[status]}
                </option>
              ))}
            </select>
            <StepMarks quest={shown} />
            {!isNew && shown.stepsTotal > 0 && (
              <>
                <button type="button" className={styles.step} disabled={busy || shown.stepsDone === 0} onClick={() => quick({ stepsDone: shown.stepsDone - 1 })} aria-label="Take back a step" title="−1 step">
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden>
                    <path d="M3 8h10" strokeLinecap="round" />
                  </svg>
                </button>
                <button
                  type="button"
                  className={styles.step}
                  disabled={busy || shown.stepsDone >= shown.stepsTotal}
                  onClick={() => quick({ stepsDone: shown.stepsDone + 1 })}
                  aria-label="Add a step"
                  title="+1 step"
                >
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden>
                    <path d="M8 3v10M3 8h10" strokeLinecap="round" />
                  </svg>
                </button>
              </>
            )}
            {!isNew && canReactivate(shown.status) && (
              <button type="button" className={styles.quiet} disabled={busy} onClick={() => quick({ status: "inprogress" })}>
                Reactivate
              </button>
            )}
          </div>
        </div>
        {!isNew && (
          <div className={styles.menuWrap}>
            <button type="button" className={styles.more} aria-label="More" aria-expanded={menu !== "closed"} onClick={() => setMenu(menu === "closed" ? "open" : "closed")}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                <circle cx="5" cy="12" r="1.6" />
                <circle cx="12" cy="12" r="1.6" />
                <circle cx="19" cy="12" r="1.6" />
              </svg>
            </button>
            {menu === "open" && (
              <div className={styles.menu}>
                <button type="button" className={styles.danger} onClick={() => setMenu("confirm")}>
                  Delete quest
                </button>
              </div>
            )}
            {menu === "confirm" && (
              <div className={styles.menu} role="group" aria-label="Delete this quest?">
                <p className={styles.confirm}>{kids.length ? "Delete it? Its subquests move up a level." : "Delete this quest?"}</p>
                <div className={styles.actions}>
                  <button type="button" className={styles.quiet} onClick={() => setMenu("closed")}>
                    Keep
                  </button>
                  <button type="button" className={styles.dangerSolid} disabled={busy} onClick={() => void run(onDelete)}>
                    Delete
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <div className={styles.body}>
        <div className={styles.main}>
          <div className={styles.field}>
            <label className={styles.label} htmlFor={ids.summary}>
              Summary
            </label>
            <textarea id={ids.summary} className={styles.input} rows={1} maxLength={2000} value={shown.summary} placeholder="One line for the list" onChange={(event) => set("summary", event.target.value)} />
          </div>
          <div className={styles.field}>
            <label className={styles.label} htmlFor={ids.known}>
              What the party knows
            </label>
            <textarea id={ids.known} className={styles.prose} rows={3} maxLength={20000} value={shown.description} placeholder="What they have been told, seen or found" onChange={(event) => set("description", event.target.value)} />
          </div>
          <div className={styles.facts}>
            <label className={styles.label} htmlFor={ids.giver}>
              Given by
            </label>
            <select id={ids.giver} className={styles.select} value={shown.giverId ?? ""} onChange={(event) => set("giverId", event.target.value || null)}>
              <option value="">No one</option>
              {people.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name}
                </option>
              ))}
            </select>
            <label className={styles.label} htmlFor={ids.where}>
              Where
            </label>
            <select id={ids.where} className={styles.select} value={shown.regionId ?? ""} onChange={(event) => set("regionId", event.target.value || null)}>
              <option value="">No place</option>
              {places.map((place) => (
                <option key={place.id} value={place.id}>
                  {place.name}
                </option>
              ))}
            </select>
            <label className={styles.label} htmlFor={ids.parent}>
              Subquest of
            </label>
            <select id={ids.parent} className={styles.select} value={shown.parentId ?? ""} onChange={(event) => set("parentId", event.target.value || null)}>
              <option value="">None (a main quest)</option>
              {parentChoices.map((other) => (
                <option key={other.id} value={other.id}>
                  {other.title}
                </option>
              ))}
            </select>
            <label className={styles.label} htmlFor={ids.reward}>
              Reward
            </label>
            <input id={ids.reward} className={styles.input} maxLength={2000} value={shown.reward} placeholder="—" onChange={(event) => set("reward", event.target.value)} />
            <label className={styles.label} htmlFor={ids.steps}>
              Steps
            </label>
            <input
              id={ids.steps}
              className={styles.number}
              type="number"
              inputMode="numeric"
              min={0}
              max={MAX_STEPS}
              value={shown.stepsTotal}
              onChange={(event) => {
                const total = Math.max(0, Math.min(MAX_STEPS, Math.trunc(Number(event.target.value) || 0)));
                // Clamped on blur, not per keystroke: typing "15" passes through "1".
                setDraft({ ...shown, stepsTotal: total });
              }}
              onBlur={() => {
                if (shown.stepsDone > shown.stepsTotal) setDraft({ ...shown, stepsDone: shown.stepsTotal });
              }}
            />
          </div>
          {!isNew && (
            <div className={styles.field}>
              <div className={styles.subHead}>
                <span className={styles.label}>Subquests</span>
                <button type="button" className={styles.quiet} onClick={() => onAddSubquest(quest.id)}>
                  + Add subquest
                </button>
              </div>
              {kids.length === 0 ? (
                <p className={styles.untracked}>None yet.</p>
              ) : (
                <ul className={styles.kids} aria-label="Subquests">
                  {kids.map((kid) => (
                    <li key={kid.id}>
                      <button type="button" className={styles.kid} onClick={() => onOpen(kid.id)}>
                        <QuestTile quest={kid} />
                        <span className={styles.itemTitle}>{kid.title}</span>
                        <span className={styles.pill} style={{ color: STATUS_TONE[kid.status] }}>
                          {STATUS_LABEL[kid.status]}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
        <section className={styles.secret} aria-labelledby={ids.notes}>
          <h3 id={ids.notes} className={styles.secretTitle}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
              <rect x="5" y="11" width="14" height="9" rx="2" />
              <path d="M8 11V8a4 4 0 0 1 8 0v3" strokeLinecap="round" />
            </svg>
            GM secret
            <span className={styles.secretNote}>Only you see this</span>
          </h3>
          <textarea
            className={styles.secretText}
            rows={4}
            maxLength={20000}
            aria-labelledby={ids.notes}
            value={shown.notes}
            placeholder="What is really going on"
            onChange={(event) => set("notes", event.target.value)}
          />
        </section>
      </div>

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {(draft || isNew) && (
        <div className={styles.bar}>
          <button
            type="button"
            className={styles.quiet}
            disabled={busy}
            onClick={() => {
              setError(null);
              if (isNew) onDone(null);
              else setDraft(null);
            }}
          >
            {isNew ? "Cancel" : "Discard"}
          </button>
          <button type="button" className={styles.save} disabled={busy || shown.title.trim() === ""} onClick={save}>
            {isNew ? "Create quest" : "Save changes"}
          </button>
        </div>
      )}
    </section>
  );
}
