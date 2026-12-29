import copy
import dataclasses

from app.domain.adventures import Adventure
from app.domain.relationships import End, EndType
from app.domain.shared import NotFound


class InMemoryAdventureRepo:
    def __init__(self) -> None:
        self._adventures: dict[int, Adventure] = {}
        self._next_id = 1
        # Hooks and scenes share one counter; only being unique matters.
        self._next_item_id = 1

    def next_adventure_id(self) -> int:
        ident = self._next_id
        self._next_id += 1
        return ident

    def _numbered(self, items: tuple) -> tuple:
        kept = []
        for item in items:
            if not item.id:
                item = dataclasses.replace(item, id=self._next_item_id)
                self._next_item_id += 1
            kept.append(item)
        return tuple(kept)

    def add(self, adventure: Adventure) -> Adventure:
        saved = dataclasses.replace(
            adventure,
            hooks=self._numbered(adventure.hooks),
            scenes=self._numbered(adventure.scenes),
        )
        self._adventures[saved.id] = saved
        return copy.copy(saved)

    def get(self, campaign_id: str, adventure_id: int) -> Adventure | None:
        adventure = self._adventures.get(adventure_id)
        if adventure is None or adventure.campaign_id != campaign_id:
            return None
        return copy.copy(adventure)

    def update(self, adventure: Adventure) -> Adventure:
        if self.get(adventure.campaign_id, adventure.id) is None:
            raise NotFound("adventure not found")
        return self.add(adventure)

    def link_source(
        self, campaign_id: str, adventure_id: int, document_id: int | None
    ) -> None:
        if self.get(campaign_id, adventure_id) is not None:
            self._adventures[adventure_id].source_document_id = document_id

    def remove(self, campaign_id: str, adventure_id: int) -> Adventure | None:
        adventure = self.get(campaign_id, adventure_id)
        if adventure is not None:
            del self._adventures[adventure_id]
        return adventure

    def list(self, campaign_id: str) -> list[Adventure]:
        mine = [a for a in self._adventures.values() if a.campaign_id == campaign_id]
        return [copy.copy(a) for a in sorted(mine, key=lambda a: -a.id)]

    def remove_end(self, campaign_id: str, end: End) -> None:
        for a in self._adventures.values():
            if a.campaign_id != campaign_id:
                continue
            if end.type is EndType.CHARACTER:
                a.characters = tuple(c for c in a.characters if c.id != end.id)
            if end.type is EndType.FACTION:
                a.factions = tuple(f for f in a.factions if f.id != end.id)
            if end.type is EndType.REGION:
                if a.region_id == end.id:
                    a.region_id = None
                a.scenes = tuple(
                    dataclasses.replace(s, region_id=None)
                    if s.region_id == end.id
                    else s
                    for s in a.scenes
                )
