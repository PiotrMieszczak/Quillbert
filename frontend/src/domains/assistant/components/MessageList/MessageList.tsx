import { useEffect, useRef, type ReactNode } from "react";
import type { Message } from "../../model/types";
import { MessageBubble } from "../MessageBubble";
import { TalkBubble, type TalkView } from "../TalkBubble";
import styles from "./MessageList.module.css";

type MessageListProps = {
  messages: Message[];
  /** Show the intro message: the conversation is empty and nothing is loading. */
  intro: boolean;
  error?: string;
  onRetry: () => void;
  onEditQuestion: () => void;
  onLeave: () => void;
  onAddDocuments: () => void;
  /** What the app shows under a stored reply, such as the character a tool call created. */
  replyExtra?: (message: Message) => ReactNode;
  /** What stands beside a stored reply's Copy; `question` is the line it answered (#91). */
  replyNote?: (message: Message, question: string) => ReactNode;
  /** In a talk with an NPC, every line renders as the talk's (ADR-0051). */
  talk?: TalkView;
};

/** A constant, not stored: it makes no model call (docs/design/overview.md → AI panel). */
const INTRO: Message = {
  id: "intro",
  role: "assistant",
  content:
    "I'm Quillbert. Ask me about your rulebooks and campaign notes — I answer from what you've uploaded, cite the page, and tell you when something isn't there. Ask for ideas too, like plot fixes, hooks or an NPC: I mark those as ideas, never as your material.",
  citations: [],
};

export function MessageList(props: MessageListProps) {
  const { messages, intro, error, onRetry, onEditQuestion, onLeave, onAddDocuments, replyExtra, replyNote, talk } = props;
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [messages, error]);

  return (
    <div className={styles.list}>
      {intro && !talk && <MessageBubble message={INTRO} onLeave={onLeave} onAddDocuments={onAddDocuments} />}
      {intro && talk && (
        <p className={styles.talkIntro}>
          Speak as the players do. {talk.name} answers in character, from what the record says. Put notes to {talk.name} in [brackets].
        </p>
      )}
      {talk &&
        messages.map((message, index) => (
          <TalkBubble key={message.id} message={message} talk={talk} last={index === messages.length - 1} />
        ))}
      {!talk && messages.map((message, index) => (
        <MessageBubble
          key={message.id}
          message={message}
          onLeave={onLeave}
          onAddDocuments={onAddDocuments}
          extra={message.role === "assistant" && !message.phase ? replyExtra?.(message) : undefined}
          note={message.role === "assistant" && !message.phase ? replyNote?.(message, messages[index - 1]?.content ?? "") : undefined}
        />
      ))}
      {error && (
        <div className={styles.error} role="alert">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
            <circle cx="8" cy="8" r="6.5" />
            <path d="M8 4.8v3.6M8 11h.01" strokeLinecap="round" />
          </svg>
          <div className={styles.errorBody}>
            <div className={styles.errorTitle}>{talk ? `${talk.name} couldn’t answer` : "Quillbert couldn’t finish that answer"}</div>
            <div className={styles.errorText}>{error}</div>
            <div className={styles.errorActions}>
              <button type="button" className={styles.retry} onClick={onRetry}>
                <svg width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
                  <path d="M2.5 7a4.5 4.5 0 1 0 1.4-3.3M2.5 2v2.6h2.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                Retry
              </button>
              <button type="button" className={styles.edit} onClick={onEditQuestion}>
                Edit question
              </button>
            </div>
          </div>
        </div>
      )}
      <div ref={endRef} />
    </div>
  );
}
