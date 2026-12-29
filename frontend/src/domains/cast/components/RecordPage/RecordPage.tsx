import { useEffect, useId, useRef, useState, type ChangeEvent, type CSSProperties, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { useGoTo } from "../../../../lib/place";
import { PlaceLink } from "../../../../lib/PlaceLink";
import { RELATIONSHIP_TONE, RELATIONSHIPS, type Relationship } from "../../model/types";
import { useDraftInbox } from "../../model/assistantDraft";
import { PortraitViewer } from "../PortraitViewer";
import styles from "./RecordPage.module.css";

type FieldProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  maxLength?: number;
  placeholder?: string;
};

/** One short value: the label above a line that is typed over in place. */
export function Row({ label, value, onChange, maxLength = 120, placeholder = "—" }: FieldProps) {
  return (
    <label className={styles.row}>
      <span className={styles.label}>{label}</span>
      {/* A textarea so a long value wraps instead of being cut off. */}
      <textarea
        className={styles.quiet}
        rows={1}
        value={value}
        maxLength={maxLength}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value.replace(/\n/g, " "))}
      />
    </label>
  );
}

/** A whole number under its label, or null when left empty. */
export function NumberRow(props: { label: string; value: number | null; onChange: (value: number | null) => void; min: number; max: number }) {
  const { label, value, onChange, min, max } = props;
  return (
    <label className={styles.row}>
      <span className={styles.label}>{label}</span>
      <input
        className={styles.quiet}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        step={1}
        value={value ?? ""}
        placeholder="—"
        onChange={(event) => onChange(event.target.value === "" ? null : Number(event.target.value))}
      />
    </label>
  );
}

/** Longer writing: the label above text that grows with what is typed. */
export function Prose({ label, value, onChange, maxLength = 2000, placeholder }: FieldProps) {
  return (
    <label className={styles.prose}>
      <span className={styles.label}>{label}</span>
      <textarea
        className={styles.quiet}
        rows={2}
        value={value}
        maxLength={maxLength}
        placeholder={placeholder ?? "—"}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

/** A titled block of the page. `note` sits beside the title, e.g. "Private". */
export function Panel({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className={styles.panel} aria-label={title}>
      <h2 className={styles.title}>
        {title}
        {note && <span className={styles.note}>{note}</span>}
      </h2>
      {children}
    </section>
  );
}

/** GM-only notes: a violet box that reads as private wherever it sits. Typed over in place. */
export function Secret({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <section className={styles.secret} aria-labelledby={id}>
      <h2 id={id} className={styles.secretTitle}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
          <rect x="5" y="11" width="14" height="9" rx="2" />
          <path d="M8 11V8a4 4 0 0 1 8 0v3" strokeLinecap="round" />
        </svg>
        GM secret
        <span className={styles.secretNote}>Only you see this</span>
      </h2>
      <textarea
        className={styles.secretText}
        rows={3}
        value={value}
        maxLength={20000}
        aria-labelledby={id}
        placeholder="Secrets, plans, what not to reveal yet"
        onChange={(event) => onChange(event.target.value)}
      />
    </section>
  );
}

/** Short fields side by side, as many columns as the width allows. */
export function Fields({ children }: { children: ReactNode }) {
  return <div className={styles.fields}>{children}</div>;
}

/** One tab of the page. */
export type RecordTab = { key: string; label: string; content: ReactNode };

type RecordPageProps = {
  /** The list this page was opened from, for the back link. */
  listLabel: string;
  list: string;
  name: string;
  onName: (value: string) => void;
  namePlaceholder: string;
  /** The line under the name: a character's role, a faction's type. */
  subtitle: string;
  onSubtitle: (value: string) => void;
  subtitlePlaceholder: string;
  relationship: Relationship;
  onRelationship: (value: Relationship) => void;
  /** A record that can carry a picture: what to show, the types to offer, and what to do with a
   *  picked file. Without it the tile shows the name's initial. `startOpen` shows it full size at
   *  once, as when the chat asked for it. */
  portrait?: { src: string | null; accept: string[]; onPick: (file: File) => void; generated?: boolean; startOpen?: boolean };
  /** Not saved yet: there is nothing to delete, and the actions offer Create. */
  isNew: boolean;
  /** Something was typed since the last save. */
  dirty: boolean;
  /** Work Quillbert's drafts must never replace (ADR-0037): anything typed, even before a name.
   *  Defaults to `dirty`. */
  unsaved?: boolean;
  busy: boolean;
  /** Save stays disabled until the record is valid. */
  canSave: boolean;
  saveLabel: string;
  error: string | null;
  onSave: () => void;
  onDiscard: () => void;
  onRemove: () => void;
  /** The record's parts, the first shown first. */
  tabs: RecordTab[];
  /** The tab the address asks for. */
  tab?: string;
  /** Short facts shown as pills after the relationship, e.g. "Human · Warlock". Blank ones are left out. */
  pills?: string[];
  /** Cards beside every tab, such as the GM secret; they stack under the tab below 900px. */
  aside?: ReactNode;
  /** A saved record's main action beside the menu, such as Talk to an NPC (ADR-0051). */
  heroAction?: ReactNode;
};

/** The frame of a character or faction page: who it is, then tabs. Every value is typed over in
 *  place, like a paper sheet; Save sits beside the tabs and stays in view while scrolling. */
export function RecordPage(props: RecordPageProps) {
  const { listLabel, name, relationship, isNew, dirty, busy, canSave, error, tabs } = props;
  const goTo = useGoTo();
  const [confirming, setConfirming] = useState(false);
  const [tabKey, setTabKey] = useState(props.tab ?? tabs[0].key);
  const [asked, setAsked] = useState(props.tab);
  if (props.tab !== asked) {
    setAsked(props.tab);
    if (props.tab) setTabKey(props.tab);
  }
  const unsaved = props.unsaved ?? dirty;
  const setUnsaved = useDraftInbox((state) => state.setUnsaved);
  useEffect(() => {
    setUnsaved(unsaved);
    return () => setUnsaved(false);
  }, [unsaved, setUnsaved]);
  const tab = tabs.find((candidate) => candidate.key === tabKey) ?? tabs[0];
  const baseId = useId();
  // Arrow keys move between tabs, as the ARIA tabs pattern expects.
  const moveTab = (event: KeyboardEvent) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    const next = tabs[(tabs.indexOf(tab) + step + tabs.length) % tabs.length];
    setTabKey(next.key);
    document.getElementById(`${baseId}-tab-${next.key}`)?.focus();
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (dirty && canSave && !busy) props.onSave();
  };
  return (
    <form className={styles.page} onSubmit={submit} style={{ "--tone": RELATIONSHIP_TONE[relationship] } as CSSProperties}>
      <BackLink label={listLabel} to={props.list} />
      <header className={styles.hero}>
        <Portrait name={name} picture={props.portrait} />
        <div className={styles.identity}>
          <input
            className={styles.name}
            value={name}
            maxLength={120}
            required
            placeholder={props.namePlaceholder}
            aria-label="Name"
            // A new record starts with the cursor in its name.
            autoFocus={isNew}
            onChange={(event) => props.onName(event.target.value)}
          />
          <input
            className={styles.subtitle}
            value={props.subtitle}
            maxLength={120}
            placeholder={props.subtitlePlaceholder}
            aria-label={props.subtitlePlaceholder}
            onChange={(event) => props.onSubtitle(event.target.value)}
          />
          <div className={styles.pills}>
            <label className={styles.relationship}>
              <span className={styles.dot} aria-hidden />
              <select
                value={relationship}
                aria-label="Relationship to the party"
                onChange={(event) => props.onRelationship(event.target.value as Relationship)}
              >
                {RELATIONSHIPS.map((option) => (
                  <option key={option} value={option}>
                    {option.charAt(0).toUpperCase() + option.slice(1)}
                  </option>
                ))}
              </select>
            </label>
            {props.pills
              ?.filter((pill) => pill.trim() !== "")
              .map((pill) => (
                <span key={pill} className={styles.pill} title={pill}>
                  {pill}
                </span>
              ))}
          </div>
        </div>
        {!isNew && (
          <div className={styles.heroActions}>
            {confirming ? (
              <>
                <button type="button" className={styles.danger} onClick={props.onRemove} disabled={busy}>
                  Remove
                </button>
                <button type="button" className={styles.ghost} onClick={() => setConfirming(false)} disabled={busy}>
                  Keep
                </button>
              </>
            ) : (
              <>
                {props.heroAction}
                <MoreMenu onDelete={() => setConfirming(true)} />
              </>
            )}
          </div>
        )}
      </header>

      <div className={styles.bar}>
        <div className={styles.tabs} role="tablist" aria-label="Parts of this record" onKeyDown={moveTab}>
          {tabs.map((candidate) => (
            <button
              key={candidate.key}
              id={`${baseId}-tab-${candidate.key}`}
              type="button"
              role="tab"
              aria-selected={candidate === tab}
              aria-controls={`${baseId}-panel`}
              tabIndex={candidate === tab ? 0 : -1}
              className={candidate === tab ? styles.tabActive : styles.tab}
              onClick={() => setTabKey(candidate.key)}
            >
              {candidate.label}
            </button>
          ))}
        </div>
        {(dirty || isNew) && (
          <div className={styles.saveActions}>
            <span className={styles.status} role="status">
              {isNew ? "Not saved yet" : "Unsaved changes"}
            </span>
            <button type="button" className={styles.ghost} onClick={isNew ? () => goTo(props.list, { replace: true }) : props.onDiscard} disabled={busy}>
              {isNew ? "Cancel" : "Discard"}
            </button>
            <button type="submit" className={styles.primary} disabled={busy || !dirty || !canSave}>
              {busy ? "Saving…" : props.saveLabel}
            </button>
          </div>
        )}
      </div>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      <div className={props.aside ? styles.body : undefined}>
        <div id={`${baseId}-panel`} className={styles.tabPanel} role="tabpanel" aria-labelledby={`${baseId}-tab-${tab.key}`}>
          {tab.content}
        </div>
        {props.aside && <aside className={styles.aside}>{props.aside}</aside>}
      </div>
    </form>
  );
}

/** The overflow menu of the header: actions used rarely, such as Delete. */
function MoreMenu({ onDelete }: { onDelete: () => void }) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  return (
    <div
      className={styles.more}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.stopPropagation();
          setOpen(false);
        }
      }}
    >
      <button
        type="button"
        className={styles.iconButton}
        aria-label="More actions"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen(!open)}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
          <circle cx="5" cy="12" r="1.6" />
          <circle cx="12" cy="12" r="1.6" />
          <circle cx="19" cy="12" r="1.6" />
        </svg>
      </button>
      {open && (
        <div id={menuId} className={styles.menu} role="menu">
          <button
            type="button"
            role="menuitem"
            className={styles.menuDanger}
            autoFocus
            onClick={() => {
              setOpen(false);
              onDelete();
            }}
          >
            Delete
          </button>
        </div>
      )}
    </div>
  );
}

type PortraitProps = { name: string; picture: RecordPageProps["portrait"] };

/** The picture tile. With a `picture` it takes a dropped image; a click opens the portrait full
 *  size, or picks a file when there is none yet. The corner button always picks a file. */
function Portrait({ name, picture }: PortraitProps) {
  const inputId = useId();
  const [viewing, setViewing] = useState(Boolean(picture?.startOpen));
  const tile = useRef<HTMLButtonElement>(null);
  const initial = name.trim().charAt(0) || "?";
  if (!picture)
    return (
      <div className={styles.portrait} aria-hidden>
        {initial}
      </div>
    );
  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = ""; // picking the same file again still fires change
    if (file) picture.onPick(file);
  };
  const input = (
    <input
      id={inputId}
      className={styles.fileInput}
      type="file"
      accept={picture.accept.join(",")}
      aria-label={picture.src ? "Change portrait" : "Add a portrait"}
      onChange={pick}
    />
  );
  const uploadMark = (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M12 16V5m0 0L8 9m4-4l4 4M5 16v2a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
  return (
    <>
      <div
        className={styles.portrait}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          const file = event.dataTransfer.files[0];
          if (file) picture.onPick(file);
        }}
      >
        {picture.src ? (
          <>
            <button
              ref={tile}
              type="button"
              className={styles.portraitView}
              aria-label={`View portrait of ${name.trim() || "this character"}`}
              title="View full size"
              onClick={() => setViewing(true)}
            >
              <img src={picture.src} alt="" />
            </button>
            <label htmlFor={inputId} className={styles.portraitHint} title="Change portrait">
              {uploadMark}
              {input}
            </label>
          </>
        ) : (
          <label htmlFor={inputId} className={styles.portraitPicker} title="Add a portrait">
            <span aria-hidden>{initial}</span>
            <span className={styles.portraitHint} aria-hidden>
              {uploadMark}
            </span>
            {input}
          </label>
        )}
      </div>
      {/* Beside the tile, not in it: the tile's lettering would reach the caption. */}
      {viewing && picture.src && (
        <PortraitViewer
          src={picture.src}
          name={name}
          generated={Boolean(picture.generated)}
          onClose={() => {
            setViewing(false);
            // Also when the chat opened it, so nothing on the page had focus before.
            tile.current?.focus();
          }}
        />
      )}
    </>
  );
}

function BackLink({ label, to }: { label: string; to: string }) {
  return (
    <PlaceLink to={to} className={styles.back}>
      <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
        <path d="M8.5 3L4.5 7l4 4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {label}
    </PlaceLink>
  );
}

/** Shown in place of a page whose record is loading or failed to load. */
export function RecordMessage({ listLabel, list, error }: { listLabel: string; list: string; error: string | null }) {
  return (
    <div className={styles.page}>
      <BackLink label={listLabel} to={list} />
      <p className={styles.message} role={error ? "alert" : undefined}>
        {error ? `Could not load. ${error}` : "Loading…"}
      </p>
    </div>
  );
}
