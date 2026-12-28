"""Session log use cases (#276). A session has no shape of its own to hide, so these
return the entity itself, not a view."""

import dataclasses
from datetime import date
from typing import Any

from app.application.documents import GeneratedSource
from app.domain.sessions import (
    GameSession,
    clean_session,
    source_filename,
    source_text,
)
from app.domain.shared import NotFound, ValidationFailed
from app.ports.repositories import SessionRepo

# Fields a session always has: sending null for one is an error, not a clear.
REQUIRED = {"title", "played_on", "tags"}
EDITABLE = REQUIRED | {"duration", "summary", "log"}


def _sync(
    repo: SessionRepo, source: GeneratedSource, session: GameSession
) -> GameSession:
    """Rebuild the session's document, so a saved log can be cited (ADR-0034)."""

    def link(document_id: int | None) -> None:
        session.source_document_id = document_id
        repo.update(session)

    source.rebuild(
        campaign_id=session.campaign_id,
        filename=source_filename(session),
        text=lambda: source_text(session),
        previous=session.source_document_id,
        link=link,
    )
    return session


class CreateSession:
    def __init__(self, repo: SessionRepo, source: GeneratedSource) -> None:
        self._repo = repo
        self._source = source

    def execute(
        self, *, campaign_id: str, title: str, played_on: date, **fields: Any
    ) -> GameSession:
        session = clean_session(
            GameSession(
                id=0,
                campaign_id=campaign_id,
                title=title,
                played_on=played_on,
                **fields,
            )
        )
        # The id is taken only once the session is valid, so a rejected one uses none.
        session.id = self._repo.next_session_id()
        self._repo.add(session)
        return _sync(self._repo, self._source, session)


class ListSessions:
    def __init__(self, repo: SessionRepo) -> None:
        self._repo = repo

    def execute(self, *, campaign_id: str) -> list[GameSession]:
        return self._repo.list(campaign_id)


class UpdateSession:
    """Changes only the fields given; a field given as None is cleared."""

    def __init__(self, repo: SessionRepo, source: GeneratedSource) -> None:
        self._repo = repo
        self._source = source

    def execute(
        self, *, campaign_id: str, session_id: int, changes: dict[str, Any]
    ) -> GameSession:
        unknown = changes.keys() - EDITABLE
        if unknown:
            raise ValidationFailed(f"cannot change {', '.join(sorted(unknown))}")
        cleared = sorted(k for k in REQUIRED & changes.keys() if changes[k] is None)
        if cleared:
            raise ValidationFailed(f"{', '.join(cleared)} cannot be cleared")
        current = self._repo.get(campaign_id, session_id)
        if current is None:
            raise NotFound("session not found")
        session = clean_session(dataclasses.replace(current, **changes))
        self._repo.update(session)
        return _sync(self._repo, self._source, session)


class DeleteSession:
    def __init__(self, repo: SessionRepo, source: GeneratedSource) -> None:
        self._repo = repo
        self._source = source

    def execute(self, *, campaign_id: str, session_id: int) -> None:
        removed = self._repo.remove(campaign_id, session_id)
        if removed is None:
            raise NotFound("session not found")
        # Deleted by the GM, so its replies lose the citation, as for any document.
        if removed.source_document_id is not None:
            self._source.drop(campaign_id, removed.source_document_id)
