from app.domain.maps import TargetType
from app.domain.shared import NotFound
from app.ports.files import FileStore
from app.ports.repositories import CharacterRepo, MapRepo


class DeleteCharacter:
    def __init__(self, repo: CharacterRepo, files: FileStore, maps: MapRepo) -> None:
        self._repo = repo
        self._files = files
        self._maps = maps

    def execute(self, *, campaign_id: str, character_id: int) -> None:
        removed = self._repo.remove(campaign_id, character_id)
        if removed is None:
            raise NotFound("character not found")
        # A map marker linked to it keeps its pin and loses the link (ADR-0032).
        self._maps.clear_links(campaign_id, TargetType.CHARACTER, character_id)
        # The row is gone first, so a failure here leaves a stray file, never a
        # character pointing at a missing one.
        if removed.portrait_key is not None:
            self._files.delete(removed.portrait_key)
