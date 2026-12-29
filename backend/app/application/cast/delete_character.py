from app.domain.maps import TargetType
from app.domain.relationships import End, EndType
from app.domain.shared import NotFound
from app.ports.files import FileStore
from app.ports.repositories import (
    AdventureRepo,
    CharacterRepo,
    EdgeRepo,
    MapRepo,
    QuestRepo,
)


class DeleteCharacter:
    def __init__(
        self,
        repo: CharacterRepo,
        files: FileStore,
        maps: MapRepo,
        quests: QuestRepo,
        edges: EdgeRepo,
        adventures: AdventureRepo,
    ) -> None:
        self._repo = repo
        self._files = files
        self._maps = maps
        self._edges = edges
        self._quests = quests
        self._adventures = adventures

    def execute(self, *, campaign_id: str, character_id: int) -> None:
        removed = self._repo.remove(campaign_id, character_id)
        if removed is None:
            raise NotFound("character not found")
        # A map marker linked to it keeps its pin and loses the link (ADR-0032).
        self._maps.clear_links(campaign_id, TargetType.CHARACTER, character_id)
        end = End(EndType.CHARACTER, character_id)
        self._edges.remove_end(campaign_id, end)
        self._adventures.remove_end(campaign_id, end)
        # A quest they gave stays, with no giver.
        self._quests.clear_giver(campaign_id, character_id)
        # The row is gone first, so a failure here leaves a stray file, never a
        # character pointing at a missing one.
        if removed.portrait_key is not None:
            self._files.delete(removed.portrait_key)
