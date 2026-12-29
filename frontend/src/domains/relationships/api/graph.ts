import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "../../../lib/api";
import type { Relationship } from "../../cast";
import type { QuestStatus } from "../../quests";
import type { RegionKind } from "../../regions";
import type { Graph, LinkKind } from "../model/graph";
import type { Ref, RefType } from "../model/types";
import { connectionsKey, toConnection, toRef, type ConnectionDto, type EndDto } from "./connections";

/** The backend's graph (docs/api-contract.md → Relationships). Stays inside api/ (ADR-0015).
 *  shortcut: written by hand; generate it from openapi.json once the type generator lands (#153). */
type GraphDto = {
  nodes: {
    type: RefType;
    id: number;
    name: string;
    isPlayer: boolean;
    role: string | null;
    relationship: Relationship | null;
    status: QuestStatus | null;
    regionKind: RegionKind | null;
    x: number | null;
    y: number | null;
  }[];
  edges: ConnectionDto[];
  links: { source: EndDto; target: EndDto; kind: LinkKind }[];
};

/** Under the connections' key, so saving a connection anywhere refreshes the map too. */
export const graphKey = (campaignId: string) => [...connectionsKey(campaignId), "graph"] as const;

const path = (campaignId: string) => `/campaigns/${encodeURIComponent(campaignId)}/graph`;

export function useGraph(campaignId: string) {
  return useQuery({
    queryKey: graphKey(campaignId),
    queryFn: async (): Promise<Graph> => {
      const { nodes, edges, links } = (await apiFetch<GraphDto>(path(campaignId))).data;
      return {
        nodes: nodes.map(({ id, x, y, ...node }) => ({ ...node, id: String(id), spot: x === null || y === null ? null : { x, y } })),
        connections: edges.map(toConnection),
        links: links.map(({ source, target, kind }) => ({ source: toRef(source), target: toRef(target), kind })),
      };
    },
  });
}

export async function saveSpots(campaignId: string, spots: (Ref & { x: number; y: number })[]) {
  const body = { spots: spots.map(({ type, id, x, y }) => ({ type, id: Number(id), x, y })) };
  await apiFetch(`${path(campaignId)}/spots`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}
