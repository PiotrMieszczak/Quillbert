import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Citation, Message, RunTool } from "../model/types";
import { conversationsKey, createConversation, useConversations, useMessages } from "./conversations";
import { sendMessage } from "./run";

/** The reply in flight, until the stored history replaces it. */
type Run = {
  question: string;
  status: "waiting" | "streaming" | "done" | "error";
  text: string;
  searched?: string;
  refused?: boolean;
  truncated?: boolean;
  filtered?: boolean;
  citations: Citation[];
  action?: Message["action"];
  drafting?: string[];
  error?: string;
};

/** The talk the panel is in, if any (ADR-0051). `at` tells one opening from the next. */
export type ChatTalk = { characterId: number; conversationId: number | null; at: number; secret: boolean };

/** One campaign's assistant panel: the open conversation's history plus the reply being streamed.
 *  Opens the newest conversation; the first send creates one if there is none. In a talk it opens
 *  the talk asked for, and a first send starts a talk with that NPC. */
export function useChat(campaignId: string, runTool: RunTool, talk: ChatTalk | null = null) {
  const queryClient = useQueryClient();
  const conversations = useConversations(campaignId);
  const talkWith = talk?.characterId ?? null;
  const talkSecret = talk?.secret ?? false;
  const scope = talk ? `talk:${talk.characterId}:${talk.at}` : "chat";
  // undefined follows the newest conversation, null is a blank new one, a number is a chosen/created one.
  // Each scope keeps its own choice, so leaving a talk goes back to where the chat was.
  const [chosen, setChosen] = useState<Record<string, number | null | undefined>>({});
  const selected = scope in chosen ? chosen[scope] : talk ? talk.conversationId : undefined;
  const setSelected = useCallback((id: number | null) => setChosen((known) => ({ ...known, [scope]: id })), [scope]);
  const conversationId = selected === undefined ? (conversations.data?.[0]?.id ?? null) : selected;
  const history = useMessages(campaignId, conversationId);
  const [run, setRun] = useState<Run | null>(null);
  // What each tool call did, by stored message id, so the line outlives the live reply.
  const [actions, setActions] = useState<Record<string, NonNullable<Message["action"]>>>({});
  const generation = useRef(0);
  const abortRun = useRef<(() => void) | null>(null);

  /** Loads the stored history again. A first load still on its way is dropped before that: the
   *  query would wait for it instead, and it may have been read before the reply was stored (#346). */
  const reload = useCallback(async () => {
    const queryKey = conversationsKey(campaignId);
    await queryClient.cancelQueries({ queryKey });
    await queryClient.invalidateQueries({ queryKey });
  }, [campaignId, queryClient]);

  /** Drops the reply in flight, e.g. when the panel closes or a new conversation starts. */
  const abort = useCallback(() => {
    generation.current++;
    // The server may have stored the question before the abort landed.
    if (abortRun.current) void reload();
    abortRun.current?.();
    abortRun.current = null;
    setRun(null);
  }, [reload]);

  useEffect(() => () => {
    generation.current++;
    abortRun.current?.();
  }, []);

  // Opening or leaving a talk drops the reply in flight; the stored history stays.
  const firstScope = useRef(scope);
  useEffect(() => {
    if (firstScope.current === scope) return;
    firstScope.current = scope;
    abort();
  }, [scope, abort]);

  const send = useCallback(
    async (content: string) => {
      const gen = ++generation.current;
      const live = () => generation.current === gen;
      const patch = (changes: Partial<Run>) => live() && setRun((current) => current && { ...current, ...changes });
      let failed = false;
      const fail = (message: string) => {
        failed = true;
        patch({ status: "error", error: message });
      };

      setRun({ question: content, status: "waiting", text: "", citations: [] });
      let id = conversationId;
      if (id === null) {
        try {
          id = (await createConversation(campaignId, talkWith)).id;
        } catch (error) {
          fail(error instanceof Error ? error.message : "Couldn’t start a conversation.");
          return;
        }
        if (!live()) return;
        setSelected(id);
      }

      // The tool runs with the reply's citations, which arrive before it.
      const cited: Citation[] = [];
      let action: NonNullable<Message["action"]> | undefined;
      const sending = sendMessage(campaignId, id, content, {
        onSearched: (searched) => patch({ status: "streaming", searched }),
        onText: (text) => patch({ status: "streaming", text }),
        onCitation: (citation) => {
          cited.push(citation);
          if (live()) setRun((current) => current && { ...current, citations: [...current.citations, citation] });
        },
        onDrafting: (drafting) => patch({ status: "streaming", drafting }),
        onRefused: () => patch({ refused: true }),
        onTruncated: () => patch({ truncated: true }),
        onFiltered: () => patch({ filtered: true }),
        onToolCall: async (call) => {
          if (!live()) return;
          // Several drafts in one reply read as one line: "Drafted Yae. Drafted Eihei."
          const ran = await runTool(call, cited);
          if (!live()) return;
          action = action ? { text: `${action.text} ${ran.text}`, failed: action.failed || ran.failed } : ran;
          const line = action;
          patch({ action: line });
          if (call.messageId) setActions((known) => ({ ...known, [call.messageId!]: line }));
        },
        onError: fail,
      }, talkSecret ? [{ description: "npc_secret", value: "on" }] : []);
      abortRun.current = sending.abort;
      await sending.done;
      if (live()) abortRun.current = null;
      if (failed || !live()) return;
      patch({ status: "done" });
      // Keep the live reply on screen until the stored one has loaded, so nothing flickers.
      await reload();
      if (live()) setRun(null);
    },
    [campaignId, conversationId, reload, runTool, talkWith, talkSecret, setSelected],
  );

  const newConversation = useCallback(() => {
    abort();
    setSelected(null);
  }, [abort, setSelected]);

  /** Drops the failed run and hands its question back for editing. */
  const editLast = useCallback(() => {
    const question = run?.status === "error" ? run.question : "";
    setRun(null);
    return question;
  }, [run]);

  const messages: Message[] = (history.data ?? []).map((message) =>
    actions[message.id] ? { ...message, action: actions[message.id] } : message,
  );
  if (run) {
    messages.push({ id: "live-question", role: "user", content: run.question, citations: [] });
    if (run.status !== "error") {
      messages.push({
        id: "live-reply",
        role: "assistant",
        content: run.text,
        citations: run.citations,
        searched: run.searched,
        refused: run.refused,
        truncated: run.truncated,
        filtered: run.filtered,
        action: run.action,
        drafting: run.drafting,
        phase: run.status,
      });
    }
  }

  return {
    messages,
    /** The history is still loading for an existing conversation. */
    loading: (!talk && conversations.isPending) || (conversationId !== null && history.isPending),
    sending: run !== null && run.status !== "error",
    error: run?.status === "error" ? run.error : undefined,
    empty: messages.length === 0,
    canReset: conversationId !== null || run !== null,
    send,
    retry: () => (run ? send(run.question) : undefined),
    editLast,
    abort,
    newConversation,
  };
}
