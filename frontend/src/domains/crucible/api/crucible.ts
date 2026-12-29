import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "../../../lib/api";
import type { SrdDifficulty } from "../model/difficulty";
import type { SheetStats } from "../model/prefill";
import type { Combatant, Encounter, EncounterDraft, Fight, Forecast, Posture } from "../model/types";

/** The backend's encounter (docs/api-contract.md → Crucible). Stays inside api/ (ADR-0015).
 *  shortcut: written by hand; generate it from openapi.json once the type generator lands (#153). */
type EncounterDto = { id: number; name: string; posture: Posture; baseSeed: number; engineVersion: string; combatants: Combatant[] };

const toEncounter = (dto: EncounterDto): Encounter => ({ ...dto, id: String(dto.id) });

const base = (campaignId: string) => `/campaigns/${encodeURIComponent(campaignId)}`;
const encounterPath = (campaignId: string, id?: string) => `${base(campaignId)}/encounters${id ? `/${encodeURIComponent(id)}` : ""}`;
const json = (method: string, body: object): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export const encountersKey = (campaignId: string) => ["crucible", "encounters", campaignId] as const;

/** Saved encounters, the last changed first. */
export function useEncounters(campaignId: string) {
  return useQuery({
    queryKey: encountersKey(campaignId),
    queryFn: async () => (await apiFetch<EncounterDto[]>(encounterPath(campaignId))).data.map(toEncounter),
  });
}

/** Saves the setup: a new encounter when `id` is null. Only ever the GM's click (BND-007). */
export async function saveEncounter(campaignId: string, id: string | null, draft: EncounterDraft) {
  const body = { name: draft.name.trim(), posture: draft.posture, combatants: draft.combatants };
  const { data } = await apiFetch<EncounterDto>(encounterPath(campaignId, id ?? undefined), json(id ? "PATCH" : "POST", id ? body : { ...body, baseSeed: draft.baseSeed }));
  return toEncounter(data);
}

export async function deleteEncounter(campaignId: string, id: string) {
  await apiFetch(encounterPath(campaignId, id), { method: "DELETE" });
}

/** A saved encounter is run from what is stored; anything else from what is on screen. */
export async function runForecast(campaignId: string, savedId: string | null, draft: EncounterDraft) {
  const path = savedId ? `${encounterPath(campaignId, savedId)}/forecast` : `${base(campaignId)}/crucible/forecast`;
  const body = savedId ? {} : { combatants: draft.combatants, posture: draft.posture, seed: draft.baseSeed };
  return (await apiFetch<Forecast>(path, json("POST", body))).data;
}

export async function runReplay(campaignId: string, savedId: string | null, draft: EncounterDraft, index: number) {
  const path = savedId ? `${encounterPath(campaignId, savedId)}/replay` : `${base(campaignId)}/crucible/replay`;
  const body = savedId ? { index } : { combatants: draft.combatants, posture: draft.posture, seed: draft.baseSeed, index };
  return (await apiFetch<Fight>(path, json("POST", body))).data;
}

/** How to size a fight in this campaign's system; null where its open rules do not say. */
export async function fetchDifficulty(campaignId: string) {
  return (await apiFetch<SrdDifficulty | null>(`${base(campaignId)}/crucible/difficulty`)).data;
}

/** The campaign's characters, as far as a fight needs them. */
type CastDto = { id: number; name: string; isPlayer: boolean; level: number | null; role: string | null; portraitUrl: string | null; playerProfile?: { class?: string | null } | null };
export type CastMember = { id: string; name: string; isPlayer: boolean; level: number | null; role: string; portraitUrl: string | null };

export async function fetchCast(campaignId: string): Promise<CastMember[]> {
  const { data } = await apiFetch<{ items: CastDto[] }>(`${base(campaignId)}/characters?limit=200`);
  return data.items.map((c) => ({ id: String(c.id), name: c.name, isPlayer: c.isPlayer, level: c.level, role: c.role ?? "", portraitUrl: c.portraitUrl }));
}

export async function fetchSheet(campaignId: string, id: string) {
  const { data } = await apiFetch<CastDto & { stats: SheetStats }>(`${base(campaignId)}/characters/${encodeURIComponent(id)}`);
  return { id: String(data.id), name: data.name, isPlayer: data.isPlayer, level: data.level, className: data.playerProfile?.class || data.role || "", stats: data.stats ?? {} };
}

export const castKey = (campaignId: string) => ["crucible", "cast", campaignId] as const;

export function useCast(campaignId: string) {
  return useQuery({ queryKey: castKey(campaignId), queryFn: () => fetchCast(campaignId) });
}
