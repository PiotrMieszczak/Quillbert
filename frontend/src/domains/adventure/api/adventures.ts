import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { apiFetch } from "../../../lib/api";
import { documentsKey } from "../../library";
import { questsKey } from "../../quests";
import type { HookKind } from "../model/types";
import { ADVENTURE_TEXT, isSavedId, sceneName, type Adventure, type AdventureDraft, type AdventureStatus } from "../model/written";

/** The backend's adventure (docs/api-contract.md → Adventures). Stays inside api/ (ADR-0015).
 *  shortcut: written by hand; generate it from openapi.json once the type generator lands (#153). */
export type AdventureDto = {
  id: number;
  title: string;
  status: AdventureStatus;
  regionId: number | null;
  sourceDocumentId: number | null;
  endings: string[];
  hooks: { id: number; text: string; kind: HookKind; motivation: string | null; isProactive: boolean }[];
  scenes: { id: number; title: string; purpose: string | null; summary: string | null; readAloud: string | null; gmNotes: string | null; regionId: number | null; isOptional: boolean }[];
  characters: { id: number; role: string | null }[];
  factions: { id: number; role: string | null }[];
} & Record<(typeof ADVENTURE_TEXT)[number], string | null>;

const idOf = (value: number | null) => (value === null ? null : String(value));
const numberOf = (value: string | null) => (value === null ? null : Number(value));
const textOf = (value: string) => value.trim() || null;
/** An item that is not saved yet goes without an id. */
const itemId = (id: string) => (isSavedId(id) ? { id: Number(id) } : {});

export const toAdventure = (dto: AdventureDto): Adventure => ({
  id: String(dto.id),
  title: dto.title,
  status: dto.status,
  regionId: idOf(dto.regionId),
  sourceId: idOf(dto.sourceDocumentId),
  endings: dto.endings,
  hooks: dto.hooks.map((hook) => ({ ...hook, id: String(hook.id), motivation: hook.motivation ?? "" })),
  scenes: dto.scenes.map((scene) => ({
    id: String(scene.id),
    title: scene.title,
    purpose: scene.purpose ?? "",
    summary: scene.summary ?? "",
    readAloud: scene.readAloud ?? "",
    gmNotes: scene.gmNotes ?? "",
    regionId: idOf(scene.regionId),
    isOptional: scene.isOptional,
  })),
  characters: dto.characters.map(({ id, role }) => ({ id: String(id), role: role ?? "" })),
  factions: dto.factions.map(({ id, role }) => ({ id: String(id), role: role ?? "" })),
  ...(Object.fromEntries(ADVENTURE_TEXT.map((key) => [key, dto[key] ?? ""])) as Pick<Adventure, (typeof ADVENTURE_TEXT)[number]>),
});

/** The body for POST and PATCH alike: the whole adventure, lists in their order. Blank text is
 *  sent as null, which a PATCH reads as "clear"; a hook or ending left empty is not sent. */
export const toAdventureBody = (draft: AdventureDraft) => ({
  title: draft.title.trim(),
  status: draft.status,
  regionId: numberOf(draft.regionId),
  endings: draft.endings.map((ending) => ending.trim()).filter(Boolean),
  hooks: draft.hooks.filter(({ text }) => text.trim()).map((hook) => ({ ...itemId(hook.id), text: hook.text.trim(), kind: hook.kind, motivation: textOf(hook.motivation), isProactive: hook.isProactive })),
  scenes: draft.scenes.map((scene, at) => ({
    ...itemId(scene.id),
    title: sceneName(scene, at),
    purpose: textOf(scene.purpose),
    summary: textOf(scene.summary),
    readAloud: textOf(scene.readAloud),
    gmNotes: textOf(scene.gmNotes),
    regionId: numberOf(scene.regionId),
    isOptional: scene.isOptional,
  })),
  characters: draft.characters.map(({ id, role }) => ({ id: Number(id), role: textOf(role) })),
  factions: draft.factions.map(({ id, role }) => ({ id: Number(id), role: textOf(role) })),
  ...Object.fromEntries(ADVENTURE_TEXT.map((key) => [key, textOf(draft[key])])),
});

export const adventuresKey = (campaignId: string) => ["adventures", campaignId] as const;

const adventurePath = (campaignId: string, id?: string) => `/campaigns/${encodeURIComponent(campaignId)}/adventures${id ? `/${encodeURIComponent(id)}` : ""}`;

/** The campaign's written adventures, newest first, each whole. */
export const fetchAdventures = async (campaignId: string) => (await apiFetch<AdventureDto[]>(adventurePath(campaignId))).data.map(toAdventure);

/** The campaign's written adventures with exactly this title, ignoring case. */
export const adventuresByName = async (campaignId: string, title: string) => (await fetchAdventures(campaignId)).filter((adventure) => adventure.title.toLowerCase() === title.trim().toLowerCase());

export function useAdventures(campaignId: string) {
  return useQuery({ queryKey: adventuresKey(campaignId), queryFn: () => fetchAdventures(campaignId) });
}

/** Everything a saved or deleted adventure changes on screen: the list, the document it is cited
 *  from (ADR-0034), and the quests that were part of it. */
function useRefresh(campaignId: string) {
  const queryClient = useQueryClient();
  return useCallback(async () => {
    void queryClient.invalidateQueries({ queryKey: documentsKey({ campaignId }) });
    void queryClient.invalidateQueries({ queryKey: questsKey(campaignId) });
    await queryClient.invalidateQueries({ queryKey: adventuresKey(campaignId) });
  }, [queryClient, campaignId]);
}

/** Creates the adventure when `id` is null, otherwise replaces it whole. Only a click on Save
 *  comes here (BND-007). */
export function useSaveAdventure(campaignId: string) {
  const refresh = useRefresh(campaignId);
  return async (id: string | null, draft: AdventureDraft) => {
    const { data } = await apiFetch<AdventureDto>(adventurePath(campaignId, id ?? undefined), {
      method: id ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(toAdventureBody(draft)),
    });
    await refresh();
    return toAdventure(data);
  };
}

export function useDeleteAdventure(campaignId: string) {
  const refresh = useRefresh(campaignId);
  return async (id: string) => {
    await apiFetch(adventurePath(campaignId, id), { method: "DELETE" });
    await refresh();
  };
}
