from pydantic import BaseModel, ConfigDict, Field

from app.application.relationships import LinkKind
from app.domain.cast import Relationship
from app.domain.quests import QuestStatus
from app.domain.regions import RegionKind
from app.domain.relationships import MAX_LABEL, EndType

CAMEL = ConfigDict(populate_by_name=True, ser_json_by_alias=True)


class EndBody(BaseModel):
    type: EndType
    id: int = Field(ge=1, lt=2**31)


class CreateRelationshipBody(BaseModel):
    model_config = CAMEL

    source: EndBody
    target: EndBody
    kind: Relationship = Relationship.NEUTRAL
    label: str | None = Field(None, max_length=MAX_LABEL)


class UpdateRelationshipBody(BaseModel):
    """Every field optional: an omitted field is kept, a null label is cleared."""

    model_config = CAMEL

    kind: Relationship | None = None
    label: str | None = Field(None, max_length=MAX_LABEL)


class RelationshipOut(BaseModel):
    model_config = CAMEL

    id: int
    source: EndBody
    target: EndBody
    kind: Relationship
    label: str | None


class GraphNodeOut(BaseModel):
    model_config = CAMEL

    type: EndType
    id: int
    name: str
    is_player: bool = Field(alias="isPlayer")
    role: str | None
    relationship: Relationship | None
    status: QuestStatus | None
    region_kind: RegionKind | None = Field(alias="regionKind")
    x: float | None
    y: float | None


class GraphLinkOut(BaseModel):
    source: EndBody
    target: EndBody
    kind: LinkKind


class GraphOut(BaseModel):
    nodes: list[GraphNodeOut]
    edges: list[RelationshipOut]
    links: list[GraphLinkOut]


class SpotBody(EndBody):
    # Far past any screen; refuses infinity and NaN too.
    x: float = Field(ge=-100_000, le=100_000)
    y: float = Field(ge=-100_000, le=100_000)


class ArrangeGraphBody(BaseModel):
    spots: list[SpotBody] = Field(max_length=5000)
