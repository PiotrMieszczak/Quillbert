import dataclasses

from app.domain.maps import Map, Marker, TargetType
from app.domain.shared import NotFound


class InMemoryMapRepo:
    def __init__(self) -> None:
        self._rows: dict[tuple[type, int], Map | Marker] = {}
        self._next_id = 1

    def next_id(self, kind: type) -> int:
        ident = self._next_id
        self._next_id += 1
        return ident

    def add(self, entity: Map | Marker) -> None:
        self._rows[type(entity), entity.id] = dataclasses.replace(entity)

    def get(self, kind, campaign_id: str, entity_id: int):
        entity = self._rows.get((kind, entity_id))
        if entity is None or entity.campaign_id != campaign_id:
            return None
        return dataclasses.replace(entity)

    def update(self, entity: Map | Marker) -> None:
        if self.get(type(entity), entity.campaign_id, entity.id) is None:
            raise NotFound("not found")
        self._rows[type(entity), entity.id] = dataclasses.replace(entity)

    def remove(self, kind, campaign_id: str, entity_id: int):
        entity = self.get(kind, campaign_id, entity_id)
        if entity is None:
            return None
        del self._rows[kind, entity_id]
        # What the foreign keys do in PostgreSQL.
        for key, row in list(self._rows.items()):
            if kind is Map and isinstance(row, Marker) and row.map_id == entity_id:
                del self._rows[key]
        return entity

    def _of(self, kind, campaign_id: str) -> list:
        mine = [
            dataclasses.replace(row)
            for (row_kind, _), row in self._rows.items()
            if row_kind is kind and row.campaign_id == campaign_id
        ]
        return sorted(mine, key=lambda row: row.id)

    def list_maps(self, campaign_id: str) -> list[Map]:
        return sorted(self._of(Map, campaign_id), key=lambda m: m.sort_key)

    def list_markers(self, campaign_id: str, map_id: int | None = None) -> list[Marker]:
        markers = self._of(Marker, campaign_id)
        return [m for m in markers if map_id is None or m.map_id == map_id]

    def list_tags(self, campaign_id: str) -> list[str]:
        return sorted({t for m in self._of(Marker, campaign_id) for t in m.tags})

    def clear_links(
        self, campaign_id: str, target_type: TargetType, target_id: int
    ) -> None:
        for row in self._rows.values():
            if (
                isinstance(row, Marker)
                and row.campaign_id == campaign_id
                and row.target_type == target_type
                and row.target_id == target_id
            ):
                row.target_type = row.target_id = None
