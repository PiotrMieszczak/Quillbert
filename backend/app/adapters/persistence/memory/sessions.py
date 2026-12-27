import dataclasses
from collections.abc import Sequence
from datetime import date

from app.domain.sessions import GameSession
from app.domain.shared import NotFound


class InMemorySessionRepo:
    def __init__(self) -> None:
        self._sessions: dict[int, GameSession] = {}
        self._next_id = 1

    def next_session_id(self) -> int:
        ident = self._next_id
        self._next_id += 1
        return ident

    def add(self, session: GameSession) -> None:
        self._sessions[session.id] = dataclasses.replace(session)

    def get(self, campaign_id: str, session_id: int) -> GameSession | None:
        session = self._sessions.get(session_id)
        if session is None or session.campaign_id != campaign_id:
            return None
        return dataclasses.replace(session)

    def update(self, session: GameSession) -> None:
        if self.get(session.campaign_id, session.id) is None:
            raise NotFound("session not found")
        self._sessions[session.id] = dataclasses.replace(session)

    def remove(self, campaign_id: str, session_id: int) -> GameSession | None:
        session = self.get(campaign_id, session_id)
        if session is not None:
            del self._sessions[session_id]
        return session

    def list(self, campaign_id: str) -> list[GameSession]:
        mine = [s for s in self._sessions.values() if s.campaign_id == campaign_id]
        mine.sort(key=lambda s: s.sort_key, reverse=True)
        return [dataclasses.replace(s) for s in mine]

    def headings(self, campaign_id: str, limit: int) -> Sequence[tuple[int, date, str]]:
        return [(s.id, s.played_on, s.title) for s in self.list(campaign_id)[:limit]]

    def played(self, campaign_ids: Sequence[str]) -> dict[str, tuple[int, date]]:
        found = {cid: self.list(cid) for cid in campaign_ids}
        return {
            cid: (len(all_), all_[0].played_on) for cid, all_ in found.items() if all_
        }
