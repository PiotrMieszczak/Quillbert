from datetime import date

from app.application.campaigns.views import campaign_view
from app.application.dto import CampaignView
from app.domain.campaigns import System
from app.ports.repositories import CampaignRepo, SessionRepo


class ListCampaigns:
    def __init__(self, repo: CampaignRepo, sessions: SessionRepo) -> None:
        self._repo = repo
        self._sessions = sessions

    def execute(self, *, owner_id: str) -> list[CampaignView]:
        """Most recently played first; those never played keep the repo's order,
        newest first."""
        campaigns = self._repo.list_for_owner(owner_id)
        played = self._sessions.played([c.id for c in campaigns])
        views = [campaign_view(c, played.get(c.id)) for c in campaigns]
        views.sort(key=lambda v: v.last_played_at or date.min, reverse=True)
        return views


class ListSystems:
    def __init__(self, repo: CampaignRepo) -> None:
        self._repo = repo

    def execute(self) -> list[System]:
        return self._repo.systems()
