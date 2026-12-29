import { useId, useState, type ReactNode } from "react";
import { Combobox } from "../../../ui/components";
import { errorMessage } from "../model/errorMessage";
import { childrenOf, descendantsOf, KIND_LABEL, notableUnder, REGION_KINDS, toDraft, type Region, type RegionDraft, type RegionKind } from "../model/types";
import { RegionTile, Star } from "./RegionBits";
import styles from "./Regions.module.css";

type RegionPageProps = {
  /** Beside a saved record: how it is connected to others (ADR-0048). */
  connections?: ReactNode;
  /** The saved place, or null for a new one started from `start`. */
  region: Region | null;
  start: RegionDraft;
  all: Region[];
  /** Saves the whole page: creates when the place is new. Resolves to the saved place. */
  onSave: (draft: RegionDraft) => Promise<Region>;
  onDelete: () => Promise<unknown>;
  /** A new place was created, or the GM backed out of one. */
  onDone: (savedId: string | null) => void;
  onOpen: (id: string) => void;
  onAddInside: (parent: Region) => void;
  /** Reported so the tree can refuse to switch away from unsaved work. */
  onDirty: (dirty: boolean) => void;
};

/** One place's page, the hub of layout B (docs/design/overview.md §4): edited in place like
 *  the NPC page, with the notable places under it one tap away. Everything saves with Save. */
export function RegionPage(props: RegionPageProps) {
  const { region, start, all, onSave, onDelete, onDone, onOpen, onAddInside, onDirty, connections } = props;
  const isNew = region === null;
  const [draft, setDraftState] = useState<RegionDraft | null>(isNew ? start : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState<"closed" | "open" | "confirm">("closed");
  const ids = { name: useId(), kind: useId(), parent: useId(), summary: useId(), sees: useId(), aloud: useId(), tags: useId(), notes: useId(), notable: useId() };

  const shown = draft ?? toDraft(region!);
  const setDraft = (next: RegionDraft | null) => {
    setDraftState(next);
    onDirty(next !== null);
  };
  const set = <K extends keyof RegionDraft>(key: K, value: RegionDraft[K]) => setDraft({ ...shown, [key]: value });

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  const save = () =>
    void run(async () => {
      const result = await onSave(shown);
      setDraft(null);
      if (isNew) onDone(result.id);
    });

  const below = region ? new Set(descendantsOf(all, region.id).map((other) => other.id)) : new Set<string>();
  const parentChoices = all.filter((other) => other.id !== region?.id && !below.has(other.id));
  const parent = all.find((other) => other.id === shown.parentId);
  const kids = region ? childrenOf(all, region.id) : [];
  const notable = region ? notableUnder(all, region.id) : [];
  const heading = shown.name.trim() || "New place";

  return (
    <section className={styles.page} aria-label={isNew ? "New place" : heading}>
      <div className={styles.head}>
        <RegionTile kind={shown.kind} size="large" />
        <div className={styles.headText}>
          <label className={styles.srOnly} htmlFor={ids.name}>
            Name
          </label>
          <textarea
            id={ids.name}
            className={styles.nameField}
            rows={1}
            value={shown.name}
            maxLength={120}
            placeholder="Name this place"
            onChange={(event) => set("name", event.target.value.replace(/\n/g, " "))}
          />
          <div className={styles.controls}>
            <label className={styles.srOnly} htmlFor={ids.kind}>
              Kind
            </label>
            <select id={ids.kind} className={styles.select} value={shown.kind} onChange={(event) => set("kind", event.target.value as RegionKind)}>
              {REGION_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {KIND_LABEL[kind]}
                </option>
              ))}
            </select>
            <button type="button" className={shown.isNotable ? styles.notableOn : styles.notable} aria-pressed={shown.isNotable} onClick={() => set("isNotable", !shown.isNotable)}>
              <Star />
              {shown.isNotable && parent ? `Notable in ${parent.name}` : "Notable"}
            </button>
            <span className={styles.pair}>
              <label className={styles.inline} htmlFor={ids.parent}>
                Inside
              </label>
              <Combobox id={ids.parent} className={styles.within} value={shown.parentId ?? ""} emptyLabel="Nowhere (top level)" options={parentChoices.map(({ id, name }) => ({ value: id, label: name }))} onChange={(id) => set("parentId", id || null)} />
            </span>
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
                  Delete place
                </button>
              </div>
            )}
            {menu === "confirm" && (
              <div className={styles.menu} role="group" aria-label="Delete this place?">
                <p className={styles.confirm}>{kids.length ? "Delete it? The places inside move up a level." : "Delete this place?"} Quests set here keep going, without a place.</p>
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

      {notable.length > 0 && (
        <section className={styles.notableHere} aria-labelledby={ids.notable}>
          <h3 id={ids.notable} className={styles.label}>
            Notable here
          </h3>
          <ul className={styles.strip}>
            {notable.map(({ region: place, within }) => (
              <li key={place.id}>
                <button type="button" className={styles.card} onClick={() => onOpen(place.id)}>
                  <span className={styles.cardTop}>
                    <RegionTile kind={place.kind} />
                    <span className={styles.cardName}>{place.name}</span>
                  </span>
                  <span className={styles.meta}>
                    {KIND_LABEL[place.kind]}
                    {within && ` · in ${within.name}`}
                  </span>
                  {place.summary && <span className={styles.cardSummary}>{place.summary}</span>}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className={styles.body}>
        <div className={styles.main}>
          <div className={styles.field}>
            <label className={styles.label} htmlFor={ids.summary}>
              Summary
            </label>
            <textarea id={ids.summary} className={styles.input} rows={1} maxLength={2000} value={shown.summary} placeholder="One line for the strip and the tree" onChange={(event) => set("summary", event.target.value)} />
          </div>
          <div className={styles.field}>
            <label className={styles.label} htmlFor={ids.sees}>
              What the party sees
            </label>
            <textarea id={ids.sees} className={styles.prose} rows={3} maxLength={20000} value={shown.description} placeholder="Sights, sounds, who is about" onChange={(event) => set("description", event.target.value)} />
          </div>
          <div className={styles.readAloud}>
            <label className={styles.readAloudTitle} htmlFor={ids.aloud}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM8 7h7" />
              </svg>
              Read aloud
            </label>
            <textarea
              id={ids.aloud}
              className={styles.readAloudText}
              rows={2}
              maxLength={20000}
              value={shown.readAloud}
              placeholder="The words you read out when the party arrives"
              onChange={(event) => set("readAloud", event.target.value)}
            />
          </div>
          {!isNew && (
            <div className={styles.field}>
              <div className={styles.subHead}>
                <span className={styles.label}>
                  In {region.name} <span className={styles.count}>· {kids.length}</span>
                </span>
                <button type="button" className={styles.quiet} onClick={() => onAddInside(region)}>
                  + Add a place
                </button>
              </div>
              {kids.length === 0 ? (
                <p className={styles.none}>Nothing inside yet.</p>
              ) : (
                <ul className={styles.kids} aria-label={`Places in ${region.name}`}>
                  {kids.map((kid) => {
                    const inside = childrenOf(all, kid.id).length;
                    return (
                      <li key={kid.id}>
                        <button type="button" className={styles.kid} onClick={() => onOpen(kid.id)}>
                          <RegionTile kind={kid.kind} />
                          <span className={styles.kidText}>
                            <span className={styles.cardName}>
                              {kid.name} {kid.isNotable && <Star label="Notable" />}
                            </span>
                            <span className={styles.meta}>
                              {KIND_LABEL[kid.kind]}
                              {inside > 0 && ` · ${inside} inside`}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
          <div className={styles.field}>
            <label className={styles.label} htmlFor={ids.tags}>
              Tags
            </label>
            <input id={ids.tags} className={styles.input} maxLength={800} value={shown.tags} placeholder="Comma-separated" onChange={(event) => set("tags", event.target.value)} />
          </div>
        </div>
        <div className={styles.side}>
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
              placeholder="What is really going on here"
              onChange={(event) => set("notes", event.target.value)}
            />
          </section>
          {connections}
        </div>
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
          <button type="button" className={styles.save} disabled={busy || shown.name.trim() === ""} onClick={save}>
            {isNew ? "Create place" : "Save changes"}
          </button>
        </div>
      )}
    </section>
  );
}
