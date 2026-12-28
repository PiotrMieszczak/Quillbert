from collections.abc import Sequence
from datetime import date

from sqlalchemy import delete, func, select, text
from sqlalchemy.orm import Session, sessionmaker

from app.adapters.persistence.sqlalchemy import mappers
from app.adapters.persistence.sqlalchemy.tables import SessionRow
from app.domain.sessions import GameSession
from app.domain.shared import NotFound


class SqlSessionRepo:
    """SessionRepo over PostgreSQL. Every query filters on campaign_id."""

    def __init__(self, sessions: sessionmaker[Session]) -> None:
        self._sessions = sessions

    def next_session_id(self) -> int:
        with self._sessions() as db:
            return db.execute(
                text("SELECT nextval(pg_get_serial_sequence('session', 'id'))")
            ).scalar_one()

    def add(self, session: GameSession) -> None:
        with self._sessions.begin() as db:
            db.add(mappers.session_to_row(session))

    def get(self, campaign_id: str, session_id: int) -> GameSession | None:
        with self._sessions() as db:
            row = db.get(SessionRow, session_id)
            if row is None or row.campaign_id != campaign_id:
                return None
            return mappers.session_from_row(row)

    def update(self, session: GameSession) -> None:
        with self._sessions.begin() as db:
            row = db.get(SessionRow, session.id)
            if row is None or row.campaign_id != session.campaign_id:
                raise NotFound("session not found")
            db.merge(mappers.session_to_row(session))

    def remove(self, campaign_id: str, session_id: int) -> GameSession | None:
        query = (
            delete(SessionRow)
            .where(SessionRow.id == session_id, SessionRow.campaign_id == campaign_id)
            .returning(SessionRow)
        )
        with self._sessions.begin() as db:
            row = db.scalars(query).one_or_none()
            return None if row is None else mappers.session_from_row(row)

    def list(self, campaign_id: str) -> list[GameSession]:
        query = (
            select(SessionRow)
            .where(SessionRow.campaign_id == campaign_id)
            .order_by(SessionRow.played_on.desc(), SessionRow.id.desc())
        )
        with self._sessions() as db:
            return [mappers.session_from_row(row) for row in db.scalars(query)]

    def headings(self, campaign_id: str, limit: int) -> Sequence[tuple[int, date, str]]:
        query = (
            select(SessionRow.id, SessionRow.played_on, SessionRow.title)
            .where(SessionRow.campaign_id == campaign_id)
            .order_by(SessionRow.played_on.desc(), SessionRow.id.desc())
            .limit(limit)
        )
        with self._sessions() as db:
            return [(ident, day, title) for ident, day, title in db.execute(query)]

    def played(self, campaign_ids: Sequence[str]) -> dict[str, tuple[int, date]]:
        query = (
            select(
                SessionRow.campaign_id,
                func.count(),
                func.max(SessionRow.played_on),
            )
            .where(SessionRow.campaign_id.in_(campaign_ids))
            .group_by(SessionRow.campaign_id)
        )
        with self._sessions() as db:
            return {cid: (count, last) for cid, count, last in db.execute(query)}
