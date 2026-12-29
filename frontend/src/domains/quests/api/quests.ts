import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "../../../lib/api";
import { QUEST_TEXT, type Quest, type QuestDraft, type QuestStatus } from "../model/types";

/** The backend's quest (docs/api-contract.md → Quests). Stays inside api/ (ADR-0015).
 *  shortcut: written by hand; generate it from openapi.json once the type generator lands (#153). */
export type QuestDto = {
  id: number;
  parentQuestId: number | null;
  title: string;
  status: QuestStatus;
  stepsDone: number;
  stepsTotal: number;
  giverCharacterId: number | null;
  regionId: number | null;
  adventureId: number | null;
} & Record<(typeof QUEST_TEXT)[number], string | null>;

const idOf = (value: number | null) => (value === null ? null : String(value));
const numberOf = (value: string | null) => (value === null ? null : Number(value));

export const toQuest = (dto: QuestDto): Quest => ({
  id: String(dto.id),
  parentId: idOf(dto.parentQuestId),
  title: dto.title,
  status: dto.status,
  stepsDone: dto.stepsDone,
  stepsTotal: dto.stepsTotal,
  giverId: idOf(dto.giverCharacterId),
  regionId: idOf(dto.regionId),
  adventureId: idOf(dto.adventureId),
  ...(Object.fromEntries(QUEST_TEXT.map((key) => [key, dto[key] ?? ""])) as Pick<Quest, (typeof QUEST_TEXT)[number]>),
});

/** The body for POST and PATCH alike: blank text is sent as null, which a PATCH reads as "clear". */
export const toQuestBody = (draft: QuestDraft) => ({
  title: draft.title.trim(),
  status: draft.status,
  parentQuestId: numberOf(draft.parentId),
  stepsDone: Math.min(draft.stepsDone, draft.stepsTotal),
  stepsTotal: draft.stepsTotal,
  giverCharacterId: numberOf(draft.giverId),
  regionId: numberOf(draft.regionId),
  adventureId: numberOf(draft.adventureId),
  ...Object.fromEntries(QUEST_TEXT.map((key) => [key, draft[key].trim() || null])),
});

export const questsKey = (campaignId: string) => ["quests", campaignId] as const;

const questPath = (campaignId: string, id?: string) =>
  `/campaigns/${encodeURIComponent(campaignId)}/quests${id ? `/${encodeURIComponent(id)}` : ""}`;

const listQuests = async (campaignId: string) => (await apiFetch<QuestDto[]>(questPath(campaignId))).data.map(toQuest);

/** The campaign's quests with exactly this title, ignoring case. */
export const questsByName = async (campaignId: string, title: string) =>
  (await listQuests(campaignId)).filter((quest) => quest.title.toLowerCase() === title.toLowerCase());

/** Every quest of the campaign, in creation order. The tabs filter it here, so each tab's
 *  count and a subquest's parent are known without another request. */
export function useQuests(campaignId: string) {
  return useQuery({
    queryKey: questsKey(campaignId),
    queryFn: () => listQuests(campaignId),
  });
}

const send = async (campaignId: string, id: string | null, body: object) =>
  toQuest(
    (
      await apiFetch<QuestDto>(questPath(campaignId, id ?? undefined), {
        method: id ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
    ).data,
  );

/** Creates the quest when `id` is null, otherwise replaces its editable fields. */
export const saveQuest = (campaignId: string, id: string | null, draft: QuestDraft) => send(campaignId, id, toQuestBody(draft));

/** One quick change from the log, such as +1 step or a new status, saved at once. */
export const patchQuest = (campaignId: string, id: string, changes: Partial<Pick<Quest, "status" | "stepsDone">>) =>
  send(campaignId, id, changes);

export async function deleteQuest(campaignId: string, id: string) {
  await apiFetch(questPath(campaignId, id), { method: "DELETE" });
}
