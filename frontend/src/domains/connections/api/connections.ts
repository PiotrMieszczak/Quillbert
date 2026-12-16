import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "../../../lib/api";

/** The GM's MCP connections (ADR-0031) and the app catalog (#195), per
 *  docs/api-contract.md → MCP servers. Stay inside api/ (ADR-0015). */
export type CatalogEntry = {
  id: string;
  name: string;
  category: string;
  connect: "signin" | "server" | "builtin";
  url: string | null;
  /** null: any tool the server marks read-only can be ticked. */
  allowedTools: string[] | null;
  description: string;
  setupHelp: string;
};

export type Connection = {
  id: number;
  name: string;
  url: string;
  hasToken: boolean;
  tools: string[];
  campaignIds: string[];
  consentedAt: string;
  catalogId: string | null;
  /** What it holds, in the GM's words; the assistant reads it to pick sources. */
  description: string | null;
};

export type Tool = {
  name: string;
  /** The server's own words: shown to the GM, never to the model. */
  description: string;
  readOnly: boolean | null;
  queryArg: string | null;
};

/** No cap on connections: the assistant picks which to ask per question (ADR-0035). */
export const MAX_DESCRIPTION = 200;

export const connectionsKey = ["mcp-servers"] as const;

export function useCatalog() {
  return useQuery({
    queryKey: ["mcp-catalog"],
    queryFn: async () => (await apiFetch<CatalogEntry[]>("/mcp-catalog")).data,
    staleTime: Infinity,
  });
}

export function useConnections() {
  return useQuery({
    queryKey: connectionsKey,
    queryFn: async () => (await apiFetch<Connection[]>("/mcp-servers")).data,
  });
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export async function addConnection(input: {
  name: string;
  url: string;
  token: string | null;
  consent: boolean;
  catalogId: string | null;
  description: string | null;
}) {
  return (await apiFetch<Connection>("/mcp-servers", json("POST", input))).data;
}

export async function setTools(id: number, tools: string[]) {
  return (await apiFetch<Connection>(`/mcp-servers/${id}`, json("PATCH", { tools }))).data;
}

export async function setDescription(id: number, description: string | null) {
  return (await apiFetch<Connection>(`/mcp-servers/${id}`, json("PATCH", { description }))).data;
}

/** Replaces the saved token; `null` removes it. The token is never read back. */
export async function setToken(id: number, token: string | null) {
  return (await apiFetch<Connection>(`/mcp-servers/${id}`, json("PATCH", { token }))).data;
}

export async function testConnection(id: number) {
  return (await apiFetch<Tool[]>(`/mcp-servers/${id}/test`, { method: "POST" })).data;
}

export async function removeConnection(id: number) {
  await apiFetch<null>(`/mcp-servers/${id}`, { method: "DELETE" });
}

export async function switchConnection(id: number, campaignId: string, on: boolean) {
  await apiFetch<null>(`/mcp-servers/${id}/campaigns/${encodeURIComponent(campaignId)}`, { method: on ? "PUT" : "DELETE" });
}
