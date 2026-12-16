from collections import defaultdict

from sqlalchemy import delete, select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session, sessionmaker

from app.adapters.persistence.sqlalchemy import mappers
from app.adapters.persistence.sqlalchemy.tables import (
    CampaignMcpServerRow,
    McpServerRow,
)
from app.domain.connections import Connection
from app.domain.shared import NotFound


class SqlConnectionRepo:
    """ConnectionRepo over PostgreSQL. Every query filters on owner_id."""

    def __init__(self, sessions: sessionmaker[Session]) -> None:
        self._sessions = sessions

    def next_connection_id(self) -> int:
        with self._sessions() as session:
            return session.execute(
                text("SELECT nextval(pg_get_serial_sequence('mcp_server', 'id'))")
            ).scalar_one()

    def add(self, connection: Connection) -> None:
        with self._sessions.begin() as session:
            session.add(mappers.connection_to_row(connection))

    def get(self, owner_id: str, connection_id: int) -> Connection | None:
        with self._sessions() as session:
            row = session.get(McpServerRow, connection_id)
            if row is None or row.owner_id != owner_id:
                return None
            return mappers.connection_from_row(
                row, _switches(session, [row.id])[row.id]
            )

    def list(self, owner_id: str) -> list[Connection]:
        query = (
            select(McpServerRow)
            .where(McpServerRow.owner_id == owner_id)
            .order_by(McpServerRow.id)
        )
        with self._sessions() as session:
            rows = list(session.scalars(query))
            switches = _switches(session, [row.id for row in rows])
            return [mappers.connection_from_row(row, switches[row.id]) for row in rows]

    def update(self, connection: Connection) -> None:
        with self._sessions.begin() as session:
            row = session.get(McpServerRow, connection.id)
            if row is None or row.owner_id != connection.owner_id:
                raise NotFound("connection not found")
            row.name = connection.name
            row.url = connection.url
            row.sealed_token = connection.sealed_token
            row.tools = list(connection.tools)
            row.description = connection.description

    def remove(self, owner_id: str, connection_id: int) -> Connection | None:
        found = self.get(owner_id, connection_id)
        if found is None:
            return None
        # The switches go with it (ON DELETE CASCADE).
        query = delete(McpServerRow).where(
            McpServerRow.id == connection_id, McpServerRow.owner_id == owner_id
        )
        with self._sessions.begin() as session:
            session.execute(query)
        return found

    def switch(
        self, owner_id: str, connection_id: int, campaign_id: str, *, on: bool
    ) -> None:
        with self._sessions.begin() as session:
            row = session.get(McpServerRow, connection_id)
            if row is None or row.owner_id != owner_id:
                raise NotFound("connection not found")
            if on:
                session.execute(
                    insert(CampaignMcpServerRow)
                    .values(mcp_server_id=connection_id, campaign_id=campaign_id)
                    .on_conflict_do_nothing()
                )
            else:
                session.execute(
                    delete(CampaignMcpServerRow).where(
                        CampaignMcpServerRow.mcp_server_id == connection_id,
                        CampaignMcpServerRow.campaign_id == campaign_id,
                    )
                )


def _switches(session: Session, ids: list[int]) -> dict[int, list[str]]:
    """Campaign ids per connection, in one query, sorted."""
    found: dict[int, list[str]] = defaultdict(list)
    query = (
        select(CampaignMcpServerRow.mcp_server_id, CampaignMcpServerRow.campaign_id)
        .where(CampaignMcpServerRow.mcp_server_id.in_(ids))
        .order_by(CampaignMcpServerRow.campaign_id)
    )
    for server_id, campaign_id in session.execute(query):
        found[server_id].append(campaign_id)
    return found
