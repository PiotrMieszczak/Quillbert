import { create } from "zustand";
import { useShallow } from "zustand/react/shallow";
import { emptyQuest, MAX_STEPS, QUEST_STATUSES, type Quest, type QuestDraft, type QuestStatus } from "./types";

/** Text fields Quillbert may fill, with the longest value the quest form takes (ADR-0037).
 *  GM notes are never among them. */
const TEXT_FIELDS = { title: 120, summary: 2000, description: 20000, reward: 2000 } as const;
/** Links named by text, matched to the campaign's records when the card shows. */
const LINK_FIELDS = { parentTitle: 120, giverName: 120 } as const;
export type QuestDraftField = keyof typeof TEXT_FIELDS | keyof typeof LINK_FIELDS | "status" | "stepsTotal";

export const QUEST_DRAFT_LABELS: Record<QuestDraftField, string> = {
  title: "Title",
  status: "Status",
  parentTitle: "Subquest of",
  giverName: "Given by",
  summary: "Summary",
  description: "What the party knows",
  reward: "Reward",
  stepsTotal: "Steps",
};

/** A quest Quillbert drafted: its fields, the parent and giver it named, and where each filled
 *  field came from (the sources' display names; an empty list is an idea). */
export type AssistantQuestDraft = {
  quest: Pick<QuestDraft, "title" | "status" | "summary" | "description" | "reward" | "stepsTotal">;
  parentTitle: string;
  giverName: string;
  sources: Partial<Record<QuestDraftField, string[]>>;
};

/** Checks a call's arguments against the schema the server offered. Anything else is an error,
 *  and nothing opens. `sourceName` turns an `S` label into what the GM reads. */
export function parseQuestDraft(args: unknown, sourceName: (label: string) => string | undefined): AssistantQuestDraft | { error: string } {
  if (typeof args !== "object" || args === null || Array.isArray(args)) return { error: "The draft was not a set of fields." };
  const given = args as Record<string, unknown>;
  // A region is picked on the page; Quillbert drafting places is #254.
  const { stepsDone: _done, giverId: _giver, parentId: _parent, notes: _notes, regionId: _region, ...fields } = emptyQuest();
  const drafted: AssistantQuestDraft = { quest: fields, parentTitle: "", giverName: "", sources: {} };
  for (const [key, value] of Object.entries(given)) {
    if (key === "sources") continue;
    if (key === "status") {
      if (!QUEST_STATUSES.includes(value as QuestStatus)) return { error: `“${String(value)}” is not a quest status.` };
      drafted.quest.status = value as QuestStatus;
    } else if (key === "stepsTotal") {
      if (!Number.isInteger(value) || (value as number) < 0 || (value as number) > MAX_STEPS) return { error: `The draft’s steps must be a whole number from 0 to ${MAX_STEPS}.` };
      drafted.quest.stepsTotal = value as number;
    } else if (key in TEXT_FIELDS || key in LINK_FIELDS) {
      const limit = { ...TEXT_FIELDS, ...LINK_FIELDS }[key as keyof typeof TEXT_FIELDS | keyof typeof LINK_FIELDS];
      if (typeof value !== "string" || value.length > limit) return { error: `The draft’s ${key} is not text of up to ${limit} characters.` };
      if (key in LINK_FIELDS) drafted[key as keyof typeof LINK_FIELDS] = value.trim();
      else drafted.quest[key as keyof typeof TEXT_FIELDS] = value.trim();
    } else {
      return { error: `The draft has a field the quest page doesn’t: ${key}.` };
    }
  }
  if (!drafted.quest.title) return { error: "The draft has no title." };

  const cited = given.sources ?? {};
  if (typeof cited !== "object" || cited === null || Array.isArray(cited)) return { error: "The draft’s sources were not a map." };
  const filled = (Object.keys(QUEST_DRAFT_LABELS) as QuestDraftField[]).filter((field) =>
    field === "status" ? "status" in given : field === "stepsTotal" ? drafted.quest.stepsTotal > 0 : field in LINK_FIELDS ? drafted[field as keyof typeof LINK_FIELDS] !== "" : drafted.quest[field as keyof typeof TEXT_FIELDS] !== "",
  );
  for (const field of filled) {
    const labels = (cited as Record<string, unknown>)[field];
    const names = Array.isArray(labels) ? labels.map((label) => (typeof label === "string" ? sourceName(label) : undefined)) : [];
    // A label the reply never showed is not a source: the field counts as an idea.
    drafted.sources[field] = [...new Set(names.filter((name): name is string => name !== undefined))];
  }
  return drafted;
}

const same = (a: string, b: string) => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

/** The draft as the quest form takes it, with the parent and giver it named matched to the
 *  campaign's quests and people by exact name. A name with no match is reported, never guessed. */
export function resolveQuestDraft(drafted: AssistantQuestDraft, quests: Pick<Quest, "id" | "title">[], people: { id: string; name: string }[]) {
  const parent = drafted.parentTitle ? quests.find((quest) => same(quest.title, drafted.parentTitle)) : undefined;
  const giver = drafted.giverName ? people.find((person) => same(person.name, drafted.giverName)) : undefined;
  const draft: QuestDraft = { ...emptyQuest(drafted.quest.status, parent?.id ?? null), ...drafted.quest, giverId: giver?.id ?? null };
  return {
    draft,
    parentMissing: drafted.parentTitle && !parent ? drafted.parentTitle : null,
    giverMissing: drafted.giverName && !giver ? drafted.giverName : null,
  };
}

type QuestInbox = {
  /** Drafts shown as cards in the chat until created or discarded, keyed by origin: the reply's
   *  message id and the call's id, "57/call_1" (ADR-0037). */
  chat: Record<string, AssistantQuestDraft & { campaignId: string }>;
  /** Quests created from a draft, by origin. */
  created: Record<string, string>;
  /** The draft the Quest Log opens in its create state ("Edit on page"). */
  incoming: { draft: QuestDraft; at: number; campaignId: string; origin: string } | null;
  /** A quest the chat asked the Quest Log to show. */
  show: { id: string; at: number } | null;
  /** The Quest Log has unsaved writing open; nothing may replace it. */
  unsaved: boolean;
};

export const useQuestInbox = create<QuestInbox>(() => ({ chat: {}, created: {}, incoming: null, show: null, unsaved: false }));

/** Shows a quest draft as a card under the reply that drafted it. */
export function putQuestInChat(drafted: AssistantQuestDraft, campaignId: string, messageId: string, callId: string) {
  const origin = `${messageId}/${callId}`;
  useQuestInbox.setState((state) => ({ chat: { ...state.chat, [origin]: { ...drafted, campaignId } } }));
}

/** The quest drafts and created quests under one reply, in the order they were drafted. */
export function useReplyQuestDrafts(messageId: string): string[] {
  return useQuestInbox(
    useShallow((state) => {
      const prefix = `${messageId}/`;
      return [...new Set([...Object.keys(state.chat), ...Object.keys(state.created)])].filter((origin) => origin.startsWith(prefix));
    }),
  );
}

export function dropQuestFromChat(origin: string) {
  useQuestInbox.setState((state) => {
    const { [origin]: _dropped, ...chat } = state.chat;
    return { chat };
  });
}

/** The drafted quest was created: its card shows the saved quest. */
export function recordQuestCreated(origin: string, questId: string) {
  useQuestInbox.setState((state) => {
    const { [origin]: _created, ...chat } = state.chat;
    return { chat, created: { ...state.created, [origin]: questId }, incoming: state.incoming?.origin === origin ? null : state.incoming };
  });
}

/** Hands a draft to the Quest Log. False, and nothing changes, while unsaved writing is open. */
export function offerQuestDraft(draft: QuestDraft, campaignId: string, origin: string): boolean {
  if (useQuestInbox.getState().unsaved) return false;
  useQuestInbox.setState({ incoming: { draft, at: Date.now(), campaignId, origin }, show: null });
  return true;
}

/** Asks the Quest Log to show a quest. False while unsaved writing is open. */
export function showQuest(id: string): boolean {
  if (useQuestInbox.getState().unsaved) return false;
  useQuestInbox.setState({ incoming: null, show: { id, at: Date.now() } });
  return true;
}

export const setQuestsUnsaved = (unsaved: boolean) => useQuestInbox.setState({ unsaved });
export const takeQuestInbox = () => useQuestInbox.setState({ incoming: null, show: null });

/** Drops every quest draft, e.g. when the GM leaves the campaign. */
export function clearQuestDrafts() {
  useQuestInbox.setState({ chat: {}, created: {}, incoming: null, show: null });
}
