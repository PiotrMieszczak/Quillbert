import type { Relationship } from "../../cast";

export const REF_TYPES = ["character", "faction", "quest", "region"] as const;
/** What a connection may join (ADR-0048). A region is a "place" to the GM. */
export type RefType = (typeof REF_TYPES)[number];
export type Ref = { type: RefType; id: string };
export type NamedRecord = Ref & { name: string; isPlayer?: boolean };

/** How two records stand to each other. It has no direction: `source` and `target` are only the
 *  order the server keeps the pair in. */
export type Connection = { id: string; source: Ref; target: Ref; kind: Relationship; label: string };

export const MAX_LABEL = 120;

export const refKey = ({ type, id }: Ref) => `${type}:${id}`;
/** The record's own page. */
export const placeOf = ({ type, id, isPlayer }: { type: RefType; id: string; isPlayer?: boolean }) =>
  `${{ character: isPlayer ? "players" : "npcs", faction: "factions", quest: "quests", region: "regions" }[type]}/${id}`;
export const sameRef = (a: Ref, b: Ref) => a.type === b.type && a.id === b.id;

/** The other end of a connection of `self`, or null when it is not one of its connections. */
export const otherEnd = ({ source, target }: Connection, self: Ref) => (sameRef(source, self) ? target : sameRef(target, self) ? source : null);

export const between = (connections: Connection[], a: Ref, b: Ref) => connections.find((connection) => sameRef(otherEnd(connection, a) ?? a, b));

export const recordWord = ({ type, isPlayer }: { type: RefType; isPlayer?: boolean }) =>
  ({ character: isPlayer ? "Player character" : "NPC", faction: "Faction", quest: "Quest", region: "Place" })[type];

export const kindLabel = (kind: Relationship) => kind.charAt(0).toUpperCase() + kind.slice(1);
