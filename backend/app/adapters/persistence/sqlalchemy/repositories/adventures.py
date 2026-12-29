from sqlalchemy import delete, select, text, update
from sqlalchemy.orm import Session, sessionmaker

from app.adapters.persistence.sqlalchemy import mappers
from app.adapters.persistence.sqlalchemy.tables import (
    AdventureCharacterRow,
    AdventureFactionRow,
    AdventureRow,
    SceneRow,
)
from app.domain.adventures import Adventure
from app.domain.relationships import End, EndType
from app.domain.shared import NotFound


class SqlAdventureRepo:
    """AdventureRepo over PostgreSQL. Every query filters on campaign_id; hooks, scenes
    and the cast are only ever reached through their adventure."""

    def __init__(self, sessions: sessionmaker[Session]) -> None:
        self._sessions = sessions

    def next_adventure_id(self) -> int:
        with self._sessions() as session:
            return session.execute(
                text("SELECT nextval(pg_get_serial_sequence('adventure', 'id'))")
            ).scalar_one()

    def add(self, adventure: Adventure) -> Adventure:
        with self._sessions.begin() as session:
            row = mappers.adventure_to_row(adventure)
            session.add(row)
            session.flush()
            return mappers.adventure_from_row(row)

    def get(self, campaign_id: str, adventure_id: int) -> Adventure | None:
        with self._sessions() as session:
            row = session.get(AdventureRow, adventure_id)
            if row is None or row.campaign_id != campaign_id:
                return None
            return mappers.adventure_from_row(row)

    def update(self, adventure: Adventure) -> Adventure:
        with self._sessions.begin() as session:
            row = session.get(AdventureRow, adventure.id)
            if row is None or row.campaign_id != adventure.campaign_id:
                raise NotFound("adventure not found")
            # Merging the lists updates, adds and removes their rows.
            row = session.merge(mappers.adventure_to_row(adventure))
            session.flush()
            return mappers.adventure_from_row(row)

    def link_source(
        self, campaign_id: str, adventure_id: int, document_id: int | None
    ) -> None:
        with self._sessions.begin() as session:
            session.execute(
                update(AdventureRow)
                .where(
                    AdventureRow.campaign_id == campaign_id,
                    AdventureRow.id == adventure_id,
                )
                .values(source_document_id=document_id)
            )

    def remove(self, campaign_id: str, adventure_id: int) -> Adventure | None:
        with self._sessions.begin() as session:
            row = session.get(AdventureRow, adventure_id)
            if row is None or row.campaign_id != campaign_id:
                return None
            removed = mappers.adventure_from_row(row)
            session.delete(row)
            return removed

    def list(self, campaign_id: str) -> list[Adventure]:
        query = (
            select(AdventureRow)
            .where(AdventureRow.campaign_id == campaign_id)
            .order_by(AdventureRow.id.desc())
        )
        with self._sessions() as session:
            return [mappers.adventure_from_row(row) for row in session.scalars(query)]

    def remove_end(self, campaign_id: str, end: End) -> None:
        mine = select(AdventureRow.id).where(AdventureRow.campaign_id == campaign_id)
        cast = {
            EndType.CHARACTER: AdventureCharacterRow.character_id,
            EndType.FACTION: AdventureFactionRow.faction_id,
        }.get(end.type)
        with self._sessions.begin() as session:
            if cast is not None:
                session.execute(
                    delete(cast.class_).where(
                        cast == end.id, cast.class_.adventure_id.in_(mine)
                    )
                )
            if end.type is EndType.REGION:
                session.execute(
                    update(AdventureRow)
                    .where(
                        AdventureRow.campaign_id == campaign_id,
                        AdventureRow.region_id == end.id,
                    )
                    .values(region_id=None)
                )
                session.execute(
                    update(SceneRow)
                    .where(
                        SceneRow.region_id == end.id, SceneRow.adventure_id.in_(mine)
                    )
                    .values(region_id=None)
                )
