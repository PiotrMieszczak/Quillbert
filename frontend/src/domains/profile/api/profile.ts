import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiBlob, apiFetch } from "../../../lib/api";

/** The caller's settings (docs/api-contract.md → Settings). Stay inside api/ (ADR-0015). */
export type Profile = {
  displayName: string;
  tableName: string | null;
  /** The GM's writing standards, sent after the prompt in every campaign (ADR-0026). */
  styleGuide: string | null;
  email: string | null;
  avatarUrl: string | null;
};

/** Avatars above this are refused before they are sent; the server checks again. */
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
export const STYLE_GUIDE_MAX = 4000;

export const profileKey = ["settings"] as const;

/** The signed-in GM's profile. The first read creates it, named from the email. */
export function useProfile() {
  return useQuery({
    queryKey: profileKey,
    queryFn: async () => (await apiFetch<Profile>("/settings")).data,
  });
}

/** Writes return the whole profile; put it in the cache so every avatar updates at once. */
export function useSetProfile() {
  const queryClient = useQueryClient();
  return (profile: Profile) => queryClient.setQueryData(profileKey, profile);
}

export async function updateProfile(changes: { displayName?: string; tableName?: string | null; styleGuide?: string | null }) {
  const { data } = await apiFetch<Profile>("/settings", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(changes),
  });
  return data;
}

export async function uploadAvatar(file: File) {
  const form = new FormData();
  form.append("file", file);
  return (await apiFetch<Profile>("/settings/avatar", { method: "POST", body: form })).data;
}

export async function removeAvatar() {
  return (await apiFetch<Profile>("/settings/avatar", { method: "DELETE" })).data;
}

/** A blob URL for the avatar. `avatarUrl` carries a version, so a cached blob is never stale.
 *  shortcut: blob URLs are not revoked; a GM changes their avatar rarely. */
export function useAvatarImage(avatarUrl: string | null | undefined) {
  return useQuery({
    queryKey: ["avatar", avatarUrl],
    queryFn: async () => URL.createObjectURL(await apiBlob(avatarUrl!)),
    enabled: !!avatarUrl,
    staleTime: Infinity,
  });
}
