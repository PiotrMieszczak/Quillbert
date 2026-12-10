"""MCP connection use cases (ADR-0031, #159). Each takes the caller's id: another GM's
connection reads as missing (NEG-003)."""

import dataclasses
from typing import Any

from app.application.connections.rate_limit import RateLimit
from app.domain.connections import (
    MAX_CONNECTIONS,
    Connect,
    Connection,
    catalog_entry,
    check_tools,
    clean_connection,
)
from app.domain.shared import NotFound, ValidationFailed
from app.ports.clock import Clock
from app.ports.mcp import McpClient, McpTool
from app.ports.repositories import CampaignRepo, ConnectionRepo
from app.ports.secrets import SecretBox

# Fields that may not be sent as null; `token` may, to remove it.
REQUIRED = {"name", "url", "tools"}
EDITABLE = REQUIRED | {"token"}


def _seal(box: SecretBox | None, token: str | None) -> str | None:
    token = (token or "").strip()
    if not token:
        return None
    if box is None:
        raise ValidationFailed("tokens are off: CONNECTION_TOKEN_KEY is not set")
    return box.seal(token)


def _open(box: SecretBox | None, sealed: str) -> str:
    """The saved token, or an error the GM can act on: a key that is missing or was
    rotated leaves it unreadable."""
    try:
        if box is not None:
            return box.open(sealed)
    except ValueError:
        pass
    raise ValidationFailed("the saved token cannot be read; enter it again")


class AddConnection:
    def __init__(self, repo: ConnectionRepo, box: SecretBox | None, clock: Clock):
        self._repo = repo
        self._box = box
        self._clock = clock

    def execute(
        self,
        *,
        owner_id: str,
        name: str,
        url: str,
        token: str | None,
        consent: bool,
        catalog_id: str | None = None,
    ) -> Connection:
        if catalog_id is not None:
            entry = catalog_entry(catalog_id)
            if entry.connect is Connect.SIGNIN:
                raise ValidationFailed(f"{entry.name} needs sign-in, not built yet")
            if entry.connect is Connect.BUILTIN:
                raise ValidationFailed(f"{entry.name} is built in: nothing to add")
        if consent is not True:
            raise ValidationFailed("consent is required: questions leave Quillbert")
        # shortcut: two adds at the same instant can both pass this count; add a
        # per-owner slot column with a unique index if that ever matters.
        if len(self._repo.list(owner_id)) >= MAX_CONNECTIONS:
            raise ValidationFailed(f"at most {MAX_CONNECTIONS} connections per GM")
        connection = clean_connection(
            Connection(
                id=0,
                owner_id=owner_id,
                name=name,
                url=url,
                consented_at=self._clock.now(),
                catalog_id=catalog_id,
            )
        )
        connection.sealed_token = _seal(self._box, token)
        connection.id = self._repo.next_connection_id()
        self._repo.add(connection)
        return connection


class ListConnections:
    def __init__(self, repo: ConnectionRepo) -> None:
        self._repo = repo

    def execute(self, *, owner_id: str) -> list[Connection]:
        return self._repo.list(owner_id)


class UpdateConnection:
    """Changes only the fields given. A new url drops the saved token unless a token
    is sent with it, so a secret never follows the address to another host."""

    def __init__(self, repo: ConnectionRepo, box: SecretBox | None) -> None:
        self._repo = repo
        self._box = box

    def execute(
        self, *, owner_id: str, connection_id: int, changes: dict[str, Any]
    ) -> Connection:
        unknown = changes.keys() - EDITABLE
        if unknown:
            raise ValidationFailed(f"cannot change {', '.join(sorted(unknown))}")
        cleared = sorted(k for k in REQUIRED & changes.keys() if changes[k] is None)
        if cleared:
            raise ValidationFailed(f"{', '.join(cleared)} cannot be cleared")
        current = self._repo.get(owner_id, connection_id)
        if current is None:
            raise NotFound("connection not found")
        fields = {k: v for k, v in changes.items() if k != "token"}
        if "token" in changes:
            fields["sealed_token"] = _seal(self._box, changes["token"])
        connection = clean_connection(dataclasses.replace(current, **fields))
        check_tools(connection.catalog_id, connection.tools)
        if connection.url != current.url and "token" not in changes:
            connection.sealed_token = None
        self._repo.update(connection)
        return connection


class DeleteConnection:
    def __init__(self, repo: ConnectionRepo) -> None:
        self._repo = repo

    def execute(self, *, owner_id: str, connection_id: int) -> None:
        if self._repo.remove(owner_id, connection_id) is None:
            raise NotFound("connection not found")


class TestConnection:
    """Lists the server's tools. Raises McpError (AddressRefused for an address the
    guard refuses) and RateLimited."""

    def __init__(
        self,
        repo: ConnectionRepo,
        box: SecretBox | None,
        client: McpClient,
        limit: RateLimit,
    ) -> None:
        self._repo = repo
        self._box = box
        self._client = client
        self._limit = limit

    def execute(self, *, owner_id: str, connection_id: int) -> list[McpTool]:
        # Counted before the lookup, so a miss costs a try too.
        self._limit.hit(owner_id)
        connection = self._repo.get(owner_id, connection_id)
        if connection is None:
            raise NotFound("connection not found")
        token = connection.sealed_token and _open(self._box, connection.sealed_token)
        return self._client.list_tools(connection.url, token)


class SwitchConnection:
    """Turns a connection on or off for one of the caller's campaigns."""

    def __init__(self, repo: ConnectionRepo, campaigns: CampaignRepo) -> None:
        self._repo = repo
        self._campaigns = campaigns

    def execute(
        self, *, owner_id: str, connection_id: int, campaign_id: str, on: bool
    ) -> None:
        if self._campaigns.get(owner_id, campaign_id) is None:
            raise NotFound("campaign not found")
        self._repo.switch(owner_id, connection_id, campaign_id, on=on)
