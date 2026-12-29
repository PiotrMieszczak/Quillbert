import dataclasses
from dataclasses import dataclass
from enum import StrEnum

from app.domain.cast import Relationship, clean_text
from app.domain.shared import ValidationFailed

MAX_LABEL = 120


class EndType(StrEnum):
    """What a connection may join (ADR-0048)."""

    CHARACTER = "character"
    FACTION = "faction"
    QUEST = "quest"
    REGION = "region"


@dataclass(frozen=True, order=True)
class End:
    type: EndType
    id: int


@dataclass(frozen=True)
class Spot:
    """Where a record's card sits on the mind map, in the map's own units."""

    x: float
    y: float


@dataclass
class Edge:
    """Mirrors docs/data-model.md `relationship`: how two records of one campaign are
    connected. It has no direction (DEC-003), so the ends are kept in one fixed order
    and a pair can be stored only once. Named Edge because `Relationship` is the
    five-value enum it carries."""

    id: int
    campaign_id: str
    source: End
    target: End
    kind: Relationship = Relationship.NEUTRAL
    # What the five kinds cannot say: "owes her 200 gold".
    label: str | None = None

    def touches(self, end: End) -> bool:
        return end in (self.source, self.target)


def clean_edge(edge: Edge) -> Edge:
    """The edge with its ends in order and its label cleaned, or ValidationFailed;
    create and update both pass through here."""
    if edge.source == edge.target:
        raise ValidationFailed("a record cannot be connected to itself")
    label = clean_text(edge.label)
    if label is not None and len(label) > MAX_LABEL:
        raise ValidationFailed(f"a label is at most {MAX_LABEL} characters")
    source, target = sorted((edge.source, edge.target))
    return dataclasses.replace(edge, source=source, target=target, label=label)
