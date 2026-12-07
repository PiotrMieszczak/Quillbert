import dataclasses

from app.domain.connections import Connection
from app.domain.shared import NotFound


def _copy(connection: Connection) -> Connection:
    return dataclasses.replace(
        connection,
        tools=list(connection.tools),
        campaign_ids=list(connection.campaign_ids),
    )


class InMemoryConnectionRepo:
    def __init__(self) -> None:
        self._connections: dict[int, Connection] = {}
        self._next_id = 1

    def next_connection_id(self) -> int:
        ident = self._next_id
        self._next_id += 1
        return ident

    def add(self, connection: Connection) -> None:
        self._connections[connection.id] = _copy(connection)

    def get(self, owner_id: str, connection_id: int) -> Connection | None:
        connection = self._connections.get(connection_id)
        if connection is None or connection.owner_id != owner_id:
            return None
        return _copy(connection)

    def list(self, owner_id: str) -> list[Connection]:
        return [
            _copy(c)
            for _, c in sorted(self._connections.items())
            if c.owner_id == owner_id
        ]

    def update(self, connection: Connection) -> None:
        current = self.get(connection.owner_id, connection.id)
        if current is None:
            raise NotFound("connection not found")
        # Switches change only through switch().
        self._connections[connection.id] = dataclasses.replace(
            _copy(connection), campaign_ids=current.campaign_ids
        )

    def remove(self, owner_id: str, connection_id: int) -> Connection | None:
        connection = self.get(owner_id, connection_id)
        if connection is not None:
            del self._connections[connection_id]
        return connection

    def switch(
        self, owner_id: str, connection_id: int, campaign_id: str, *, on: bool
    ) -> None:
        connection = self._connections.get(connection_id)
        if connection is None or connection.owner_id != owner_id:
            raise NotFound("connection not found")
        others = [c for c in connection.campaign_ids if c != campaign_id]
        connection.campaign_ids = sorted(others + [campaign_id] if on else others)
