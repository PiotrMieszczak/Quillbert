import { useState } from "react";
import { PlaceLink } from "../../../lib/PlaceLink";
import { useCrucible } from "../model/store";
import { POSTURE_LABEL, headcount, type Encounter } from "../model/types";
import styles from "./Crucible.module.css";

/** Saved encounters. Delete asks once, on the row itself. No Open where the campaign's system has
 *  no rules pack, and no posture where its rules have none. */
export function EncounterList({ encounters, canOpen, onDelete }: { encounters: Encounter[]; canOpen: boolean; onDelete: (encounter: Encounter) => Promise<void> }) {
  const rules = useCrucible((state) => state.rules);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!encounters.length && !canOpen) return null;
  if (!encounters.length) return <p className={styles.empty}>No saved encounters yet. Start one with New encounter, or ask Quillbert to set one up.</p>;
  return (
    <>
      <div className={styles.list}>
        {encounters.map((e) => (
          <div key={e.id} className={styles.listRow}>
            <div className={styles.rowText}>
              <h2 className={styles.listName}>{e.name}</h2>
              <span className={styles.meta}>
                {headcount(e.combatants, "party")} in the party vs {headcount(e.combatants, "foes")} foes{rules === "traveller" ? "" : ` · ${POSTURE_LABEL[e.posture]}`}
              </span>
            </div>
            {confirming === e.id ? (
              <div className={styles.actions}>
                <span className={styles.meta}>Delete {e.name}?</span>
                <button
                  type="button"
                  className={styles.danger}
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    setError(null);
                    try {
                      await onDelete(e);
                      setConfirming(null);
                    } catch (failure) {
                      setError(failure instanceof Error ? failure.message : "Couldn’t delete it.");
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  Delete
                </button>
                <button type="button" className={styles.button} onClick={() => setConfirming(null)}>
                  Keep
                </button>
              </div>
            ) : (
              <div className={styles.actions}>
                {canOpen && (
                  <PlaceLink to={`crucible/${e.id}`} className={styles.button} aria-label={`Open ${e.name}`}>
                    Open
                  </PlaceLink>
                )}
                <button type="button" className={styles.link} onClick={() => setConfirming(e.id)} aria-label={`Delete ${e.name}`}>
                  Delete
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
      {error && <p className={styles.error}>{error}</p>}
    </>
  );
}
