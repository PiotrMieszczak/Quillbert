"""Quest use cases (#249). A quest has no shape of its own to hide, so these return
the entity itself, not a view."""

import dataclasses
from typing import Any

from app.domain.quests import Quest, QuestStatus, clean_quest
from app.domain.relationships import End, EndType
from app.domain.shared import NotFound, ValidationFailed
from app.ports.repositories import (
    AdventureRepo,
    CharacterRepo,
    EdgeRepo,
    QuestRepo,
    RegionRepo,
)

# Fields a quest always has: sending null for one is an error, not a clear.
REQUIRED = {"title", "status", "steps_done", "steps_total"}
EDITABLE = REQUIRED | {
    "parent_quest_id",
    "summary",
    "description",
    "reward",
    "notes",
    "giver_character_id",
    "region_id",
    "adventure_id",
}


class _Links:
    """Checks a quest's parent and giver against its own campaign."""

    def __init__(
        self,
        quests: QuestRepo,
        characters: CharacterRepo,
        regions: RegionRepo | None = None,
        adventures: AdventureRepo | None = None,
    ) -> None:
        self._quests = quests
        self._characters = characters
        self._regions = regions
        self._adventures = adventures

    def check(self, quest: Quest) -> None:
        if quest.region_id is not None and (
            self._regions is None
            or self._regions.get(quest.campaign_id, quest.region_id) is None
        ):
            raise ValidationFailed("the quest's region is not in this campaign")
        if quest.adventure_id is not None and (
            self._adventures is None
            or self._adventures.get(quest.campaign_id, quest.adventure_id) is None
        ):
            raise ValidationFailed("the quest's adventure is not in this campaign")
        if quest.giver_character_id is not None and (
            self._characters.get(quest.campaign_id, quest.giver_character_id) is None
        ):
            raise ValidationFailed("the quest giver is not in this campaign")
        parent_id = quest.parent_quest_id
        seen = {quest.id}
        while parent_id is not None:
            # Walking up from the new parent must never reach the quest itself.
            if parent_id in seen:
                raise ValidationFailed(
                    "a quest cannot be a subquest of its own subquest"
                )
            seen.add(parent_id)
            parent = self._quests.get(quest.campaign_id, parent_id)
            if parent is None:
                raise ValidationFailed("the parent quest is not in this campaign")
            parent_id = parent.parent_quest_id


class CreateQuest:
    def __init__(
        self,
        repo: QuestRepo,
        characters: CharacterRepo,
        regions: RegionRepo | None = None,
        adventures: AdventureRepo | None = None,
    ) -> None:
        self._repo = repo
        self._links = _Links(repo, characters, regions, adventures)

    def execute(self, *, campaign_id: str, title: str, **fields: Any) -> Quest:
        quest = clean_quest(Quest(id=0, campaign_id=campaign_id, title=title, **fields))
        self._links.check(quest)
        # The id is taken only once the quest is valid, so a rejected one uses none.
        quest.id = self._repo.next_quest_id()
        self._repo.add(quest)
        return quest


class ListQuests:
    def __init__(self, repo: QuestRepo) -> None:
        self._repo = repo

    def execute(
        self, *, campaign_id: str, status: QuestStatus | None = None
    ) -> list[Quest]:
        return self._repo.list(campaign_id, status)


class GetQuest:
    def __init__(self, repo: QuestRepo) -> None:
        self._repo = repo

    def execute(self, *, campaign_id: str, quest_id: int) -> Quest:
        quest = self._repo.get(campaign_id, quest_id)
        if quest is None:
            raise NotFound("quest not found")
        return quest


class UpdateQuest:
    """Changes only the fields given; a field given as None is cleared. Status
    transitions, Reactivate included, are ordinary changes of `status`."""

    def __init__(
        self,
        repo: QuestRepo,
        characters: CharacterRepo,
        regions: RegionRepo | None = None,
        adventures: AdventureRepo | None = None,
    ) -> None:
        self._repo = repo
        self._links = _Links(repo, characters, regions, adventures)

    def execute(
        self, *, campaign_id: str, quest_id: int, changes: dict[str, Any]
    ) -> Quest:
        unknown = changes.keys() - EDITABLE
        if unknown:
            raise ValidationFailed(f"cannot change {', '.join(sorted(unknown))}")
        cleared = sorted(k for k in REQUIRED & changes.keys() if changes[k] is None)
        if cleared:
            raise ValidationFailed(f"{', '.join(cleared)} cannot be cleared")
        current = self._repo.get(campaign_id, quest_id)
        if current is None:
            raise NotFound("quest not found")
        quest = clean_quest(dataclasses.replace(current, **changes))
        self._links.check(quest)
        self._repo.update(quest)
        return quest


class DeleteQuest:
    def __init__(self, repo: QuestRepo, edges: EdgeRepo) -> None:
        self._repo = repo
        self._edges = edges

    def execute(self, *, campaign_id: str, quest_id: int) -> None:
        # Its subquests move up to its parent rather than going with it (DEC-017).
        if self._repo.remove(campaign_id, quest_id) is None:
            raise NotFound("quest not found")
        self._edges.remove_end(campaign_id, End(EndType.QUEST, quest_id))
