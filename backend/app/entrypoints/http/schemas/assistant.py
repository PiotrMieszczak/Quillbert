from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.domain.assistant import Mode


class CreateConversationBody(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    mode: Mode = Mode.RESEARCH
    # Set: an in-character talk with this NPC (ADR-0051).
    character_id: int | None = Field(default=None, alias="characterId")


class ConversationOut(BaseModel):
    model_config = ConfigDict(populate_by_name=True, ser_json_by_alias=True)

    id: int
    campaign_id: str = Field(alias="campaignId")
    mode: Mode
    started_at: datetime = Field(alias="startedAt")
    character_id: int | None = Field(default=None, alias="characterId")
    # What a talk is listed by on its NPC's page (ADR-0051).
    first_line: str | None = Field(default=None, alias="firstLine")
    last_line: str | None = Field(default=None, alias="lastLine")
    lines: int = 0
    checks: int = 0


class CitationOut(BaseModel):
    model_config = ConfigDict(populate_by_name=True, ser_json_by_alias=True)

    label: str
    # Both null for a source outside the index, such as a GM's MCP connection.
    chunk_id: int | None = Field(alias="chunkId")
    document_id: int | None = Field(alias="documentId")
    filename: str
    page_from: int | None = Field(default=None, alias="pageFrom")
    heading: str | None = None
    # "My library" for a GM-library passage (ADR-0027), "External · {name}" for a
    # GM's connection (ADR-0031); null for the campaign's own documents.
    attribution: str | None = None


class MessageOut(BaseModel):
    model_config = ConfigDict(populate_by_name=True, ser_json_by_alias=True)

    id: int
    role: str
    content: str
    created_at: datetime = Field(alias="createdAt")
    mode: Mode
    tool_label: str | None = Field(default=None, alias="toolLabel")
    citations: list[CitationOut] = []
    refused: bool = False
    truncated: bool = False
    filtered: bool = False
