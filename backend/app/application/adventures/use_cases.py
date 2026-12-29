"""Written adventures (#219, ADR-0054). An adventure has no shape of its own to hide,
so these return the entity itself, not a view."""

import dataclasses
from typing import Any

from app.application.documents import GeneratedSource
from app.domain.adventures import (
    Adventure,
    Names,
    clean_adventure,
    source_filename,
    source_text,
)
from app.domain.shared import NotFound, ValidationFailed
from app.ports.repositories import (
    AdventureRepo,
    CharacterRepo,
    FactionRepo,
    QuestRepo,
    RegionRepo,
)

# Fields an adventure always has: sending null for one is an error, not a clear.
REQUIRED = {
    "title",
    "status",
    "endings",
    "hooks",
    "scenes",
    "characters",
    "factions",
}
EDITABLE = REQUIRED | {
    "premise",
    "background",
    "timeline",
    "level_range",
    "region_id",
    "notes",
}


class _Links:
    """Reads the names an adventure's ids stand for, all from its own campaign."""

    def __init__(
        self, characters: CharacterRepo, factions: FactionRepo, regions: RegionRepo
    ) -> None:
        self._characters = characters
        self._factions = factions
        self._regions = regions

    def names(self, adventure: Adventure) -> Names:
        """Raises ValidationFailed for an id the campaign does not have."""
        campaign_id = adventure.campaign_id
        places = {adventure.region_id, *(s.region_id for s in adventure.scenes)}

        def read(ids, get, what: str) -> dict[int, str]:
            found = {ident: get(campaign_id, ident) for ident in ids}
            if None in found.values():
                raise ValidationFailed(
                    f"the adventure's {what} is not in this campaign"
                )
            return {ident: record.name for ident, record in found.items()}

        return Names(
            characters=read(
                (c.id for c in adventure.characters), self._characters.get, "character"
            ),
            factions=read(
                (f.id for f in adventure.factions), self._factions.get, "faction"
            ),
            regions=read(places - {None}, self._regions.get, "place"),
        )


class _Save:
    def __init__(
        self,
        repo: AdventureRepo,
        characters: CharacterRepo,
        factions: FactionRepo,
        regions: RegionRepo,
        source: GeneratedSource,
    ) -> None:
        self._repo = repo
        self._links = _Links(characters, factions, regions)
        self._source = source

    def _sync(self, adventure: Adventure, names: Names) -> Adventure:
        """Rebuild the adventure's document, so a saved one can be cited (ADR-0034)."""

        def link(document_id: int | None) -> None:
            adventure.source_document_id = document_id
            self._repo.link_source(adventure.campaign_id, adventure.id, document_id)

        self._source.rebuild(
            campaign_id=adventure.campaign_id,
            filename=source_filename(adventure),
            text=lambda: source_text(adventure, names),
            previous=adventure.source_document_id,
            link=link,
        )
        return adventure


def _own(items: tuple, saved: tuple) -> tuple:
    """`items` with an id only where `saved` holds it; any other is a new one, so an id
    can never reach into another adventure."""
    known = {item.id for item in saved}
    kept = []
    for item in items:
        mine = item.id in known
        known.discard(item.id)
        kept.append(item if mine else dataclasses.replace(item, id=0))
    return tuple(kept)


class CreateAdventure(_Save):
    def execute(self, *, campaign_id: str, title: str, **fields: Any) -> Adventure:
        adventure = clean_adventure(
            Adventure(id=0, campaign_id=campaign_id, title=title, **fields)
        )
        names = self._links.names(adventure)
        # The id is taken only once the adventure is valid.
        adventure.id = self._repo.next_adventure_id()
        adventure.hooks = _own(adventure.hooks, ())
        adventure.scenes = _own(adventure.scenes, ())
        return self._sync(self._repo.add(adventure), names)


class ListAdventures:
    def __init__(self, repo: AdventureRepo) -> None:
        self._repo = repo

    def execute(self, *, campaign_id: str) -> list[Adventure]:
        return self._repo.list(campaign_id)


class UpdateAdventure(_Save):
    """Changes only the fields given; a field given as None is cleared. A list is
    replaced whole: an item with a saved id keeps it, one missing is removed, and the
    order given is the order kept."""

    def execute(
        self, *, campaign_id: str, adventure_id: int, changes: dict[str, Any]
    ) -> Adventure:
        unknown = changes.keys() - EDITABLE
        if unknown:
            raise ValidationFailed(f"cannot change {', '.join(sorted(unknown))}")
        cleared = sorted(k for k in REQUIRED & changes.keys() if changes[k] is None)
        if cleared:
            raise ValidationFailed(f"{', '.join(cleared)} cannot be cleared")
        current = self._repo.get(campaign_id, adventure_id)
        if current is None:
            raise NotFound("adventure not found")
        adventure = clean_adventure(dataclasses.replace(current, **changes))
        adventure.hooks = _own(adventure.hooks, current.hooks)
        adventure.scenes = _own(adventure.scenes, current.scenes)
        names = self._links.names(adventure)
        return self._sync(self._repo.update(adventure), names)


class DeleteAdventure:
    def __init__(
        self, repo: AdventureRepo, quests: QuestRepo, source: GeneratedSource
    ) -> None:
        self._repo = repo
        self._quests = quests
        self._source = source

    def execute(self, *, campaign_id: str, adventure_id: int) -> None:
        removed = self._repo.remove(campaign_id, adventure_id)
        if removed is None:
            raise NotFound("adventure not found")
        # Its quests stay, in no adventure.
        self._quests.clear_adventure(campaign_id, adventure_id)
        # Deleted by the GM, so its replies lose the citation, as for any document.
        if removed.source_document_id is not None:
            self._source.drop(campaign_id, removed.source_document_id)
