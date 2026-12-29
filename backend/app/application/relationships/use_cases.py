"""Connections between two records of a campaign (#151, ADR-0048)."""

import dataclasses
from typing import Any

from app.domain.cast import Relationship
from app.domain.relationships import Edge, End, EndType, clean_edge
from app.domain.shared import NotFound, ValidationFailed
from app.ports.repositories import (
    CharacterRepo,
    EdgeRepo,
    FactionRepo,
    QuestRepo,
    RegionRepo,
)

# The ends stay: another pair is another connection.
EDITABLE = {"kind", "label"}


class CreateRelationship:
    def __init__(
        self,
        repo: EdgeRepo,
        characters: CharacterRepo,
        factions: FactionRepo,
        quests: QuestRepo,
        regions: RegionRepo,
    ) -> None:
        self._repo = repo
        self._read = {
            EndType.CHARACTER: characters.get,
            EndType.FACTION: factions.get,
            EndType.QUEST: quests.get,
            EndType.REGION: regions.get,
        }

    def execute(
        self,
        *,
        campaign_id: str,
        source: End,
        target: End,
        kind: Relationship = Relationship.NEUTRAL,
        label: str | None = None,
    ) -> Edge:
        edge = clean_edge(Edge(0, campaign_id, source, target, kind, label))
        for end in (edge.source, edge.target):
            # Read through the campaign, so another GM's record is never an end.
            if self._read[end.type](campaign_id, end.id) is None:
                raise ValidationFailed(f"the {end.type.value} is not in this campaign")
        edge.id = self._repo.next_edge_id()
        self._repo.add(edge)
        return edge


class ListRelationships:
    def __init__(self, repo: EdgeRepo) -> None:
        self._repo = repo

    def execute(self, *, campaign_id: str) -> list[Edge]:
        return self._repo.list(campaign_id)


class UpdateRelationship:
    """Changes only the fields given; a label given as None is cleared."""

    def __init__(self, repo: EdgeRepo) -> None:
        self._repo = repo

    def execute(
        self, *, campaign_id: str, edge_id: int, changes: dict[str, Any]
    ) -> Edge:
        unknown = changes.keys() - EDITABLE
        if unknown:
            raise ValidationFailed(f"cannot change {', '.join(sorted(unknown))}")
        if "kind" in changes and changes["kind"] is None:
            raise ValidationFailed("kind cannot be cleared")
        current = self._repo.get(campaign_id, edge_id)
        if current is None:
            raise NotFound("connection not found")
        edge = clean_edge(dataclasses.replace(current, **changes))
        self._repo.update(edge)
        return edge


class DeleteRelationship:
    def __init__(self, repo: EdgeRepo) -> None:
        self._repo = repo

    def execute(self, *, campaign_id: str, edge_id: int) -> None:
        if self._repo.remove(campaign_id, edge_id) is None:
            raise NotFound("connection not found")
