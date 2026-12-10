from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session, sessionmaker

from app.adapters.persistence.sqlalchemy.tables import ProfileRow
from app.domain.profiles import Profile


class SqlProfileRepo:
    """ProfileRepo over PostgreSQL. Every query is by the caller's user id."""

    def __init__(self, sessions: sessionmaker[Session]) -> None:
        self._sessions = sessions

    def get(self, user_id: str) -> Profile | None:
        with self._sessions() as session:
            row = session.get(ProfileRow, user_id)
            if row is None:
                return None
            return Profile(
                user_id=row.user_id,
                display_name=row.display_name,
                table_name=row.table_name,
                avatar_key=row.avatar_key,
                style_guide=row.style_guide,
            )

    def save(self, profile: Profile) -> None:
        fields = {
            "display_name": profile.display_name,
            "table_name": profile.table_name,
            "avatar_key": profile.avatar_key,
            "style_guide": profile.style_guide,
        }
        query = (
            insert(ProfileRow)
            .values(user_id=profile.user_id, **fields)
            .on_conflict_do_update(index_elements=[ProfileRow.user_id], set_=fields)
        )
        with self._sessions.begin() as session:
            session.execute(query)
