from sqlalchemy import delete, select, text, update
from sqlalchemy.orm import Session, sessionmaker

from app.adapters.persistence.sqlalchemy import mappers
from app.adapters.persistence.sqlalchemy.tables import QuestRow
from app.domain.quests import Quest, QuestStatus
from app.domain.shared import NotFound


class SqlQuestRepo:
    """QuestRepo over PostgreSQL. Every query filters on campaign_id."""

    def __init__(self, sessions: sessionmaker[Session]) -> None:
        self._sessions = sessions

    def next_quest_id(self) -> int:
        with self._sessions() as session:
            return session.execute(
                text("SELECT nextval(pg_get_serial_sequence('quest', 'id'))")
            ).scalar_one()

    def add(self, quest: Quest) -> None:
        with self._sessions.begin() as session:
            session.add(mappers.quest_to_row(quest))

    def get(self, campaign_id: str, quest_id: int) -> Quest | None:
        with self._sessions() as session:
            row = session.get(QuestRow, quest_id)
            if row is None or row.campaign_id != campaign_id:
                return None
            return mappers.quest_from_row(row)

    def update(self, quest: Quest) -> None:
        with self._sessions.begin() as session:
            row = session.get(QuestRow, quest.id)
            if row is None or row.campaign_id != quest.campaign_id:
                raise NotFound("quest not found")
            session.merge(mappers.quest_to_row(quest))

    def remove(self, campaign_id: str, quest_id: int) -> Quest | None:
        with self._sessions.begin() as session:
            row = session.get(QuestRow, quest_id)
            if row is None or row.campaign_id != campaign_id:
                return None
            removed = mappers.quest_from_row(row)
            # Subquests move up to the removed quest's parent, in this transaction.
            session.execute(
                update(QuestRow)
                .where(
                    QuestRow.campaign_id == campaign_id,
                    QuestRow.parent_quest_id == quest_id,
                )
                .values(parent_quest_id=removed.parent_quest_id)
            )
            session.execute(delete(QuestRow).where(QuestRow.id == quest_id))
            return removed

    def list(self, campaign_id: str, status: QuestStatus | None = None) -> list[Quest]:
        query = select(QuestRow).where(QuestRow.campaign_id == campaign_id)
        if status is not None:
            query = query.where(QuestRow.status == status.value)
        with self._sessions() as session:
            rows = session.scalars(query.order_by(QuestRow.id))
            return [mappers.quest_from_row(row) for row in rows]

    def clear_giver(self, campaign_id: str, character_id: int) -> None:
        with self._sessions.begin() as session:
            session.execute(
                update(QuestRow)
                .where(
                    QuestRow.campaign_id == campaign_id,
                    QuestRow.giver_character_id == character_id,
                )
                .values(giver_character_id=None)
            )

    def clear_region(self, campaign_id: str, region_id: int) -> None:
        with self._sessions.begin() as session:
            session.execute(
                update(QuestRow)
                .where(
                    QuestRow.campaign_id == campaign_id,
                    QuestRow.region_id == region_id,
                )
                .values(region_id=None)
            )

    def clear_adventure(self, campaign_id: str, adventure_id: int) -> None:
        with self._sessions.begin() as session:
            session.execute(
                update(QuestRow)
                .where(
                    QuestRow.campaign_id == campaign_id,
                    QuestRow.adventure_id == adventure_id,
                )
                .values(adventure_id=None)
            )
