import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "../../../lib/api";
import type { Citation, Message } from "../model/types";

/** docs/api-contract.md → Assistant. Stays inside api/ (ADR-0015).
 *  shortcut: written by hand; generate it from openapi.json once the type generator lands. */
type ConversationDto = {
  id: number;
  campaignId: string;
  mode: string;
  startedAt: string;
  /** Set on a talk with that NPC (ADR-0051). */
  characterId: number | null;
  firstLine: string | null;
  lastLine: string | null;
  lines: number;
  checks: number;
};

/** One past talk with an NPC, as its Talks tab lists it. */
export type TalkSummary = {
  id: number;
  startedAt: Date;
  firstLine: string | null;
  lastLine: string | null;
  lines: number;
  checks: number;
};

export type CitationDto = {
  label: string;
  /** Both null for a source outside the index, such as a GM's MCP connection. */
  chunkId: number | null;
  documentId: number | null;
  filename: string;
  pageFrom: number | null;
  heading: string | null;
  attribution: string | null;
};

type MessageDto = {
  id: number;
  role: Message["role"];
  content: string;
  createdAt: string;
  toolLabel: string | null;
  refused: boolean;
  truncated: boolean;
  filtered?: boolean;
  citations: CitationDto[];
};

/** Also the shape of the `dm.citation` custom event's value (docs/api-contract.md → Streaming response). */
export const toCitation = (dto: CitationDto): Citation => ({
  label: dto.label,
  documentId: dto.documentId === null ? null : String(dto.documentId),
  filename: dto.filename,
  page: dto.pageFrom,
  heading: dto.heading,
  attribution: dto.attribution,
});

/** The chip label ends " · Drafted <name>" when the reply opened a draft (ADR-0037). */
const DRAFTED = / · (Drafted .+)$/;

const toMessage = (dto: MessageDto): Message => ({
  id: String(dto.id),
  role: dto.role,
  content: dto.content,
  citations: dto.citations.map(toCitation),
  searched: dto.toolLabel ?? undefined,
  refused: dto.refused,
  truncated: dto.truncated,
  filtered: dto.filtered ?? false,
  action: dto.toolLabel?.match(DRAFTED) ? { text: dto.toolLabel.match(DRAFTED)![1], failed: false } : undefined,
});

const conversationsPath = (campaignId: string) => `/campaigns/${encodeURIComponent(campaignId)}/conversations`;

export const messagesPath = (campaignId: string, conversationId: number) =>
  `${conversationsPath(campaignId)}/${conversationId}/messages`;

export const conversationsKey = (campaignId: string) => ["conversations", campaignId] as const;

export const messagesKey = (campaignId: string, conversationId: number) =>
  [...conversationsKey(campaignId), conversationId, "messages"] as const;

/** The campaign's conversations, newest first. */
export function useConversations(campaignId: string) {
  return useQuery({
    queryKey: conversationsKey(campaignId),
    queryFn: async () => (await apiFetch<ConversationDto[]>(conversationsPath(campaignId))).data,
  });
}

export const talksKey = (campaignId: string, characterId: number) => [...conversationsKey(campaignId), "talks", characterId] as const;

/** One NPC's talks, newest first (ADR-0051). */
export function useTalks(campaignId: string, characterId: number | null) {
  return useQuery({
    queryKey: talksKey(campaignId, characterId ?? 0),
    queryFn: async () =>
      (await apiFetch<ConversationDto[]>(`${conversationsPath(campaignId)}?characterId=${characterId}`)).data.map(
        (dto): TalkSummary => ({
          id: dto.id,
          startedAt: new Date(dto.startedAt),
          firstLine: dto.firstLine,
          lastLine: dto.lastLine,
          lines: dto.lines,
          checks: dto.checks,
        }),
      ),
    enabled: characterId !== null,
  });
}

/** A conversation's history; `conversationId` is null before the first send. */
export function useMessages(campaignId: string, conversationId: number | null) {
  return useQuery({
    queryKey: messagesKey(campaignId, conversationId ?? 0),
    queryFn: async () =>
      (await apiFetch<MessageDto[]>(messagesPath(campaignId, conversationId!))).data.map(toMessage),
    enabled: conversationId !== null,
  });
}

/** Starts a conversation with Quillbert, or a talk with the NPC `characterId`. */
export async function createConversation(campaignId: string, characterId: number | null = null) {
  const { data } = await apiFetch<ConversationDto>(conversationsPath(campaignId), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: characterId === null ? "{}" : JSON.stringify({ characterId }),
  });
  return data;
}
