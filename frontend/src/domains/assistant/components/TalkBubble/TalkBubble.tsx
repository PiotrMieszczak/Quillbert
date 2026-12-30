import { useState } from "react";
import type { Message } from "../../model/types";
import { parseGmLine, parseTalkReply } from "../../model/talkReply";
import { ThinkingIndicator } from "../ThinkingIndicator";
import styles from "./TalkBubble.module.css";

/** Who the panel is talking with, and what the GM can do with a reply (ADR-0051). */
export type TalkView = {
  name: string;
  portrait: string | null;
  /** The GM picked what the roll did; sent as the GM's next line. Absent while a reply streams. */
  onCheck?: (line: string) => void;
  /** Opens the NPC's page with this reply added to the GM notes, unsaved. */
  onKeep: (text: string) => void;
};

const COPIED_MS = 1600;

/** One line of a talk: the GM's, with `[asides]` as GM chips, or the NPC's, with speech in the
 *  display face, gestures muted, and a check box when the reply offers one. */
export function TalkBubble({ message, talk, last }: { message: Message; talk: TalkView; last: boolean }) {
  if (message.role === "user") {
    const { notes, text } = parseGmLine(message.content);
    return (
      <article className={[styles.gmRow, message.phase && styles.arrive].filter(Boolean).join(" ")}>
        <div className={styles.gm}>
          {notes.map((note, index) => (
            <span key={index} className={styles.gmNote}>
              <span className={styles.gmNoteLabel}>GM</span>
              {note}
            </span>
          ))}
          {text && <span className={styles.gmText}>{text}</span>}
        </div>
      </article>
    );
  }
  const streaming = message.phase === "waiting" || message.phase === "streaming";
  if (streaming && !message.content)
    return (
      <ThinkingIndicator
        searched={message.searched}
        labels={{ searching: `Reading ${talk.name}’s record`, writing: `${talk.name} is answering` }}
      />
    );
  const reply = parseTalkReply(message.content);
  return (
    <article className={[styles.reply, message.phase && styles.arrive].filter(Boolean).join(" ")} aria-label={`${talk.name} says`}>
      <div className={styles.who}>
        {talk.portrait ? <img src={talk.portrait} alt="" /> : <span className={styles.initial} aria-hidden>{talk.name.slice(0, 1)}</span>}
        {talk.name}
      </div>
      {reply.lines.map((line, index) =>
        line.kind === "gesture" ? (
          <p key={index} className={styles.gesture}>
            {line.text}
          </p>
        ) : (
          <p key={index} className={styles.speech}>
            {line.text}
          </p>
        ),
      )}
      {reply.check && (
        <section className={styles.check} aria-label={`${reply.check.skill} check`}>
          <header className={styles.checkHead}>
            <span>{reply.check.skill} check</span>
            <span className={styles.checkHint}>You roll. Pick what happened.</span>
          </header>
          <Branch
            label="Success"
            text={reply.check.success}
            pick={last && talk.onCheck ? () => talk.onCheck!(`[${skillOf(reply.check!.skill)} — success]`) : undefined}
            button="Passed"
          />
          <Branch
            label="Failure"
            text={reply.check.failure}
            pick={last && talk.onCheck ? () => talk.onCheck!(`[${skillOf(reply.check!.skill)} — failure]`) : undefined}
            button="Failed"
          />
        </section>
      )}
      {reply.news.map((item, index) => (
        <p key={index} className={styles.made}>
          <span className={styles.madeTag}>New · not canon</span>
          {item}
        </p>
      ))}
      {message.truncated && <p className={styles.note}>Cut off at the length limit.</p>}
      {message.filtered && <p className={styles.note}>The AI provider’s content filter stopped this reply, so it may end early.</p>}
      {!streaming && message.phase !== "done" && (
        <div className={styles.actions}>
          <button type="button" className={styles.textButton} onClick={() => talk.onKeep(message.content)}>
            Keep in notes
          </button>
          <CopyButton text={message.content} />
        </div>
      )}
    </article>
  );
}

/** "Insight DC 15" → "Insight": the GM's line names the skill, the DC was theirs already. */
const skillOf = (skill: string) => skill.replace(/\s+DC\s*\d+$/i, "");

function Branch({ label, text, pick, button }: { label: string; text: string; pick?: () => void; button: string }) {
  return (
    <div className={styles.branch}>
      <span className={label === "Success" ? styles.success : styles.failure}>{label}</span>
      <p>{text || "—"}</p>
      {pick ? (
        <button type="button" className={styles.pick} onClick={pick}>
          {button}
        </button>
      ) : (
        <span />
      )}
    </div>
  );
}

function CopyButton({ text }: { text: string }) {
  const [result, setResult] = useState<"Copied" | "Couldn’t copy" | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setResult("Copied");
    } catch {
      setResult("Couldn’t copy");
    }
    setTimeout(() => setResult(null), COPIED_MS);
  };
  return (
    <button type="button" className={result === "Copied" ? styles.copied : styles.textButton} onClick={copy}>
      <span aria-live="polite">{result ?? "Copy"}</span>
    </button>
  );
}
