import { useQuery } from "@tanstack/react-query";
import { apiBlob, apiFetch } from "../../../lib/api";
import type { MapSummary, Marker } from "../model/types";

// The API's shapes are the model's (camelCase, numeric ids), so no adapter is needed.
// shortcut: typed by hand; generate from openapi.json once the type generator lands (#153).

export const mapsKey = (campaignId: string) => ["maps", campaignId] as const;
export const markersKey = (campaignId: string, mapId: number) => [...mapsKey(campaignId), mapId, "markers"] as const;
export const tagsKey = (campaignId: string) => [...mapsKey(campaignId), "tags"] as const;

const path = (campaignId: string, ...rest: (string | number)[]) =>
  [`/campaigns/${encodeURIComponent(campaignId)}/maps`, ...rest].join("/");

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

const list = <T>(url: string) => async () => (await apiFetch<T[]>(url)).data;

export const listMaps = (campaignId: string) => list<MapSummary>(path(campaignId))();
export const listMarkers = (campaignId: string, mapId: number) => list<Marker>(path(campaignId, mapId, "markers"))();

export const useMaps = (campaignId: string) =>
  useQuery({ queryKey: mapsKey(campaignId), queryFn: list<MapSummary>(path(campaignId)) });

export const useMarkers = (campaignId: string, mapId: number) =>
  useQuery({ queryKey: markersKey(campaignId, mapId), queryFn: list<Marker>(path(campaignId, mapId, "markers")) });

/** Every tag used on the campaign's markers, for the editor to offer. */
export const useTags = (campaignId: string) =>
  useQuery({ queryKey: tagsKey(campaignId), queryFn: list<string>(path(campaignId, "tags")) });

/** A blob URL for the image: an <img> cannot send the bearer token. `imageUrl` carries a version.
 *  shortcut: blob URLs are not revoked; there is one per image version seen in a session. */
export const useMapImage = (imageUrl: string | null) =>
  useQuery({
    queryKey: ["maps", "image", imageUrl],
    queryFn: async () => URL.createObjectURL(await apiBlob(imageUrl!)),
    enabled: imageUrl !== null,
    staleTime: Infinity,
  });

export const createMap = async (campaignId: string, name: string) =>
  (await apiFetch<MapSummary>(path(campaignId), json("POST", { name }))).data;

export const renameMap = async (campaignId: string, mapId: number, name: string) =>
  (await apiFetch<MapSummary>(path(campaignId, mapId), json("PATCH", { name }))).data;

export const deleteMap = (campaignId: string, mapId: number) => apiFetch(path(campaignId, mapId), { method: "DELETE" });

/** Sets the map's image, replacing any earlier one. Markers keep their place. */
export async function uploadMapImage(campaignId: string, mapId: number, file: File) {
  const form = new FormData();
  form.append("file", file);
  return (await apiFetch<MapSummary>(path(campaignId, mapId, "image"), { method: "POST", body: form })).data;
}

/** Creates the marker when `id` is null, otherwise changes only the fields given. */
export const saveMarker = async (campaignId: string, mapId: number, id: number | null, fields: Partial<Omit<Marker, "id">>) =>
  (await apiFetch<Marker>(path(campaignId, mapId, "markers", ...(id === null ? [] : [id])), json(id === null ? "POST" : "PATCH", fields)))
    .data;

export const deleteMarker = (campaignId: string, mapId: number, id: number) =>
  apiFetch(path(campaignId, mapId, "markers", id), { method: "DELETE" });
