import copy

from app.domain.combat import Encounter
from app.domain.shared import NotFound


class InMemoryEncounterRepo:
    def __init__(self) -> None:
        self._rows: dict[int, Encounter] = {}
        self._order: dict[int, int] = {}
        self._next_id = 1
        self._tick = 0

    def next_encounter_id(self) -> int:
        ident = self._next_id
        self._next_id += 1
        return ident

    def _touch(self, encounter_id: int) -> None:
        self._tick += 1
        self._order[encounter_id] = self._tick

    def add(self, encounter: Encounter) -> None:
        self._rows[encounter.id] = copy.deepcopy(encounter)
        self._touch(encounter.id)

    def get(self, campaign_id: str, encounter_id: int) -> Encounter | None:
        row = self._rows.get(encounter_id)
        if row is None or row.campaign_id != campaign_id:
            return None
        return copy.deepcopy(row)

    def update(self, encounter: Encounter) -> None:
        if self.get(encounter.campaign_id, encounter.id) is None:
            raise NotFound("encounter not found")
        self._rows[encounter.id] = copy.deepcopy(encounter)
        self._touch(encounter.id)

    def remove(self, campaign_id: str, encounter_id: int) -> bool:
        if self.get(campaign_id, encounter_id) is None:
            return False
        del self._rows[encounter_id]
        return True

    def list(self, campaign_id: str) -> list[Encounter]:
        mine = [e for e in self._rows.values() if e.campaign_id == campaign_id]
        mine.sort(key=lambda e: -self._order[e.id])
        return [copy.deepcopy(e) for e in mine]
