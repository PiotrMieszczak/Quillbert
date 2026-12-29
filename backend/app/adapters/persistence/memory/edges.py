import dataclasses
from collections.abc import Iterable, Mapping

from app.domain.relationships import Edge, End, Spot
from app.domain.shared import Conflict, NotFound


class InMemoryEdgeRepo:
    def __init__(self) -> None:
        self._edges: dict[int, Edge] = {}
        self._next_id = 1
        self._spots: dict[tuple[str, End], Spot] = {}

    def next_edge_id(self) -> int:
        ident = self._next_id
        self._next_id += 1
        return ident

    def add(self, edge: Edge) -> None:
        pair = (edge.campaign_id, edge.source, edge.target)
        if any((e.campaign_id, e.source, e.target) == pair for e in self._all()):
            raise Conflict("these two are already connected")
        self._edges[edge.id] = dataclasses.replace(edge)

    def get(self, campaign_id: str, edge_id: int) -> Edge | None:
        edge = self._edges.get(edge_id)
        if edge is None or edge.campaign_id != campaign_id:
            return None
        return dataclasses.replace(edge)

    def update(self, edge: Edge) -> None:
        if self.get(edge.campaign_id, edge.id) is None:
            raise NotFound("connection not found")
        self._edges[edge.id] = dataclasses.replace(edge)

    def remove(self, campaign_id: str, edge_id: int) -> Edge | None:
        edge = self.get(campaign_id, edge_id)
        if edge is not None:
            del self._edges[edge_id]
        return edge

    def remove_end(self, campaign_id: str, end: End) -> None:
        for edge in self.list(campaign_id):
            if edge.touches(end):
                del self._edges[edge.id]
        self._spots.pop((campaign_id, end), None)

    def list(self, campaign_id: str) -> list[Edge]:
        mine = [e for e in self._all() if e.campaign_id == campaign_id]
        return [dataclasses.replace(e) for e in sorted(mine, key=lambda e: e.id)]

    def spots(self, campaign_id: str) -> dict[End, Spot]:
        return {end: s for (cid, end), s in self._spots.items() if cid == campaign_id}

    def arrange(self, campaign_id: str, spots: Mapping[End, Spot]) -> None:
        self._spots |= {(campaign_id, end): spot for end, spot in spots.items()}

    def _all(self) -> Iterable[Edge]:
        return self._edges.values()
