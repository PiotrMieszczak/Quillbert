from pydantic import BaseModel, ConfigDict, Field

from app.domain.adventures import (
    MAX_ENDINGS,
    MAX_HOOKS,
    MAX_INVOLVED,
    MAX_LEVELS,
    MAX_SCENES,
    AdventureStatus,
    HookKind,
)
from app.entrypoints.http.schemas.characters import LONG, SHORT
from app.entrypoints.http.schemas.quests import STORY

CAMEL = ConfigDict(populate_by_name=True, ser_json_by_alias=True)


class HookIO(BaseModel):
    model_config = CAMEL

    # Left out or 0 for a new one.
    id: int = 0
    text: str = Field(max_length=LONG)
    kind: HookKind = HookKind.SOCIAL
    motivation: str | None = Field(None, max_length=SHORT)
    is_proactive: bool = Field(False, alias="isProactive")


class SceneIO(BaseModel):
    model_config = CAMEL

    # Left out or 0 for a new one.
    id: int = 0
    title: str = Field(max_length=SHORT)
    purpose: str | None = Field(None, max_length=SHORT)
    summary: str | None = Field(None, max_length=LONG)
    read_aloud: str | None = Field(None, alias="readAloud", max_length=STORY)
    gm_notes: str | None = Field(None, alias="gmNotes", max_length=STORY)
    region_id: int | None = Field(None, alias="regionId")
    is_optional: bool = Field(False, alias="isOptional")


class InvolvedIO(BaseModel):
    id: int
    role: str | None = Field(None, max_length=SHORT)


class _Fields(BaseModel):
    model_config = CAMEL

    premise: str | None = Field(None, max_length=STORY)
    background: str | None = Field(None, max_length=STORY)
    timeline: str | None = Field(None, max_length=STORY)
    level_range: str | None = Field(None, alias="levelRange", max_length=MAX_LEVELS)
    region_id: int | None = Field(None, alias="regionId")
    notes: str | None = Field(None, max_length=STORY)


class CreateAdventureBody(_Fields):
    title: str = Field(max_length=SHORT)
    status: AdventureStatus = AdventureStatus.DRAFT
    endings: list[str] = Field(default_factory=list, max_length=MAX_ENDINGS)
    hooks: list[HookIO] = Field(default_factory=list, max_length=MAX_HOOKS)
    scenes: list[SceneIO] = Field(default_factory=list, max_length=MAX_SCENES)
    characters: list[InvolvedIO] = Field(default_factory=list, max_length=MAX_INVOLVED)
    factions: list[InvolvedIO] = Field(default_factory=list, max_length=MAX_INVOLVED)


class UpdateAdventureBody(_Fields):
    """Every field optional: an omitted field is kept, one sent as null is cleared. A
    list is replaced whole, in the order sent."""

    title: str | None = Field(None, max_length=SHORT)
    status: AdventureStatus | None = None
    endings: list[str] | None = Field(None, max_length=MAX_ENDINGS)
    hooks: list[HookIO] | None = Field(None, max_length=MAX_HOOKS)
    scenes: list[SceneIO] | None = Field(None, max_length=MAX_SCENES)
    characters: list[InvolvedIO] | None = Field(None, max_length=MAX_INVOLVED)
    factions: list[InvolvedIO] | None = Field(None, max_length=MAX_INVOLVED)


class AdventureOut(_Fields):
    id: int
    title: str
    status: AdventureStatus
    # Its generated document, which the plot-hole check reads; null while only the
    # title is written.
    source_document_id: int | None = Field(alias="sourceDocumentId")
    endings: list[str]
    hooks: list[HookIO]
    scenes: list[SceneIO]
    characters: list[InvolvedIO]
    factions: list[InvolvedIO]
