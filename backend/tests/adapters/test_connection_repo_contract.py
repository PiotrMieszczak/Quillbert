import dataclasses
from datetime import UTC, datetime

import pytest
from app.adapters.persistence.sqlalchemy.repositories import SqlConnectionRepo
from app.domain.connections import Connection
from app.domain.shared import NotFound
from app.ports.repositories import ConnectionRepo
from sqlalchemy import text
from sqlalchemy.orm import Session, sessionmaker

NOW = datetime(2026, 11, 29, 12, 0, tzinfo=UTC)


def _add(repo: ConnectionRepo, owner_id: str = "gm", **fields) -> Connection:
    connection = Connection(
        id=repo.next_connection_id(),
        owner_id=owner_id,
        consented_at=NOW,
        **{"name": "Open5e", "url": "https://api.open5e.com/mcp"} | fields,
    )
    repo.add(connection)
    return connection


def test_a_connection_round_trips_every_field(connection_repo: ConnectionRepo) -> None:
    connection = _add(
        connection_repo,
        sealed_token="sealed",
        tools=["search"],
        catalog_id="obsidian",
        description="Session notes",
    )
    assert connection_repo.get("gm", connection.id) == connection


def test_another_owner_never_sees_it(connection_repo: ConnectionRepo) -> None:
    connection = _add(connection_repo)
    assert connection_repo.get("rival", connection.id) is None
    assert connection_repo.list("rival") == []
    assert connection_repo.remove("rival", connection.id) is None
    with pytest.raises(NotFound):
        connection_repo.update(dataclasses.replace(connection, owner_id="rival"))
    with pytest.raises(NotFound):
        connection_repo.switch("rival", connection.id, "ashfall", on=True)
    assert connection_repo.get("gm", connection.id) == connection


def test_the_list_is_oldest_first(connection_repo: ConnectionRepo) -> None:
    first, second = _add(connection_repo, name="B"), _add(connection_repo, name="A")
    _add(connection_repo, owner_id="rival")
    assert [c.id for c in connection_repo.list("gm")] == [first.id, second.id]


def test_update_keeps_the_switches(connection_repo: ConnectionRepo) -> None:
    connection = _add(connection_repo, sealed_token="old")
    connection_repo.switch("gm", connection.id, "ashfall", on=True)
    changed = dataclasses.replace(
        connection,
        name="Notes",
        url="https://n.example/mcp",
        sealed_token=None,
        tools=["find", "read"],
        description="NPCs and places",
    )
    connection_repo.update(changed)
    assert connection_repo.get("gm", connection.id) == dataclasses.replace(
        changed, campaign_ids=["ashfall"]
    )


def test_a_switch_is_idempotent_and_sorted(connection_repo: ConnectionRepo) -> None:
    connection = _add(connection_repo)
    for campaign_id in ("other", "ashfall", "other"):
        connection_repo.switch("gm", connection.id, campaign_id, on=True)
    assert connection_repo.get("gm", connection.id).campaign_ids == ["ashfall", "other"]
    for _ in range(2):
        connection_repo.switch("gm", connection.id, "other", on=False)
    assert connection_repo.get("gm", connection.id).campaign_ids == ["ashfall"]


def test_remove_takes_the_switches_with_it(connection_repo: ConnectionRepo) -> None:
    connection = _add(connection_repo)
    connection_repo.switch("gm", connection.id, "ashfall", on=True)
    assert connection_repo.remove("gm", connection.id).campaign_ids == ["ashfall"]
    assert connection_repo.get("gm", connection.id) is None
    assert _add(connection_repo).campaign_ids == []


def test_deleting_a_campaign_turns_its_switches_off(
    sessions: sessionmaker[Session],
) -> None:
    repo = SqlConnectionRepo(sessions)
    connection = _add(repo)
    repo.switch("gm", connection.id, "ashfall", on=True)
    repo.switch("gm", connection.id, "other", on=True)
    with sessions.begin() as session:
        session.execute(text("DELETE FROM campaign WHERE id = 'other'"))
    assert repo.get("gm", connection.id).campaign_ids == ["ashfall"]
