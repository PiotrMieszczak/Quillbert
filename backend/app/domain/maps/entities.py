"""The campaign atlas (ADR-0032): maps and their markers."""

import dataclasses
import re
from dataclasses import dataclass
from enum import StrEnum

from app.domain.campaigns import clean_name
from app.domain.cast import clean_tags
from app.domain.shared import ValidationFailed

MAX_ICON = 40
_COLOR = re.compile(r"#[0-9a-fA-F]{6}")


class TargetType(StrEnum):
    """What a marker may link to. A link to a map is how maps nest."""

    CHARACTER = "character"
    FACTION = "faction"
    MAP = "map"
    REGION = "region"


@dataclass
class Map:
    id: int
    campaign_id: str
    name: str
    image_key: str | None = None
    # The generated document holding the markers' text (ADR-0034).
    source_document_id: int | None = None

    @property
    def sort_key(self) -> tuple[str, int]:
        """List order; the SQL repo orders by lower(name), id."""
        return (self.name.lower(), self.id)


@dataclass
class Marker:
    id: int
    campaign_id: str
    map_id: int
    # Fractions of the image's width and height, so a pin survives a new resolution.
    x: float
    y: float
    title: str
    description: str | None = None
    # GM-private: never in assistant context or the generated source (DEC-004).
    notes: str | None = None
    icon: str | None = None
    color: str | None = None
    # Free labels the GM filters by; part of the generated source (ADR-0034).
    tags: tuple[str, ...] = ()
    target_type: TargetType | None = None
    target_id: int | None = None


def _text(value: str | None) -> str | None:
    return None if value is None else value.strip() or None


def _color(value: str | None) -> str | None:
    # Written into CSS by the client, so only a plain hex colour passes.
    if value is not None and not _COLOR.fullmatch(value):
        raise ValidationFailed("color must be a hex colour like #E8B87A")
    return value


def _fraction(value: float, axis: str) -> float:
    # NaN fails the comparison too.
    if not 0 <= value <= 1:
        raise ValidationFailed(f"{axis} must be between 0 and 1")
    return float(value)


def clean_map(a_map: Map) -> Map:
    return dataclasses.replace(a_map, name=clean_name(a_map.name, "map name"))


def clean_marker(marker: Marker) -> Marker:
    if (marker.target_type is None) != (marker.target_id is None):
        raise ValidationFailed("a link needs both targetType and targetId")
    icon = _text(marker.icon)
    if icon is not None and len(icon) > MAX_ICON:
        raise ValidationFailed(f"icon is longer than {MAX_ICON} characters")
    return dataclasses.replace(
        marker,
        x=_fraction(marker.x, "x"),
        y=_fraction(marker.y, "y"),
        title=clean_name(marker.title, "marker title"),
        description=_text(marker.description),
        notes=_text(marker.notes),
        icon=icon,
        color=_color(marker.color),
        tags=clean_tags(list(marker.tags)),
    )


def source_filename(a_map: Map) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", a_map.name.lower()).strip("-") or "map"
    return f"map-{slug[:80]}.md"


def source_text(a_map: Map, markers: list[Marker]) -> str:
    """The Markdown the assistant may cite (ADR-0034): titles, tags and descriptions,
    in id order so the same markers always give the same bytes. The map's id keeps
    two maps with the same name and markers from sharing one deduped document."""
    parts = [f"# {a_map.name}", f"Campaign atlas map {a_map.id}."]
    for marker in sorted(markers, key=lambda m: m.id):
        parts.append(f"## {marker.title}")
        if marker.tags:
            parts.append(f"Tags: {', '.join(marker.tags)}")
        if marker.description:
            parts.append(marker.description)
    return "\n\n".join(parts) + "\n"
