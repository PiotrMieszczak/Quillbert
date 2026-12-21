import dataclasses

from app.domain.regions import Region
from app.domain.shared import NotFound


class InMemoryRegionRepo:
    def __init__(self) -> None:
        self._regions: dict[int, Region] = {}
        self._next_id = 1

    def next_region_id(self) -> int:
        ident = self._next_id
        self._next_id += 1
        return ident

    def add(self, region: Region) -> None:
        self._regions[region.id] = dataclasses.replace(region)

    def get(self, campaign_id: str, region_id: int) -> Region | None:
        region = self._regions.get(region_id)
        if region is None or region.campaign_id != campaign_id:
            return None
        return dataclasses.replace(region)

    def update(self, region: Region) -> None:
        if self.get(region.campaign_id, region.id) is None:
            raise NotFound("region not found")
        self._regions[region.id] = dataclasses.replace(region)

    def remove(self, campaign_id: str, region_id: int) -> Region | None:
        region = self.get(campaign_id, region_id)
        if region is None:
            return None
        del self._regions[region_id]
        for other in self._regions.values():
            if other.parent_region_id == region_id:
                other.parent_region_id = region.parent_region_id
        return region

    def list(self, campaign_id: str) -> list[Region]:
        mine = [r for r in self._regions.values() if r.campaign_id == campaign_id]
        return [dataclasses.replace(r) for r in sorted(mine, key=lambda r: r.id)]
