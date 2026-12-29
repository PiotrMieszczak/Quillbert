import { useQuery } from "@tanstack/react-query";
import { ApiError, apiBlob, apiFetch } from "../../../lib/api";
import {
  PROFILE_FIELDS,
  type Character,
  type CharacterDetail,
  type CharacterDraft,
  type Relationship,
  type Stats,
} from "../model/types";

type ProfileDto = Record<(typeof PROFILE_FIELDS)[number], string | null>;

/** The backend's character list row (docs/api-contract.md → Characters). Stays inside api/ (ADR-0015).
 *  shortcut: written by hand; generate it from openapi.json once the type generator lands (#153). */
export type CharacterDto = {
  id: number;
  name: string;
  isPlayer: boolean;
  relationship: Relationship;
  role: string | null;
  level: number | null;
  location: string | null;
  tags: string[];
  portraitUrl: string | null;
  playerProfile: Partial<ProfileDto> | null;
};

type CharacterPageDto = { items: CharacterDto[]; nextCursor: string | null };

export const toCharacter = (dto: CharacterDto): Character => ({
  id: String(dto.id),
  name: dto.name,
  role: dto.role ?? "",
  level: dto.level,
  relationship: dto.relationship,
  location: dto.location,
  tags: dto.tags,
  portraitUrl: dto.portraitUrl,
  player: dto.isPlayer
    ? {
        playerName: dto.playerProfile?.playerName ?? "",
        class: dto.playerProfile?.class ?? "",
        race: dto.playerProfile?.race ?? "",
      }
    : null,
});

export type CharacterFilter = { isPlayer: boolean; relationship?: Relationship | null };

export const charactersKey = (campaignId: string) => ["cast", "characters", campaignId] as const;

/** A campaign's NPCs or player characters, by name. The server filters by relationship.
 *  shortcut: the first 200 only; follow `nextCursor` when a campaign outgrows one page. */
export function useCharacters(campaignId: string, { isPlayer, relationship = null }: CharacterFilter) {
  return useQuery({
    queryKey: [...charactersKey(campaignId), isPlayer, relationship],
    queryFn: async () => {
      const query = new URLSearchParams({ isPlayer: String(isPlayer), limit: "200" });
      if (relationship) query.set("relationship", relationship);
      const path = `/campaigns/${encodeURIComponent(campaignId)}/characters?${query}`;
      return (await apiFetch<CharacterPageDto>(path)).data.items.map(toCharacter);
    },
  });
}

/** The campaign's characters with exactly this name, ignoring case; NPCs and players alike. */
export async function charactersByName(campaignId: string, name: string): Promise<Character[]> {
  const query = new URLSearchParams({ q: name, limit: "200" });
  const { data } = await apiFetch<CharacterPageDto>(`/campaigns/${encodeURIComponent(campaignId)}/characters?${query}`);
  return data.items.map(toCharacter).filter((character) => character.name.toLowerCase() === name.toLowerCase());
}

/** The detail adds what a card does not show (docs/api-contract.md → Characters). */
export type CharacterDetailDto = CharacterDto & {
  portraitGenerated: boolean;
  disposition: string | null;
  species: string | null;
  appearance: string | null;
  voice: string | null;
  lastSeen: string | null;
  quote: string | null;
  notes: string | null;
  bio: string | null;
  stats: Stats;
};

const profileOf = (dto: Partial<ProfileDto> | null) =>
  Object.fromEntries(PROFILE_FIELDS.map((key) => [key, dto?.[key] ?? ""])) as CharacterDraft["profile"];

export const toDetail = (dto: CharacterDetailDto): CharacterDetail => ({
  id: String(dto.id),
  name: dto.name,
  isPlayer: dto.isPlayer,
  relationship: dto.relationship,
  role: dto.role ?? "",
  level: dto.level,
  location: dto.location ?? "",
  disposition: dto.disposition ?? "",
  species: dto.species ?? "",
  appearance: dto.appearance ?? "",
  voice: dto.voice ?? "",
  lastSeen: dto.lastSeen ?? "",
  tags: dto.tags,
  quote: dto.quote ?? "",
  notes: dto.notes ?? "",
  bio: dto.bio ?? "",
  stats: dto.stats,
  portraitUrl: dto.portraitUrl,
  portraitGenerated: dto.portraitGenerated ?? false,
  profile: profileOf(dto.playerProfile),
});

const blankToNull = (value: string) => value.trim() || null;

/** The body for POST and PATCH alike: blank text is sent as null, which a PATCH reads as "clear".
 *  An NPC sends no profile: the API refuses one. */
export const toBody = (draft: CharacterDraft) => ({
  name: draft.name.trim(),
  isPlayer: draft.isPlayer,
  relationship: draft.relationship,
  role: blankToNull(draft.role),
  level: draft.level,
  location: blankToNull(draft.location),
  disposition: blankToNull(draft.disposition),
  species: blankToNull(draft.species),
  appearance: blankToNull(draft.appearance),
  voice: blankToNull(draft.voice),
  lastSeen: blankToNull(draft.lastSeen),
  tags: draft.tags,
  quote: blankToNull(draft.quote),
  notes: blankToNull(draft.notes),
  bio: blankToNull(draft.bio),
  stats: draft.stats,
  ...(draft.isPlayer && {
    playerProfile: Object.fromEntries(PROFILE_FIELDS.map((key) => [key, blankToNull(draft.profile[key])])),
  }),
});

const characterPath = (campaignId: string, id?: string) =>
  `/campaigns/${encodeURIComponent(campaignId)}/characters${id ? `/${encodeURIComponent(id)}` : ""}`;

/** One character in full. Its key sits under `charactersKey`, so saving refreshes lists and detail together. */
export function useCharacter(campaignId: string, id: string | null) {
  return useQuery({
    queryKey: [...charactersKey(campaignId), "one", id],
    queryFn: async () => toDetail((await apiFetch<CharacterDetailDto>(characterPath(campaignId, id!))).data),
    enabled: id !== null,
    // Asking again does not bring back a deleted character.
    retry: (failures, error) => failures < 3 && !isMissing(error),
  });
}

/** The address names a character that is not in this campaign. */
export const isMissing = (error: unknown) => error instanceof ApiError && error.status === 404;

/** Creates the character when `id` is null, otherwise replaces its editable fields. `keepStats`
 *  leaves stats out of an edit that did not touch them, so stats saved under an older sheet do not
 *  block renaming the character (ADR-0030 NEG-002). */
export async function saveCharacter(campaignId: string, id: string | null, draft: CharacterDraft, keepStats = false) {
  const { stats, ...rest } = toBody(draft);
  const { data } = await apiFetch<CharacterDetailDto>(characterPath(campaignId, id ?? undefined), {
    method: id ? "PATCH" : "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(id && keepStats ? rest : { ...rest, stats }),
  });
  return toDetail(data);
}

export async function deleteCharacter(campaignId: string, id: string) {
  await apiFetch(characterPath(campaignId, id), { method: "DELETE" });
}

/** Sets the character's portrait, replacing any earlier one. `generated` marks an accepted
 *  generated draft, which the page shows as AI-generated (ADR-0036). */
export async function uploadPortrait(campaignId: string, id: string, file: File, generated = false) {
  const form = new FormData();
  form.append("file", file);
  if (generated) form.append("generated", "true");
  const { data } = await apiFetch<CharacterDetailDto>(`${characterPath(campaignId, id)}/portrait`, {
    method: "POST",
    body: form,
  });
  return toDetail(data);
}

/** A blob URL for a portrait: an <img> cannot send the bearer token. `portraitUrl` carries a
 *  version, so a cached blob is never stale.
 *  shortcut: blob URLs are not revoked; there is one per portrait version seen in a session. */
export function usePortrait(portraitUrl: string | null) {
  return useQuery({
    queryKey: ["cast", "portrait", portraitUrl],
    queryFn: async () => URL.createObjectURL(await apiBlob(portraitUrl!)),
    enabled: portraitUrl !== null,
    staleTime: Infinity,
  });
}

export type PortraitPrompt = { description: string; style: string; styles: string[] };

/** A starting description built from the character's saved fields; GM notes are left out. */
export function usePortraitPrompt(campaignId: string, id: string | null) {
  return useQuery({
    queryKey: [...charactersKey(campaignId), "portrait-prompt", id],
    queryFn: async () => (await apiFetch<PortraitPrompt>(`${characterPath(campaignId, id!)}/portrait/prompt`)).data,
    enabled: id !== null,
    // Written by the chat model (#234): fetched once per character, again only after a save.
    staleTime: Infinity,
  });
}

/** One generated draft as a File, ready to upload as the portrait. Nothing is saved on the server
 *  until the GM keeps it (ADR-0036). */
export async function generatePortrait(campaignId: string, id: string, description: string, style: string) {
  const { data } = await apiFetch<{ image: string; mediaType: string }>(`${characterPath(campaignId, id)}/portrait/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ description, style }),
  });
  const blob = await (await fetch(data.image)).blob();
  const extension = data.mediaType.split("/")[1] ?? "png";
  return new File([blob], `portrait.${extension}`, { type: data.mediaType });
}
