import dataclasses
from dataclasses import dataclass
from enum import StrEnum

from app.domain.campaigns import clean_name
from app.domain.cast import clean_tags, clean_text
from app.domain.shared import ValidationFailed


class RegionKind(StrEnum):
    """The scale of a place (docs/data-model.md, Region); one entity at every scale
    (DEC-006)."""

    REALM = "realm"
    SETTLEMENT = "settlement"
    DISTRICT = "district"
    SITE = "site"
    BUILDING = "building"
    WILDERNESS = "wilderness"


@dataclass
class Region:
    """Mirrors docs/data-model.md `region`. Belongs to one campaign; only the name is
    required. `is_notable` surfaces it on its ancestors' pages, apart from where it
    nests (DEC-006). `image_path` is deferred."""

    id: int
    campaign_id: str
    name: str
    kind: RegionKind = RegionKind.SITE
    parent_region_id: int | None = None
    is_notable: bool = False
    summary: str | None = None
    description: str | None = None
    read_aloud: str | None = None
    # GM-private, as on a character (DEC-004).
    notes: str | None = None
    tags: tuple[str, ...] = ()


def clean_region(region: Region) -> Region:
    """The region with its text cleaned, or ValidationFailed; create and update both
    pass through here."""
    if region.parent_region_id is not None and region.parent_region_id == region.id:
        raise ValidationFailed("a region cannot be inside itself")
    return dataclasses.replace(
        region,
        name=clean_name(region.name, "region name"),
        summary=clean_text(region.summary),
        description=clean_text(region.description),
        read_aloud=clean_text(region.read_aloud),
        notes=clean_text(region.notes),
        tags=clean_tags(list(region.tags)),
    )
