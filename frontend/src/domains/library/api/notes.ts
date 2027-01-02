import { type QueryClient, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, apiFetch } from "../../../lib/api";
import type { LibraryDocument, SavedNote } from "../model/types";
import { documentsKey, toDocument, type DocumentDto } from "./documents";

/** A note is a document too, with its text (docs/api-contract.md → Notes). */
type NoteDto = DocumentDto & { title: string; text: string; savedAt: string };
type Writing = Pick<SavedNote, "title" | "text">;

const toNote = (dto: NoteDto): SavedNote => ({ id: String(dto.id), title: dto.title, text: dto.text, savedAt: dto.savedAt });

const notesPath = (campaignId: string) => `/campaigns/${encodeURIComponent(campaignId)}/notes`;
const notePath = (campaignId: string, id: string) => `${notesPath(campaignId)}/${encodeURIComponent(id)}`;
const noteKey = (campaignId: string, id: string) => ["note", campaignId, id] as const;
const json = (method: string, { title, text }: Writing) => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title, text }) });

export const fetchNote = async (campaignId: string, id: string) => toNote((await apiFetch<NoteDto>(notePath(campaignId, id))).data);

/** A saved note with its whole text. Its id names one version, so it never changes once read. */
export function useNote(campaignId: string, id: string) {
  return useQuery({
    queryKey: noteKey(campaignId, id),
    queryFn: () => fetchNote(campaignId, id),
    staleTime: Infinity,
    retry: (count, error) => !(error instanceof ApiError && error.status === 404) && count < 3,
  });
}

/** Puts a just saved note where the page and the list read it, so neither waits for the server. */
function keep(client: QueryClient, campaignId: string, dto: NoteDto, replaced?: string) {
  client.setQueryData(noteKey(campaignId, String(dto.id)), toNote(dto));
  client.setQueryData<LibraryDocument[]>(documentsKey({ campaignId }), (rows) => rows && [...rows.filter(({ id }) => id !== String(dto.id) && id !== replaced), toDocument(dto)]);
  return toNote(dto);
}

/** Saves a new note. `duplicate`: the campaign already had this very note. */
export function useSaveNote(campaignId: string) {
  const client = useQueryClient();
  return async (note: Writing) => {
    const { status, data } = await apiFetch<NoteDto>(notesPath(campaignId), json("POST", note));
    return { note: keep(client, campaignId, data), duplicate: status === 200 };
  };
}

/** Replaces a note. The new version has a new id; the old one is gone. */
export function useEditNote(campaignId: string) {
  const client = useQueryClient();
  return async (id: string, note: Writing) => keep(client, campaignId, (await apiFetch<NoteDto>(notePath(campaignId, id), json("PUT", note))).data, id);
}
