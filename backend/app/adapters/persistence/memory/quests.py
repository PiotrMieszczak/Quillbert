import dataclasses

from app.domain.quests import Quest, QuestStatus
from app.domain.shared import NotFound


class InMemoryQuestRepo:
    def __init__(self) -> None:
        self._quests: dict[int, Quest] = {}
        self._next_id = 1

    def next_quest_id(self) -> int:
        ident = self._next_id
        self._next_id += 1
        return ident

    def add(self, quest: Quest) -> None:
        self._quests[quest.id] = dataclasses.replace(quest)

    def get(self, campaign_id: str, quest_id: int) -> Quest | None:
        quest = self._quests.get(quest_id)
        if quest is None or quest.campaign_id != campaign_id:
            return None
        return dataclasses.replace(quest)

    def update(self, quest: Quest) -> None:
        if self.get(quest.campaign_id, quest.id) is None:
            raise NotFound("quest not found")
        self._quests[quest.id] = dataclasses.replace(quest)

    def remove(self, campaign_id: str, quest_id: int) -> Quest | None:
        quest = self.get(campaign_id, quest_id)
        if quest is None:
            return None
        del self._quests[quest_id]
        for other in self._quests.values():
            if other.parent_quest_id == quest_id:
                other.parent_quest_id = quest.parent_quest_id
        return quest

    def list(self, campaign_id: str, status: QuestStatus | None = None) -> list[Quest]:
        mine = [
            q
            for q in self._quests.values()
            if q.campaign_id == campaign_id and (status is None or q.status == status)
        ]
        return [dataclasses.replace(q) for q in sorted(mine, key=lambda q: q.id)]

    def clear_giver(self, campaign_id: str, character_id: int) -> None:
        for quest in self._quests.values():
            if (
                quest.campaign_id == campaign_id
                and quest.giver_character_id == character_id
            ):
                quest.giver_character_id = None

    def clear_region(self, campaign_id: str, region_id: int) -> None:
        for quest in self._quests.values():
            if quest.campaign_id == campaign_id and quest.region_id == region_id:
                quest.region_id = None

    def clear_adventure(self, campaign_id: str, adventure_id: int) -> None:
        for quest in self._quests.values():
            if quest.campaign_id == campaign_id and quest.adventure_id == adventure_id:
                quest.adventure_id = None
