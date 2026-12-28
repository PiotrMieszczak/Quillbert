import { useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { errorMessage } from "../model/errorMessage";
import type { SummaryDraft as Drafted } from "../model/store";
import { findLine, type LogLine } from "../model/summary";
import { isDay, LIMITS, type SessionDraft } from "../model/types";
import { DateTile } from "./DateTile";
import { SummaryDraft } from "./SummaryDraft";
import styles from "./Sessions.module.css";

type SessionPageProps = {
  isNew: boolean;
  shown: SessionDraft;
  dirty: boolean;
  onWrite: (draft: SessionDraft) => void;
  onSave: () => Promise<unknown>;
  onDiscard: () => void;
  onDelete: () => Promise<unknown>;
  /** Quillbert's summary of the saved log, if one was asked for (ADR-0042). */
  summary?: Drafted;
  onSummarise: () => void;
  onSaveSummary: (text: string) => Promise<unknown>;
  onDropSummary: () => void;
};

/** Brings a character of a full-height textarea to the middle of the view. Browsers scroll to
 *  the field, not to a selection in it, so a copy of the text above measures how far down it is. */
function scrollToText(field: HTMLTextAreaElement, at: number) {
  const copy = document.createElement("div");
  const { font, padding, width } = getComputedStyle(field);
  Object.assign(copy.style, { font, padding, width, position: "absolute", top: "0", left: "0", boxSizing: "border-box", visibility: "hidden", whiteSpace: "pre-wrap", overflowWrap: "break-word" });
  const mark = document.createElement("span");
  mark.textContent = "|";
  copy.append(field.value.slice(0, at), mark);
  field.parentElement!.append(copy);
  copy.style.top = `${field.offsetTop}px`;
  mark.scrollIntoView?.({ block: "center" });
  copy.remove();
}

/** One session: the log beside its summary (layout A, docs/design/overview.md §4), edited in
 *  place like the other pages. In a narrow pane the two take turns. Nothing saves by itself. */
export function SessionPage({ isNew, shown, dirty, onWrite, onSave, onDiscard, onDelete, summary, onSummarise, onSaveSummary, onDropSummary }: SessionPageProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState<"closed" | "open" | "confirm">("closed");
  // A summary asked for in the chat is what the GM came to see.
  const [side, setSide] = useState<"log" | "summary">(summary ? "summary" : "log");
  // The field gives way to a draft, so the two never compete for the same column.
  const editing = summary?.status !== "drafting" && summary?.status !== "ready";
  const log = useRef<HTMLTextAreaElement>(null);
  const ids = { title: useId(), day: useId(), duration: useId(), tags: useId(), log: useId(), summary: useId() };
  const set = (key: keyof SessionDraft, value: string) => onWrite({ ...shown, [key]: value });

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

  /** Selects a line in the log, so the GM can check the summary against it. */
  const showLine = (line: LogLine) => {
    const at = findLine(shown.log, line);
    if (!at || !log.current) return false;
    // In a narrow pane the log is hidden behind the summary: show it before focusing.
    flushSync(() => setSide("log"));
    log.current.setSelectionRange(at.start, at.end);
    log.current.focus({ preventScroll: true });
    scrollToText(log.current, at.start);
    return true;
  };

  const missing = !shown.title.trim() ? "Give the session a title to save it." : !isDay(shown.playedOn) ? "Pick the day you played to save it." : null;

  return (
    <section className={styles.page} aria-label={isNew ? "New session" : shown.title.trim() || "Session"}>
      <div className={styles.head}>
        <DateTile day={shown.playedOn} on />
        <div className={styles.headText}>
          <label className={styles.srOnly} htmlFor={ids.title}>
            Title
          </label>
          <textarea
            id={ids.title}
            className={styles.titleField}
            rows={1}
            value={shown.title}
            maxLength={LIMITS.title}
            placeholder="Name this session"
            onChange={(event) => set("title", event.target.value.replace(/\n/g, " "))}
          />
          <div className={styles.facts}>
            <span className={styles.pair}>
              <label htmlFor={ids.day}>Played on</label>
              <input id={ids.day} type="date" className={styles.input} value={shown.playedOn} onChange={(event) => set("playedOn", event.target.value)} />
            </span>
            <span className={styles.pair}>
              <label htmlFor={ids.duration}>Length</label>
              <input id={ids.duration} className={`${styles.input} ${styles.short}`} maxLength={LIMITS.duration} value={shown.duration} placeholder="3h 40m" onChange={(event) => set("duration", event.target.value)} />
            </span>
            <span className={`${styles.pair} ${styles.tags}`}>
              <label htmlFor={ids.tags}>Tags</label>
              <input id={ids.tags} className={styles.input} maxLength={LIMITS.tags} value={shown.tags} placeholder="Combat, Discovery" onChange={(event) => set("tags", event.target.value)} />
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
                  Delete session
                </button>
              </div>
            )}
            {menu === "confirm" && (
              <div className={styles.menu} role="group" aria-label="Delete this session?">
                <p className={styles.confirm}>Delete this session, its log and its summary? Quillbert can no longer cite it.</p>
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

      <div className={styles.switch} role="group" aria-label="Show">
        {(["log", "summary"] as const).map((key) => (
          <button key={key} type="button" aria-pressed={side === key} onClick={() => setSide(key)}>
            {key === "log" ? "Log" : "Summary"}
          </button>
        ))}
      </div>

      <div className={styles.columns} data-side={side}>
        <div className={styles.logCol}>
          <label className={styles.label} htmlFor={ids.log}>
            Log
          </label>
          <textarea
            ref={log}
            id={ids.log}
            className={styles.log}
            rows={10}
            maxLength={LIMITS.log}
            value={shown.log}
            placeholder="What happened at the table, in your own words. Once saved, Quillbert can cite it."
            onChange={(event) => set("log", event.target.value)}
          />
        </div>
        <div className={editing ? styles.summaryCol : `${styles.summaryCol} ${styles.beside}`} aria-busy={summary?.status === "drafting"}>
          <div className={styles.summaryHead}>
            {editing ? (
              <label className={styles.label} htmlFor={ids.summary}>
                Summary
              </label>
            ) : (
              <span className={styles.label}>Summary</span>
            )}
            {editing && !isNew && shown.log.trim() && (
              <button type="button" className={styles.quiet} disabled={dirty || busy} title={dirty ? "Save your changes first: Quillbert reads the saved log." : undefined} onClick={onSummarise}>
                Summarise the log
              </button>
            )}
          </div>
          {summary?.status === "failed" && (
            <p className={styles.error} role="alert">
              {summary.error}
            </p>
          )}
          {summary?.status === "drafting" && (
            <p className={styles.reading} role="status">
              Quillbert is reading the whole log…
            </p>
          )}
          {summary?.status === "ready" && (
            <SummaryDraft
              parts={summary.parts}
              replaces={shown.summary !== ""}
              dirty={dirty}
              onSave={onSaveSummary}
              onEdit={(text) => {
                set("summary", text);
                onDropSummary();
              }}
              onAgain={onSummarise}
              onDiscard={onDropSummary}
              onShowLine={showLine}
            />
          )}
          {editing && (
            <textarea
              id={ids.summary}
              className={styles.summary}
              rows={10}
              maxLength={LIMITS.summary}
              value={shown.summary}
              placeholder="The short version, to read before the next session."
              onChange={(event) => set("summary", event.target.value)}
            />
          )}
        </div>
      </div>

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {(dirty || isNew) && (
        <div className={styles.bar}>
          <span className={styles.barNote}>{missing ?? (dirty ? "Not saved yet" : "")}</span>
          <button
            type="button"
            className={styles.quiet}
            disabled={busy}
            onClick={() => {
              setError(null);
              onDiscard();
            }}
          >
            {dirty ? "Discard" : "Cancel"}
          </button>
          <button type="button" className={styles.save} disabled={busy || missing !== null} onClick={() => void run(onSave)}>
            {busy ? "Saving…" : isNew ? "Create session" : "Save changes"}
          </button>
        </div>
      )}
    </section>
  );
}
