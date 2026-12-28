import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "../../../lib/api";
import { splitTags, type Session, type SessionDraft } from "../model/types";

/** The backend's session (docs/api-contract.md → Sessions). Stays inside api/ (ADR-0015).
 *  shortcut: written by hand; generate it from openapi.json once the type generator lands (#153). */
type SessionDto = {
  id: number;
  title: string;
  playedOn: string;
  duration: string | null;
  tags: string[];
  summary: string | null;
  log: string | null;
};

const toSession = (dto: SessionDto): Session => ({
  id: String(dto.id),
  title: dto.title,
  playedOn: dto.playedOn,
  duration: dto.duration ?? "",
  tags: dto.tags,
  summary: dto.summary ?? "",
  log: dto.log ?? "",
});

/** The body for POST and PATCH alike: blank text is sent as null, which a PATCH reads as "clear". */
export const toSessionBody = (draft: SessionDraft) => ({
  title: draft.title.trim(),
  playedOn: draft.playedOn,
  duration: draft.duration.trim() || null,
  tags: splitTags(draft.tags),
  summary: draft.summary.trim() || null,
  log: draft.log.trim() || null,
});

export const sessionsKey = (campaignId: string) => ["sessions", campaignId] as const;

export const sessionPath = (campaignId: string, id?: string) =>
  `/campaigns/${encodeURIComponent(campaignId)}/sessions${id ? `/${encodeURIComponent(id)}` : ""}`;

/** The campaign's sessions, most recently played first. */
export const fetchSessions = async (campaignId: string) => (await apiFetch<SessionDto[]>(sessionPath(campaignId))).data.map(toSession);

export function useSessions(campaignId: string) {
  return useQuery({ queryKey: sessionsKey(campaignId), queryFn: () => fetchSessions(campaignId) });
}

/** Creates the session when `id` is null, otherwise replaces its editable fields. */
export const saveSession = async (campaignId: string, id: string | null, draft: SessionDraft) =>
  toSession(
    (
      await apiFetch<SessionDto>(sessionPath(campaignId, id ?? undefined), {
        method: id ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(toSessionBody(draft)),
      })
    ).data,
  );

/** Replaces the summary alone, so nothing else on the page is saved along with it. */
export async function saveSummary(campaignId: string, id: string, summary: string) {
  await apiFetch(sessionPath(campaignId, id), {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ summary }),
  });
}

export async function deleteSession(campaignId: string, id: string) {
  await apiFetch(sessionPath(campaignId, id), { method: "DELETE" });
}
