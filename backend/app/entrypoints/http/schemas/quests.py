from pydantic import BaseModel, ConfigDict, Field

from app.domain.quests import MAX_STEPS, QuestStatus
from app.entrypoints.http.schemas.characters import LONG, SHORT

CAMEL = ConfigDict(populate_by_name=True, ser_json_by_alias=True)
STORY = 20_000


class CreateQuestBody(BaseModel):
    model_config = CAMEL

    title: str = Field(max_length=SHORT)
    status: QuestStatus = QuestStatus.AVAILABLE
    parent_quest_id: int | None = Field(None, alias="parentQuestId")
    summary: str | None = Field(None, max_length=LONG)
    description: str | None = Field(None, max_length=STORY)
    reward: str | None = Field(None, max_length=LONG)
    notes: str | None = Field(None, max_length=STORY)
    steps_done: int = Field(0, alias="stepsDone", ge=0, le=MAX_STEPS)
    steps_total: int = Field(0, alias="stepsTotal", ge=0, le=MAX_STEPS)
    giver_character_id: int | None = Field(None, alias="giverCharacterId")
    region_id: int | None = Field(None, alias="regionId")
    adventure_id: int | None = Field(None, alias="adventureId")


class UpdateQuestBody(BaseModel):
    """Every field optional: an omitted field is kept, one sent as null is cleared."""

    model_config = CAMEL

    title: str | None = Field(None, max_length=SHORT)
    status: QuestStatus | None = None
    parent_quest_id: int | None = Field(None, alias="parentQuestId")
    summary: str | None = Field(None, max_length=LONG)
    description: str | None = Field(None, max_length=STORY)
    reward: str | None = Field(None, max_length=LONG)
    notes: str | None = Field(None, max_length=STORY)
    steps_done: int | None = Field(None, alias="stepsDone", ge=0, le=MAX_STEPS)
    steps_total: int | None = Field(None, alias="stepsTotal", ge=0, le=MAX_STEPS)
    giver_character_id: int | None = Field(None, alias="giverCharacterId")
    region_id: int | None = Field(None, alias="regionId")
    adventure_id: int | None = Field(None, alias="adventureId")


class QuestOut(BaseModel):
    model_config = CAMEL

    id: int
    parent_quest_id: int | None = Field(alias="parentQuestId")
    title: str
    status: QuestStatus
    summary: str | None
    description: str | None
    reward: str | None
    notes: str | None
    steps_done: int = Field(alias="stepsDone")
    steps_total: int = Field(alias="stepsTotal")
    giver_character_id: int | None = Field(alias="giverCharacterId")
    region_id: int | None = Field(alias="regionId")
    adventure_id: int | None = Field(alias="adventureId")
