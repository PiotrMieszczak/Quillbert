import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "../../../lib/api";
import type { Relationship } from "../../cast";
import type { Connection, Ref, RefType } from "../model/types";

export type EndDto = { type: RefType; id: number };
/** The backend's relationship (docs/api-contract.md → Relationships). Stays inside api/ (ADR-0015).
 *  shortcut: written by hand; generate it from openapi.json once the type generator lands (#153). */
export type ConnectionDto = { id: number; source: EndDto; target: EndDto; kind: Relationship; label: string | null };

export const toRef = ({ type, id }: EndDto): Ref => ({ type, id: String(id) });
export const toConnection = (dto: ConnectionDto): Connection => ({
  id: String(dto.id),
  source: toRef(dto.source),
  target: toRef(dto.target),
  kind: dto.kind,
  label: dto.label ?? "",
});

export const connectionsKey = (campaignId: string) => ["relationships", campaignId] as const;

const path = (campaignId: string, id?: string) => `/campaigns/${encodeURIComponent(campaignId)}/relationships${id ? `/${encodeURIComponent(id)}` : ""}`;

export const listConnections = async (campaignId: string) => (await apiFetch<ConnectionDto[]>(path(campaignId))).data.map(toConnection);

/** Every connection in the campaign; each record's page picks out its own. */
export function useConnections(campaignId: string) {
  return useQuery({ queryKey: connectionsKey(campaignId), queryFn: () => listConnections(campaignId) });
}

const send = async (url: string, method: string, body: object) =>
  toConnection((await apiFetch<ConnectionDto>(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).data);

const toEnd = ({ type, id }: Ref): EndDto => ({ type, id: Number(id) });

export const createConnection = (campaignId: string, source: Ref, target: Ref, kind: Relationship, label: string) =>
  send(path(campaignId), "POST", { source: toEnd(source), target: toEnd(target), kind, label: label.trim() || null });

export const updateConnection = (campaignId: string, id: string, kind: Relationship, label: string) =>
  send(path(campaignId, id), "PATCH", { kind, label: label.trim() || null });

export async function deleteConnection(campaignId: string, id: string) {
  await apiFetch(path(campaignId, id), { method: "DELETE" });
}
