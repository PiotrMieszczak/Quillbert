import { Fragment, useState, type ReactNode } from "react";
import { PlaceLink } from "../../../../lib/PlaceLink";
import type { Message } from "../../model/types";
import { ThinkingIndicator } from "../ThinkingIndicator";
import { IDEA, linesOf, paragraphs } from "./paragraphs";
import { useWordReveal } from "./useWordReveal";
import styles from "./MessageBubble.module.css";

type MessageBubbleProps = {
  message: Message;
  /** The GM follows a cited document out of the chat. */
  onLeave: () => void;
  /** A refused reply's "Add documents": shows the upload zone. */
  onAddDocuments: () => void;
  /** Shown under the reply's text, e.g. the character its draft became. */
  extra?: ReactNode;
  /** Beside Copy: saving the reply as a note, or the note it became (#91). */
  note?: ReactNode;
};

const CITATION = /\[S(\d+)\]/g;
const WORDS = /\S+\s*/g;
const COPIED_MS = 1600;

/** `[S2]` in the reply becomes a superscript 2, matching the "2" on its source chip. */
function withCitations(content: string) {
  return content.split(CITATION).map((part, index) =>
    index % 2 === 1 ? (
      <sup key={index} className={styles.cite}>
        <span className={styles.srOnly}>source </span>
        {part}
      </sup>
    ) : (
      <Fragment key={index}>{part}</Fragment>
    ),
  );
}

const BOLD = /\*\*(\S(?:[^\n]*?\S)?)\*\*/g;

/** A paragraph with its bold and its lists drawn, not spelled out. */
function Body({ text }: { text: string }) {
  const inline = (line: string) => line.split(BOLD).map((part, index) => (index % 2 === 1 ? <strong key={index}>{withCitations(part)}</strong> : <Fragment key={index}>{withCitations(part)}</Fragment>));
  // Neighbouring lines of one kind stand together.
  const runs: { item: boolean; lines: string[] }[] = [];
  for (const { text: line, item } of linesOf(text)) {
    const last = runs.at(-1);
    if (last?.item === item) last.lines.push(line);
    else runs.push({ item, lines: [line] });
  }
  return runs.map(({ item, lines }, index) =>
    item ? (
      <ul key={index} className={`${styles.body} ${styles.list}`}>
        {lines.map((line, at) => (
          <li key={at}>{inline(line)}</li>
        ))}
      </ul>
    ) : (
      <p key={index} className={styles.body}>
        {inline(lines.join("\n"))}
      </p>
    ),
  );
}

export function MessageBubble({ message, onLeave, onAddDocuments, extra, note }: MessageBubbleProps) {
  if (message.role === "user") {
    return (
      <article className={[styles.userRow, message.phase && styles.arrive].filter(Boolean).join(" ")}>
        <div className={styles.user}>{message.content}</div>
      </article>
    );
  }
  return <Reply message={message} onLeave={onLeave} onAddDocuments={onAddDocuments} extra={extra} note={note} />;
}

function Reply({ message, onLeave, onAddDocuments, extra, note }: MessageBubbleProps) {
  const live = message.phase !== undefined;
  const streaming = message.phase === "waiting" || message.phase === "streaming";
  const words = message.content.match(WORDS) ?? [];
  // While streaming, hold back the last word: it may still be arriving.
  const ready = streaming ? Math.max(0, words.length - 1) : words.length;
  const shown = useWordReveal(ready, live);
  const writing = streaming || shown < words.length;

  if (streaming && words.length === 0) {
    return <ThinkingIndicator searched={message.searched} drafting={message.drafting} />;
  }

  return (
    <article className={[styles.reply, (live || message.id === "intro") && styles.arrive].filter(Boolean).join(" ")}>
      <div className={styles.name}>
        <img src="/quillbert-mark.svg" alt="" />
        Quillbert
      </div>
      {writing ? (
        <p className={styles.body}>
          {words.slice(0, shown).map((word, index) => (
            <span key={index} className={styles.ink}>
              {withCitations(word.replaceAll("**", ""))}
            </span>
          ))}
          <span className={styles.cursor} aria-hidden />
        </p>
      ) : (
        <Paragraphs message={message} />
      )}
      {streaming && message.drafting && message.drafting.length > 0 && (
        <p className={styles.searched} role="status" aria-live="polite">
          Drafting {message.drafting[message.drafting.length - 1]}…
        </p>
      )}
      {!writing && message.action && (
        <p className={message.action.failed ? styles.toolFailed : styles.toolDone} role={message.action.failed ? "alert" : undefined}>
          {message.action.text}
        </p>
      )}
      {!writing && extra}
      {!writing && message.truncated && (
        <p className={styles.truncated}>Cut off at the length limit. Ask Quillbert to continue, or for a shorter version.</p>
      )}
      {!writing && message.filtered && (
        <p className={styles.truncated}>The AI provider’s content filter stopped this reply, so it may end early. Try rewording the request.</p>
      )}
      {!writing && message.citations.length > 0 && (
        <ul className={styles.sources} aria-label="Sources">
          {message.citations.map((citation, index) => {
            const chip = {
              className: styles.source,
              style: live ? { animationDelay: `${index * 0.12}s` } : { animation: "none" },
              title: [!citation.attribution && "Open in Documents", citation.heading, citation.attribution].filter(Boolean).join(" · "),
              children: (
                <>
                  <span className={styles.sourceN}>{citation.label.slice(1)}</span>
                  {citation.filename}
                  {citation.page && <span className={styles.sourcePage}>p. {citation.page}</span>}
                </>
              ),
            };
            return (
              <li key={citation.label}>
                {citation.attribution === null && citation.documentId !== null ? (
                  <PlaceLink to={`documents/${citation.documentId}`} onClick={onLeave} {...chip} />
                ) : (
                  // A library or external passage is not in this campaign's Documents
                  // (ADR-0027, ADR-0031). Not `disabled`: the tooltip carries the layer.
                  <button type="button" aria-disabled {...chip} />
                )}
              </li>
            );
          })}
        </ul>
      )}
      {!writing && message.refused && (
        <div className={styles.refusal}>
          {message.searched && <p className={styles.searched}>{message.searched}</p>}
          <p className={styles.hint}>Try the name your notes use for it, or add the book or notes that cover it.</p>
          <button type="button" className={styles.addDocuments} onClick={onAddDocuments}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
              <path d="M12 16V4m0 0L8 8m4-4l4 4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Add documents
          </button>
        </div>
      )}
      {!writing && message.id !== "intro" && (
        <div className={styles.actions}>
          <CopyButton text={message.content} />
          {note}
        </div>
      )}
    </article>
  );
}

function Paragraphs({ message }: { message: Message }) {
  // The intro makes no claim, so there is nothing to mark.
  if (message.id === "intro") {
    return <p className={styles.body}>{withCitations(message.content)}</p>;
  }
  const resolved = new Set(message.citations.map((citation) => citation.label));
  return (
    <div className={styles.paragraphs}>
      {paragraphs(message.content, resolved).map((block, index) =>
        // A refusal opens with "not in your material": a statement about the
        // material, not an idea. What follows it is marked as usual.
        block.from ? (
          <div key={index} className={styles.engine}>
            <span className={styles.ideaLabel}>{block.from === "crucible" ? "From Crucible" : "From your screen"}</span>
            <Body text={block.text} />
          </div>
        ) : block.title ? (
          <h3 key={index} className={styles.titleLine}>
            {withCitations(block.text.replaceAll("**", ""))}
          </h3>
        ) : block.idea && !(message.refused && index === 0) ? (
          <div key={index} className={styles.idea}>
            <span className={styles.ideaLabel}>
              <span aria-hidden>✦ </span>Idea — not from your material
            </span>
            <Body text={block.text.replace(IDEA, "$1")} />
          </div>
        ) : (
          <Body key={index} text={block.text} />
        ),
      )}
    </div>
  );
}

function CopyButton({ text }: { text: string }) {
  const [result, setResult] = useState<"copied" | "failed" | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setResult("copied");
    } catch {
      setResult("failed"); // Clipboard blocked by the browser or a permission policy.
    }
    setTimeout(() => setResult(null), COPIED_MS);
  };

  return (
    <button type="button" className={[styles.action, result && styles[result]].filter(Boolean).join(" ")} onClick={copy}>
      <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d={result === "copied" ? "M2.5 7.2l3 3L11.5 4" : "M4.5 4.5V2.5h7v7h-2M2.5 4.5h7v7h-7z"} />
      </svg>
      <span aria-live="polite">{result === "copied" ? "Copied" : result === "failed" ? "Couldn’t copy" : "Copy"}</span>
    </button>
  );
}
