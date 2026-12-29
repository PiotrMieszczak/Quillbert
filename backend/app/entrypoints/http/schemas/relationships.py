from pydantic import BaseModel, ConfigDict, Field

from app.domain.cast import Relationship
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
