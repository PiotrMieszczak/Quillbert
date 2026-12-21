from pydantic import BaseModel, ConfigDict, Field

from app.domain.regions import RegionKind
from app.entrypoints.http.schemas.characters import LONG, SHORT
from app.entrypoints.http.schemas.quests import STORY

CAMEL = ConfigDict(populate_by_name=True, ser_json_by_alias=True)


class CreateRegionBody(BaseModel):
    model_config = CAMEL

    name: str = Field(max_length=SHORT)
    kind: RegionKind = RegionKind.SITE
    parent_region_id: int | None = Field(None, alias="parentRegionId")
    is_notable: bool = Field(False, alias="isNotable")
    summary: str | None = Field(None, max_length=LONG)
    description: str | None = Field(None, max_length=STORY)
    read_aloud: str | None = Field(None, alias="readAloud", max_length=STORY)
    notes: str | None = Field(None, max_length=STORY)
    tags: list[str] = Field(default_factory=list)


class UpdateRegionBody(BaseModel):
    """Every field optional: an omitted field is kept, one sent as null is cleared."""

    model_config = CAMEL

    name: str | None = Field(None, max_length=SHORT)
    kind: RegionKind | None = None
    parent_region_id: int | None = Field(None, alias="parentRegionId")
    is_notable: bool | None = Field(None, alias="isNotable")
    summary: str | None = Field(None, max_length=LONG)
    description: str | None = Field(None, max_length=STORY)
    read_aloud: str | None = Field(None, alias="readAloud", max_length=STORY)
    notes: str | None = Field(None, max_length=STORY)
    tags: list[str] | None = None


class RegionOut(BaseModel):
    model_config = CAMEL

    id: int
    parent_region_id: int | None = Field(alias="parentRegionId")
    name: str
    kind: RegionKind
    is_notable: bool = Field(alias="isNotable")
    summary: str | None
    description: str | None
    read_aloud: str | None = Field(alias="readAloud")
    notes: str | None
    tags: list[str]
