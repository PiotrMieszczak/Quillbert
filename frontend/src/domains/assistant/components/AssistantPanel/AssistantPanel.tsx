import { useEffect, useRef, useState, type ReactNode } from "react";
// The send flare spun up the background, which is off for now (#227); lib/flare.ts is kept.
// import { flare } from "../../../../lib/flare";
import type { Campaign } from "../../../campaign";
import { useChat } from "../../api/useChat";
import type { Message, RunTool } from "../../model/types";
import { Composer } from "../Composer";
import { MessageList } from "../MessageList";
import styles from "./AssistantPanel.module.css";

/** How long the ambient background stays stoked after a question is sent. */
// const SEND_FLARE_MS = 3400;

type AssistantPanelProps = {
  campaign: Campaign;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  /** The panel is wider than normal (#224). */
  wide?: boolean;
  /** Switches between normal and wide; absent on a phone and where there is no room. */
  onToggleWide?: () => void;
  /** A citation chip was clicked: show that document in the library. */
  onOpenSource: (documentId: string) => void;
  /** A refused reply's "Add documents" was clicked: show the upload zone. */
  onAddDocuments: () => void;
  /** Runs a UI tool the reply called, such as opening an NPC draft (ADR-0037). */
  onTool: RunTool;
  /** What to show under a stored reply, such as the character its draft became. */
  replyExtra?: (message: Message) => ReactNode;
  /** Asked before a new conversation replaces this one; false keeps it. */
  onLeaveChat?: () => boolean;
};

export function AssistantPanel({
  campaign,
  open,
  onOpen,
  onClose,
  wide = false,
  onToggleWide,
  onOpenSource,
  onAddDocuments,
  onTool,
  replyExtra,
  onLeaveChat,
}: AssistantPanelProps) {
  const chat = useChat(campaign.id, onTool);
  const { abort } = chat;
  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // The panel stays mounted when closed; closing stops the reply in flight.
  useEffect(() => {
    if (!open) abort();
  }, [open, abort]);

  // Opening it (FAB, rail, ⌘K) puts the cursor in the composer; the first render's open state doesn't.
  const wasOpen = useRef(open);
  useEffect(() => {
    if (open && !wasOpen.current) setTimeout(() => inputRef.current?.focus(), 60);
    wasOpen.current = open;
  }, [open]);

  // ⌘K / Ctrl+K opens the panel and puts the cursor in the composer.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey)) return;
      event.preventDefault();
      onOpen();
      // After the panel drops `inert`, which happens on the re-render.
      setTimeout(() => inputRef.current?.focus(), 60);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onOpen]);

  const send = (content: string) => {
    // flare(SEND_FLARE_MS); — off with the background (#227)
    void chat.send(content);
  };

  const editQuestion = () => {
    setDraft(chat.editLast());
    inputRef.current?.focus();
  };

  return (
    <section className={styles.panel} aria-label="Quillbert">
      <div className={styles.grabber} aria-hidden />
      <header className={styles.header}>
        <div className={styles.spark} aria-hidden>
          ✦
        </div>
        <div className={styles.titles}>
          <div className={styles.title}>Quillbert</div>
          <div className={styles.subtitle}>Answers from your documents</div>
        </div>
        <button
          type="button"
          className={styles.iconButton}
          aria-label="New conversation"
          title="New conversation"
          disabled={!chat.canReset}
          onClick={() => {
            if (onLeaveChat?.() ?? true) chat.newConversation();
          }}
        >
          ✎
        </button>
        {onToggleWide && (
          <button
            type="button"
            className={styles.iconButton}
            aria-label="Wide chat"
            aria-pressed={wide}
            title={wide ? "Back to normal width" : "Make the chat wider"}
            onClick={onToggleWide}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d={wide ? "M2 8h4.5M4.5 5.5L7 8l-2.5 2.5M14 8H9.5M11.5 5.5L9 8l2.5 2.5" : "M7 8H2M4.5 5.5L2 8l2.5 2.5M9 8h5M11.5 5.5L14 8l-2.5 2.5"} />
            </svg>
          </button>
        )}
        <button type="button" className={styles.iconButton} aria-label="Close Quillbert" title="Close" onClick={onClose}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
            <path className={styles.collapseIcon} d="M6 4l4 4-4 4" strokeLinecap="round" strokeLinejoin="round" />
            <path className={styles.closeIcon} d="M4 4l8 8M12 4l-8 8" strokeLinecap="round" />
          </svg>
        </button>
      </header>

      <MessageList
        messages={chat.messages}
        intro={chat.empty && !chat.loading}
        error={chat.error}
        onRetry={chat.retry}
        onEditQuestion={editQuestion}
        onOpenSource={onOpenSource}
        onAddDocuments={onAddDocuments}
        replyExtra={replyExtra}
      />
      {/* Not while loading: a send before the list arrives would start a second conversation. */}
      <Composer
        value={draft}
        onChange={setDraft}
        disabled={chat.sending || chat.loading}
        onSend={send}
        inputRef={inputRef}
      />
    </section>
  );
}
