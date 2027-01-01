import { useEffect, useRef, useState, type ReactNode } from "react";
// The send flare spun up the background, which is off for now (#227); lib/flare.ts is kept.
// import { flare } from "../../../../lib/flare";
import type { Campaign } from "../../../campaign";
import { useChat } from "../../api/useChat";
import { firstName, leaveTalk, startTalk, useTalkStore } from "../../model/talk";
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
  onLeave: () => void;
  /** A refused reply's "Add documents" was clicked: show the upload zone. */
  onAddDocuments: () => void;
  /** Runs a UI tool the reply called, such as opening an NPC draft (ADR-0037). */
  onTool: RunTool;
  /** What to show under a stored reply, such as the character its draft became. `ask` sends a
   *  message as the GM's; absent while a reply is running. */
  replyExtra?: (message: Message, ask?: (content: string) => void) => ReactNode;
  /** What stands beside a stored reply's Copy: saving it as a note, or that note (#91). */
  replyNote?: (message: Message, question: string) => ReactNode;
  /** Asked before a new conversation replaces this one; false keeps it. */
  onLeaveChat?: () => boolean;
  /** A talk's "Keep in notes": open the NPC with the reply added to its GM notes, unsaved
   *  (ADR-0051). False when the page could not take it, e.g. over unsaved work. */
  onKeepInNotes?: (characterId: number, text: string) => boolean;
};

export function AssistantPanel({
  campaign,
  open,
  onOpen,
  onClose,
  wide = false,
  onToggleWide,
  onLeave,
  onAddDocuments,
  onTool,
  replyExtra,
  replyNote,
  onLeaveChat,
  onKeepInNotes,
}: AssistantPanelProps) {
  const stored = useTalkStore((state) => state.talk);
  const pending = useTalkStore((state) => state.pending);
  const secret = useTalkStore((state) => state.secret);
  const setSecret = useTalkStore((state) => state.setSecret);
  // A talk from another campaign never shows here.
  const talk = stored?.campaignId === campaign.id ? stored : null;
  const chat = useChat(
    campaign.id,
    onTool,
    talk && { characterId: talk.characterId, conversationId: talk.conversationId, at: talk.at, secret },
  );
  const { abort } = chat;
  const [draft, setDraft] = useState("");
  const [given, setGiven] = useState(false);
  const [keepFailed, setKeepFailed] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Quillbert's open_talk waits for its own reply to end, then the talk opens (ADR-0051).
  useEffect(() => {
    if (pending && pending.campaignId === campaign.id && !chat.sending) startTalk(pending, null);
  }, [pending, campaign.id, chat.sending]);

  // Opening a talk shows the panel and puts the cursor in the composer.
  const talkAt = talk?.at;
  useEffect(() => {
    if (talkAt === undefined) return;
    setGiven(false);
    setKeepFailed(false);
    setDraft("");
    onOpen();
    setTimeout(() => inputRef.current?.focus(), 60);
    // onOpen is the shell's and stable enough; a talk opens once per `at`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [talkAt]);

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

  const first = talk ? firstName(talk.name) : "";
  // What the NPC was given on the last reply, e.g. "Knows: record · GM secret · 2 passages".
  const lastGiven = [...chat.messages].reverse().find((message) => message.role === "assistant" && message.searched)?.searched;

  return (
    <section className={styles.panel} aria-label={talk ? `Talk with ${talk.name}` : "Quillbert"}>
      <div className={styles.grabber} aria-hidden />
      <header className={styles.header}>
        {talk ? (
          <>
            {talk.portrait ? (
              <img className={styles.avatar} src={talk.portrait} alt="" />
            ) : (
              <div className={styles.spark} aria-hidden>
                {talk.name.slice(0, 1)}
              </div>
            )}
            <div className={styles.titles}>
              <div className={styles.titleOne}>{talk.name}</div>
              <div className={styles.inCharacter}>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                  <path d="M4 5h16v10H9l-5 4z" strokeLinejoin="round" />
                </svg>
                In character · not canon
              </div>
            </div>
            <button type="button" className={styles.leave} onClick={leaveTalk} title="Back to Quillbert">
              ‹ Leave
            </button>
          </>
        ) : (
          <>
            <div className={styles.spark} aria-hidden>
              ✦
            </div>
            <div className={styles.titles}>
              <div className={styles.title}>Quillbert</div>
              <div className={styles.subtitle}>Answers from your documents</div>
            </div>
          </>
        )}
        {!talk && <button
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
        </button>}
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

      {talk && (
        <div className={styles.talkStrip}>
          <span>{first} knows the record</span>
          <label className={styles.toggle} title="Send your GM notes on this NPC with each line">
            <input type="checkbox" checked={secret} onChange={(event) => setSecret(event.target.checked)} />
            <span className={styles.switch} aria-hidden />
            GM secret
          </label>
          <button type="button" className={styles.givenLink} aria-expanded={given} onClick={() => setGiven(!given)}>
            What {first} was given
          </button>
          {given && (
            <p className={styles.given} role="status">
              {lastGiven ?? `Nothing yet. Each line sends ${first}’s record${secret ? ", your GM notes" : ""}, connections and the passages that name them.`}
            </p>
          )}
          {keepFailed && (
            <p className={styles.keepFailed} role="alert">
              Save or discard the page you have open first, then keep it again.
            </p>
          )}
        </div>
      )}

      <MessageList
        messages={chat.messages}
        intro={chat.empty && !chat.loading}
        error={chat.error}
        onRetry={chat.retry}
        onEditQuestion={editQuestion}
        onLeave={onLeave}
        onAddDocuments={onAddDocuments}
        replyExtra={replyExtra && ((message) => replyExtra(message, chat.sending ? undefined : send))}
        replyNote={replyNote}
        talk={
          talk
            ? {
                name: talk.name,
                portrait: talk.portrait,
                onCheck: chat.sending ? undefined : send,
                onKeep: (text) => setKeepFailed(!(onKeepInNotes?.(talk.characterId, text) ?? false)),
              }
            : undefined
        }
      />
      {/* Not while loading: a send before the list arrives would start a second conversation. */}
      <Composer
        value={draft}
        onChange={setDraft}
        disabled={chat.sending || chat.loading}
        onSend={send}
        inputRef={inputRef}
        placeholder={talk ? `Speak to ${first}…  [GM notes in brackets]` : undefined}
        label={talk ? `Speak to ${talk.name}` : undefined}
      />
    </section>
  );
}
