"""Everything the mind map draws, in one read (#304, ADR-0050)."""

from collections.abc import Mapping
from dataclasses import dataclass
from enum import StrEnum

from app.application.relationships.names import EVERYONE
from app.domain.cast import Relationship
from app.domain.quests import QuestStatus
from app.domain.regions import RegionKind
from app.domain.relationships import Edge, End, EndType, Spot
from app.ports.repositories import (
    CharacterRepo,
    EdgeRepo,
    FactionRepo,
    QuestRepo,
    RegionRepo,
)


class LinkKind(StrEnum):
    """A link that is a field of a quest or a place (ADR-0048 decision 2). It reads
    from `source`, the record that holds the field, to `target`."""

    GIVER = "giver"
    PLACE = "place"
    SUBQUEST = "subquest"
    INSIDE = "inside"


@dataclass(frozen=True)
class Node:
    """GM notes and secrets are never on it (DEC-004)."""

    end: End
    name: str
    is_player: bool = False
    role: str | None = None
    # How a character or faction stands to the party.
    relationship: Relationship | None = None
    status: QuestStatus | None = None
    region_kind: RegionKind | None = None
    # None until the GM arranges the map.
    spot: Spot | None = None


@dataclass(frozen=True)
class Link:
    source: End
    target: End
    kind: LinkKind


@dataclass(frozen=True)
class Graph:
    nodes: list[Node]
    edges: list[Edge]
    links: list[Link]


class GetGraph:
    def __init__(
        self,
        edges: EdgeRepo,
        characters: CharacterRepo,
        factions: FactionRepo,
        quests: QuestRepo,
        regions: RegionRepo,
    ) -> None:
        self._edges = edges
        self._characters = characters
        self._factions = factions
        self._quests = quests
        self._regions = regions

    def execute(self, *, campaign_id: str) -> Graph:
        spots = self._edges.spots(campaign_id)
        cast = self._characters.page(
            campaign_id,
            is_player=None,
            relationship=None,
            name_contains=None,
            after=None,
            limit=EVERYONE,
        )
        quests = self._quests.list(campaign_id)
        regions = self._regions.list(campaign_id)
        nodes = [
            Node(
                end := End(EndType.CHARACTER, c.id),
                c.name,
                is_player=c.is_player,
                role=c.role,
                relationship=Relationship(c.relationship),
                spot=spots.get(end),
            )
            for c in cast
        ]
        nodes += [
            Node(
                end := End(EndType.FACTION, f.id),
                f.name,
                relationship=Relationship(f.relationship),
                spot=spots.get(end),
            )
            for f in self._factions.list(campaign_id)
        ]
        nodes += [
            Node(
                end := End(EndType.QUEST, q.id),
                q.title,
                status=QuestStatus(q.status),
                spot=spots.get(end),
            )
            for q in quests
        ]
        nodes += [
            Node(
                end := End(EndType.REGION, r.id),
                r.name,
                region_kind=r.kind,
                spot=spots.get(end),
            )
            for r in regions
        ]
        links = []
        for q in quests:
            quest = End(EndType.QUEST, q.id)
            for kind, type_, target in (
                (LinkKind.GIVER, EndType.CHARACTER, q.giver_character_id),
                (LinkKind.PLACE, EndType.REGION, q.region_id),
                (LinkKind.SUBQUEST, EndType.QUEST, q.parent_quest_id),
            ):
                if target is not None:
                    links.append(Link(quest, End(type_, target), kind))
        for r in regions:
            if r.parent_region_id is not None:
                inside = End(EndType.REGION, r.parent_region_id)
                links.append(Link(End(EndType.REGION, r.id), inside, LinkKind.INSIDE))
        # A connection whose record went at the same moment (ADR-0048 NEG-003).
        known = {node.end for node in nodes}
        edges = [
            e
            for e in self._edges.list(campaign_id)
            if e.source in known and e.target in known
        ]
        return Graph(nodes, edges, links)


class ArrangeGraph:
    """Keeps where the GM put records on the mind map. A record that is not in the
    campaign, such as one just deleted in another tab, is left out."""

    def __init__(self, repo: EdgeRepo, graph: GetGraph) -> None:
        self._repo = repo
        self._graph = graph

    def execute(self, *, campaign_id: str, spots: Mapping[End, Spot]) -> None:
        known = {
            node.end for node in self._graph.execute(campaign_id=campaign_id).nodes
        }
        self._repo.arrange(
            campaign_id, {end: spot for end, spot in spots.items() if end in known}
        )
