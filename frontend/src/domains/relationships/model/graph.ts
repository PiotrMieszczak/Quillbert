import type { Relationship } from "../../cast";
import { STATUS_LABEL, type QuestStatus } from "../../quests";
import { KIND_LABEL, type RegionKind } from "../../regions";
import { kindLabel, recordWord, refKey, sameRef, type Connection, type NamedRecord, type Ref } from "./types";

export type Spot = { x: number; y: number };

export type GraphNode = NamedRecord & {
  role: string | null;
  /** How a character or faction stands to the party. */
  relationship: Relationship | null;
  status: QuestStatus | null;
  regionKind: RegionKind | null;
  /** Where the GM put it; null until they arrange the map. */
  spot: Spot | null;
};

/** A link kept as a field of `source`, a quest or a place, and changed there (ADR-0048). */
export type LinkKind = "giver" | "place" | "subquest" | "inside";
export type Link = { source: Ref; target: Ref; kind: LinkKind };

export type Graph = { nodes: GraphNode[]; connections: Connection[]; links: Link[] };

/** On the line; then how the other end reads on the page of the record that holds the field, and
 *  on the page of the one it points at. */
export const LINK_WORDS: Record<LinkKind, { line: string; onHolder: string; onTarget: string }> = {
  giver: { line: "Gave it", onHolder: "gave this quest", onTarget: "gave it" },
  place: { line: "Set here", onHolder: "where it happens", onTarget: "set here" },
  subquest: { line: "Subquest", onHolder: "main quest", onTarget: "subquest" },
  inside: { line: "Inside", onHolder: "this is inside it", onTarget: "inside this" },
};

/** The line under a record's name: "NPC, enemy of the party", "Quest, in progress". */
export function nodeLine({ relationship, status, regionKind, role, ...record }: GraphNode): string {
  const stands = relationship && relationship !== "neutral" ? { ally: "ally of the party", enemy: "enemy of the party", family: "family of the party", professional: "works with the party" }[relationship] : null;
  const detail = role || (status && STATUS_LABEL[status].toLowerCase()) || (regionKind && KIND_LABEL[regionKind].toLowerCase());
  return [recordWord(record), detail, record.isPlayer ? null : stands].filter(Boolean).join(", ");
}

/** A line on the map: a saved connection, a link kept as a field, or a connection not saved yet. */
export type Line = {
  id: string;
  source: Ref;
  target: Ref;
  words: string;
  /** Null for a link kept as a field: it has no kind, so no colour. */
  kind: Relationship | null;
  draft?: boolean;
  connection?: Connection;
};

export const connectionWords = (kind: Relationship, label: string) => (label ? `${kindLabel(kind)}: ${label}` : kindLabel(kind));

export const linesOf = ({ connections, links }: Graph): Line[] => [
  ...links.map(({ source, target, kind }) => ({ id: `${kind} ${refKey(source)}`, source, target, kind: null, words: LINK_WORDS[kind].line })),
  ...connections.map((connection) => ({
    id: `saved ${connection.id}`,
    source: connection.source,
    target: connection.target,
    kind: connection.kind,
    words: connectionWords(connection.kind, connection.label),
    connection,
  })),
];

/** One record's links kept as fields, as its list of connections shows them. */
export const linksOf = ({ nodes, links }: Graph, self: Ref) =>
  links.flatMap(({ source, target, kind }) => {
    const held = sameRef(source, self);
    if (!held && !sameRef(target, self)) return [];
    const other = nodes.find((node) => sameRef(node, held ? target : source));
    return other ? [{ record: other, how: LINK_WORDS[kind][held ? "onHolder" : "onTarget"] }] : [];
  });
