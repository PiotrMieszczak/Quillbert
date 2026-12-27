from datetime import date

from app.application.dto import CampaignView
from app.domain.campaigns import Campaign


def campaign_view(
    campaign: Campaign, played: tuple[int, date] | None = None
) -> CampaignView:
    """`played` is the campaign's session count and last date; None before the first."""
    count, last = played or (0, None)
    return CampaignView(
        id=campaign.id,
        name=campaign.name,
        system=campaign.system,
        tint=campaign.tint,
        image_version=None if campaign.image_key is None else campaign.image_key[:8],
        session_count=count,
        last_played_at=last,
    )
