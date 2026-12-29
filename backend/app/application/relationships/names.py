from app.domain.relationships import Edge, End, EndType
from app.ports.repositories import (
    CharacterRepo,
    EdgeRepo,
    FactionRepo,
    QuestRepo,
    RegionRepo,
)

# Far past any real cast; a connection past it is left out of the prompt.
_EVERYONE = 10_000


class ConnectionLines:
    """A campaign's connections in words, for the prompt. GM notes are never read
    (DEC-004)."""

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

    def every(self, campaign_id: str, limit: int) -> list[str]:
        """The newest `limit`, as "Vespera Vale and Malrec Thorne: enemy, rivals"."""
        edges = self._edges.list(campaign_id)[-limit:]
        names = self._names(campaign_id, edges)
        return [
            f"{names[e.source]} and {names[e.target]}: {_how(e)}"
            for e in edges
            if e.source in names and e.target in names
        ]

    def of(self, campaign_id: str, end: End) -> list[str]:
        """One record's, as "Malrec Thorne (enemy, rivals)"."""
        edges = [e for e in self._edges.list(campaign_id) if e.touches(end)]
        names = self._names(campaign_id, edges)
        others = ((e, e.target if e.source == end else e.source) for e in edges)
        return [f"{names[o]} ({_how(e)})" for e, o in others if o in names]

    def _names(self, campaign_id: str, edges: list[Edge]) -> dict[End, str]:
        """Only the kinds of record these edges reach are read."""
        used = {end.type for edge in edges for end in (edge.source, edge.target)}
        names: dict[End, str] = {}
        if EndType.CHARACTER in used:
            cast = self._characters.page(
                campaign_id,
                is_player=None,
                relationship=None,
                name_contains=None,
                after=None,
                limit=_EVERYONE,
            )
            names |= {End(EndType.CHARACTER, c.id): c.name for c in cast}
        if EndType.FACTION in used:
            factions = self._factions.list(campaign_id)
            names |= {End(EndType.FACTION, f.id): f.name for f in factions}
        if EndType.QUEST in used:
            quests = self._quests.list(campaign_id)
            names |= {End(EndType.QUEST, q.id): q.title for q in quests}
        if EndType.REGION in used:
            regions = self._regions.list(campaign_id)
            names |= {End(EndType.REGION, r.id): r.name for r in regions}
        return names


def _how(edge: Edge) -> str:
    return f"{edge.kind.value}, {edge.label}" if edge.label else edge.kind.value
