import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "../../../lib/api";
import { REGION_TEXT, splitTags, type Region, type RegionDraft, type RegionKind } from "../model/types";

/** The backend's region (docs/api-contract.md → Regions). Stays inside api/ (ADR-0015).
 *  shortcut: written by hand; generate it from openapi.json once the type generator lands (#153). */
export type RegionDto = {
  id: number;
  parentRegionId: number | null;
  name: string;
  kind: RegionKind;
  isNotable: boolean;
  tags: string[];
} & Record<(typeof REGION_TEXT)[number], string | null>;

export const toRegion = (dto: RegionDto): Region => ({
  id: String(dto.id),
  parentId: dto.parentRegionId === null ? null : String(dto.parentRegionId),
  name: dto.name,
  kind: dto.kind,
  isNotable: dto.isNotable,
  tags: dto.tags,
  ...(Object.fromEntries(REGION_TEXT.map((key) => [key, dto[key] ?? ""])) as Pick<Region, (typeof REGION_TEXT)[number]>),
});

/** The body for POST and PATCH alike: blank text is sent as null, which a PATCH reads as "clear". */
export const toRegionBody = (draft: RegionDraft) => ({
  name: draft.name.trim(),
  kind: draft.kind,
  parentRegionId: draft.parentId === null ? null : Number(draft.parentId),
  isNotable: draft.isNotable,
  tags: splitTags(draft.tags),
  ...Object.fromEntries(REGION_TEXT.map((key) => [key, draft[key].trim() || null])),
});

export const regionsKey = (campaignId: string) => ["regions", campaignId] as const;

const regionPath = (campaignId: string, id?: string) =>
  `/campaigns/${encodeURIComponent(campaignId)}/regions${id ? `/${encodeURIComponent(id)}` : ""}`;

const listRegions = async (campaignId: string) => (await apiFetch<RegionDto[]>(regionPath(campaignId))).data.map(toRegion);

/** The campaign's places with exactly this name, ignoring case. */
export const regionsByName = async (campaignId: string, name: string) =>
  (await listRegions(campaignId)).filter((region) => region.name.toLowerCase() === name.toLowerCase());

/** Every place in the campaign, in creation order; the tree and the strips are built from it. */
export function useRegions(campaignId: string) {
  return useQuery({
    queryKey: regionsKey(campaignId),
    queryFn: () => listRegions(campaignId),
  });
}

/** Creates the place when `id` is null, otherwise replaces its editable fields. */
export const saveRegion = async (campaignId: string, id: string | null, draft: RegionDraft) =>
  toRegion(
    (
      await apiFetch<RegionDto>(regionPath(campaignId, id ?? undefined), {
        method: id ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(toRegionBody(draft)),
      })
    ).data,
  );

export async function deleteRegion(campaignId: string, id: string) {
  await apiFetch(regionPath(campaignId, id), { method: "DELETE" });
}
