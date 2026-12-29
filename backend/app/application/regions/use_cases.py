"""Region use cases (#250). A region has no shape of its own to hide, so these return
the entity itself, not a view."""

import dataclasses
from typing import Any

from app.domain.maps import TargetType
from app.domain.regions import Region, clean_region
from app.domain.relationships import End, EndType
from app.domain.shared import NotFound, ValidationFailed
from app.ports.repositories import (
    AdventureRepo,
    EdgeRepo,
    MapRepo,
    QuestRepo,
    RegionRepo,
)

# Fields a region always has: sending null for one is an error, not a clear.
REQUIRED = {"name", "kind", "is_notable", "tags"}
EDITABLE = REQUIRED | {
    "parent_region_id",
    "summary",
    "description",
    "read_aloud",
    "notes",
}


def _check_parent(repo: RegionRepo, region: Region) -> None:
    """The parent is in the same campaign, and walking up from it never reaches the
    region itself."""
    parent_id = region.parent_region_id
    seen = {region.id}
    while parent_id is not None:
        if parent_id in seen:
            raise ValidationFailed("a region cannot be inside a place it contains")
        seen.add(parent_id)
        parent = repo.get(region.campaign_id, parent_id)
        if parent is None:
            raise ValidationFailed("the parent region is not in this campaign")
        parent_id = parent.parent_region_id


class CreateRegion:
    def __init__(self, repo: RegionRepo) -> None:
        self._repo = repo

    def execute(self, *, campaign_id: str, name: str, **fields: Any) -> Region:
        region = clean_region(
            Region(id=0, campaign_id=campaign_id, name=name, **fields)
        )
        _check_parent(self._repo, region)
        # The id is taken only once the region is valid, so a rejected one uses none.
        region.id = self._repo.next_region_id()
        self._repo.add(region)
        return region


class ListRegions:
    def __init__(self, repo: RegionRepo) -> None:
        self._repo = repo

    def execute(self, *, campaign_id: str) -> list[Region]:
        return self._repo.list(campaign_id)


class GetRegion:
    def __init__(self, repo: RegionRepo) -> None:
        self._repo = repo

    def execute(self, *, campaign_id: str, region_id: int) -> Region:
        region = self._repo.get(campaign_id, region_id)
        if region is None:
            raise NotFound("region not found")
        return region


class UpdateRegion:
    """Changes only the fields given; a field given as None is cleared."""

    def __init__(self, repo: RegionRepo) -> None:
        self._repo = repo

    def execute(
        self, *, campaign_id: str, region_id: int, changes: dict[str, Any]
    ) -> Region:
        unknown = changes.keys() - EDITABLE
        if unknown:
            raise ValidationFailed(f"cannot change {', '.join(sorted(unknown))}")
        cleared = sorted(k for k in REQUIRED & changes.keys() if changes[k] is None)
        if cleared:
            raise ValidationFailed(f"{', '.join(cleared)} cannot be cleared")
        current = self._repo.get(campaign_id, region_id)
        if current is None:
            raise NotFound("region not found")
        region = clean_region(dataclasses.replace(current, **changes))
        _check_parent(self._repo, region)
        self._repo.update(region)
        return region


class DeleteRegion:
    def __init__(
        self,
        repo: RegionRepo,
        quests: QuestRepo,
        maps: MapRepo,
        edges: EdgeRepo,
        adventures: AdventureRepo,
    ) -> None:
        self._repo = repo
        self._quests = quests
        self._maps = maps
        self._edges = edges
        self._adventures = adventures

    def execute(self, *, campaign_id: str, region_id: int) -> None:
        # Its places move up to its parent rather than going with it (DEC-006), and
        # its quests keep going, set nowhere.
        if self._repo.remove(campaign_id, region_id) is None:
            raise NotFound("region not found")
        self._quests.clear_region(campaign_id, region_id)
        # A map marker linked to it keeps its pin and loses the link (ADR-0032).
        self._maps.clear_links(campaign_id, TargetType.REGION, region_id)
        end = End(EndType.REGION, region_id)
        self._edges.remove_end(campaign_id, end)
        self._adventures.remove_end(campaign_id, end)
