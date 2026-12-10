from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, SecretStr

from app.domain.connections import MAX_DESCRIPTION, MAX_TOOLS

NAME = 80
URL = 2_000
TOKEN = 4_000
ToolName = Annotated[str, Field(max_length=200)]


class AddConnectionBody(BaseModel):
    name: str = Field(max_length=NAME)
    url: str = Field(max_length=URL)
    # SecretStr: a repr or a log line shows only asterisks (ADR-0031 decision 9).
    token: SecretStr | None = Field(None, max_length=TOKEN)
    # The GM ticked "questions are sent to this server"; saved only when true.
    consent: bool = False
    # The catalog entry it comes from; omitted for a raw address (Custom).
    catalog_id: str | None = Field(None, alias="catalogId", max_length=40)
    # What it holds, in the GM's words; the assistant reads it to pick sources.
    description: str | None = Field(None, max_length=MAX_DESCRIPTION)


class UpdateConnectionBody(BaseModel):
    """Every field optional: an omitted one is kept. `token: null` removes it."""

    name: str | None = Field(None, max_length=NAME)
    url: str | None = Field(None, max_length=URL)
    token: SecretStr | None = Field(None, max_length=TOKEN)
    tools: list[ToolName] | None = Field(None, max_length=MAX_TOOLS)
    description: str | None = Field(None, max_length=MAX_DESCRIPTION)


class ConnectionOut(BaseModel):
    """Never carries the token, sealed or not; `hasToken` says whether one is saved."""

    model_config = ConfigDict(populate_by_name=True, ser_json_by_alias=True)

    id: int
    name: str
    url: str
    has_token: bool = Field(alias="hasToken")
    tools: list[str]
    campaign_ids: list[str] = Field(alias="campaignIds")
    consented_at: datetime = Field(alias="consentedAt")
    catalog_id: str | None = Field(alias="catalogId")
    description: str | None


class ToolOut(BaseModel):
    model_config = ConfigDict(populate_by_name=True, ser_json_by_alias=True)

    name: str
    # The server's own words: shown to the GM, never to the model.
    description: str
    # The server's claim; false or null cannot be ticked in Settings.
    read_only: bool | None = Field(alias="readOnly")
    query_arg: str | None = Field(alias="queryArg")


class CatalogEntryOut(BaseModel):
    model_config = ConfigDict(populate_by_name=True, ser_json_by_alias=True)

    id: str
    name: str
    category: str
    connect: str
    url: str | None
    # null: any tool the server marks read-only can be ticked.
    allowed_tools: list[str] | None = Field(alias="allowedTools")
    description: str
    setup_help: str = Field(alias="setupHelp")
