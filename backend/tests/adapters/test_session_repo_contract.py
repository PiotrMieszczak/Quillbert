import dataclasses
from datetime import date

import pytest
from app.domain.sessions import GameSession
from app.domain.shared import NotFound
from app.ports.repositories import SessionRepo


def _add(repo: SessionRepo, campaign_id: str = "ashfall", **fields) -> GameSession:
    session = GameSession(
        id=repo.next_session_id(),
        campaign_id=campaign_id,
        **{"title": "The Vaults Below", "played_on": date(2026, 7, 5)} | fields,
    )
    repo.add(session)
    return session


def test_a_session_round_trips_every_field(session_repo: SessionRepo) -> None:
    session = _add(
        session_repo,
        duration="3h 40m",
        tags=("Combat", "Discovery"),
        summary="They found the ledger.",
        log="Went down.\n\nThree wights.",
    )
    assert session_repo.get("ashfall", session.id) == session


def test_another_campaign_cannot_read_change_or_remove(
    session_repo: SessionRepo,
) -> None:
    session = _add(session_repo)
    assert session_repo.get("other", session.id) is None
    assert session_repo.remove("other", session.id) is None
    with pytest.raises(NotFound):
        session_repo.update(dataclasses.replace(session, campaign_id="other"))
    assert session_repo.get("ashfall", session.id) == session


def test_list_is_newest_played_first(session_repo: SessionRepo) -> None:
    july = _add(session_repo)
    june = _add(session_repo, played_on=date(2026, 6, 28))
    same_day = _add(session_repo, title="Later that night")
    _add(session_repo, "other")
    found = [s.id for s in session_repo.list("ashfall")]
    assert found == [same_day.id, july.id, june.id]
    assert session_repo.headings("ashfall", 2) == [
        (same_day.id, date(2026, 7, 5), "Later that night"),
        (july.id, date(2026, 7, 5), "The Vaults Below"),
    ]


def test_played_counts_each_campaign(session_repo: SessionRepo) -> None:
    _add(session_repo, played_on=date(2026, 6, 28))
    _add(session_repo)
    assert session_repo.played(["ashfall", "other"]) == {
        "ashfall": (2, date(2026, 7, 5))
    }
    assert session_repo.played([]) == {}


def test_update_persists_and_remove_returns_the_row(session_repo: SessionRepo) -> None:
    session = _add(session_repo, summary="Old")
    changed = dataclasses.replace(session, summary=None, log="New", tags=("x",))
    session_repo.update(changed)
    assert session_repo.get("ashfall", session.id) == changed
    assert session_repo.remove("ashfall", session.id) == changed
    assert session_repo.list("ashfall") == []
