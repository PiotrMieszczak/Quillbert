import json
from datetime import datetime
from pathlib import Path

from app.adapters.persistence.memory.campaigns import SYSTEMS
from app.domain.shared import NotFound
from app.domain.sheets import Sheet

# Copies of the sheets saved in the hosted database, so the app run locally shows
# real stat blocks. Kept in step by hand; tests start from an empty repo.
SAVED_SHEETS = Path(__file__).parent / "fixtures" / "sheets"


class InMemorySheetRepo:
    def __init__(self) -> None:
        self._sheets: dict[str, Sheet] = {}

    @classmethod
    def with_saved_sheets(cls) -> "InMemorySheetRepo":
        repo = cls()
        for path in sorted(SAVED_SHEETS.glob("*.json")):
            sheet = Sheet.model_validate(json.loads(path.read_text(encoding="utf-8")))
            repo._sheets[path.stem] = sheet
        return repo

    def get(self, system_id: str) -> Sheet | None:
        sheet = self._sheets.get(system_id)
        return None if sheet is None else sheet.model_copy(deep=True)

    def save(
        self, system_id: str, sheet: Sheet, *, saved_by: str, saved_at: datetime
    ) -> None:
        if all(system.id != system_id for system in SYSTEMS):
            raise NotFound("system not found")
        self._sheets[system_id] = sheet.model_copy(deep=True)
