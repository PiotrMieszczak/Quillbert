from sqlalchemy import delete, select, text
from sqlalchemy.orm import Session, sessionmaker

from app.adapters.persistence.sqlalchemy import mappers
from app.adapters.persistence.sqlalchemy.tables import EncounterRow
from app.domain.combat import Encounter
from app.domain.shared import NotFound


class SqlEncounterRepo:
    """EncounterRepo over PostgreSQL. Every query filters on campaign_id."""

    def __init__(self, sessions: sessionmaker[Session]) -> None:
        self._sessions = sessions

    def next_encounter_id(self) -> int:
        with self._sessions() as session:
            return session.execute(
                text("SELECT nextval(pg_get_serial_sequence('encounter', 'id'))")
            ).scalar_one()

    def add(self, encounter: Encounter) -> None:
        with self._sessions.begin() as session:
            session.add(mappers.encounter_to_row(encounter))

    def get(self, campaign_id: str, encounter_id: int) -> Encounter | None:
        with self._sessions() as session:
            row = session.get(EncounterRow, encounter_id)
            if row is None or row.campaign_id != campaign_id:
                return None
            return mappers.encounter_from_row(row)

    def update(self, encounter: Encounter) -> None:
        with self._sessions.begin() as session:
            row = session.get(EncounterRow, encounter.id)
            if row is None or row.campaign_id != encounter.campaign_id:
                raise NotFound("encounter not found")
            session.merge(mappers.encounter_to_row(encounter))

    def remove(self, campaign_id: str, encounter_id: int) -> bool:
        with self._sessions.begin() as session:
            result = session.execute(
                delete(EncounterRow).where(
                    EncounterRow.id == encounter_id,
                    EncounterRow.campaign_id == campaign_id,
                )
            )
            return result.rowcount > 0

    def list(self, campaign_id: str) -> list[Encounter]:
        query = (
            select(EncounterRow)
            .where(EncounterRow.campaign_id == campaign_id)
            .order_by(EncounterRow.updated_at.desc(), EncounterRow.id.desc())
        )
        with self._sessions() as session:
            return [mappers.encounter_from_row(row) for row in session.scalars(query)]
