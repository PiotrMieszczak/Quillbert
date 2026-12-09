from pydantic import BaseModel, ConfigDict, Field

from app.domain.maps import TargetType
from app.entrypoints.http.schemas.characters import LONG, SHORT

CAMEL = ConfigDict(populate_by_name=True, ser_json_by_alias=True)


class MapBody(BaseModel):
    name: str


class MapOut(BaseModel):
    model_config = CAMEL

    id: int
    name: str
    image_url: str | None = Field(alias="imageUrl")


class CreateMarkerBody(BaseModel):
    model_config = CAMEL

    x: float
    y: float
    title: str
    description: str | None = Field(None, max_length=LONG)
    notes: str | None = Field(None, max_length=20_000)
    icon: str | None = Field(None, max_length=SHORT)
    color: str | None = None
    tags: list[str] = Field(default_factory=list)
    target_type: TargetType | None = Field(None, alias="targetType")
    target_id: int | None = Field(None, alias="targetId")


class UpdateMarkerBody(CreateMarkerBody):
    """Every field optional: an omitted field is kept, one sent as null is cleared."""

    x: float | None = None
    y: float | None = None
    title: str | None = None
    tags: list[str] | None = None


class MarkerOut(BaseModel):
    model_config = CAMEL

    id: int
    x: float
    y: float
    title: str
    description: str | None
    # GM-private (DEC-004): returned to its owner here, never sent to the assistant.
    notes: str | None
    icon: str | None
    color: str | None
    tags: list[str]
    target_type: TargetType | None = Field(alias="targetType")
    target_id: int | None = Field(alias="targetId")
