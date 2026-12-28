from datetime import date

from pydantic import BaseModel, ConfigDict, Field

from app.entrypoints.http.schemas.characters import SHORT
from app.entrypoints.http.schemas.quests import STORY

CAMEL = ConfigDict(populate_by_name=True, ser_json_by_alias=True)
# A long evening's notes, or a pasted chat log.
LOG = 100_000


class CreateSessionBody(BaseModel):
    model_config = CAMEL

    title: str = Field(max_length=SHORT)
    played_on: date = Field(alias="playedOn")
    duration: str | None = Field(None, max_length=SHORT)
    tags: list[str] = Field(default_factory=list)
    summary: str | None = Field(None, max_length=STORY)
    log: str | None = Field(None, max_length=LOG)


class UpdateSessionBody(BaseModel):
    """Every field optional: an omitted field is kept, one sent as null is cleared."""

    model_config = CAMEL

    title: str | None = Field(None, max_length=SHORT)
    played_on: date | None = Field(None, alias="playedOn")
    duration: str | None = Field(None, max_length=SHORT)
    tags: list[str] | None = None
    summary: str | None = Field(None, max_length=STORY)
    log: str | None = Field(None, max_length=LOG)


class SessionOut(BaseModel):
    model_config = CAMEL

    id: int
    title: str
    played_on: date = Field(alias="playedOn")
    duration: str | None
    tags: list[str]
    summary: str | None
    log: str | None


class LogLineOut(BaseModel):
    number: int
    text: str


class SummaryPartOut(BaseModel):
    """`sources` are the log's lines the text rests on; none means it is an idea."""

    text: str
    sources: list[LogLineOut]


class SummaryDraftOut(BaseModel):
    parts: list[SummaryPartOut]
