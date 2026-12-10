from pydantic import BaseModel, ConfigDict, Field

from app.domain.profiles import DISPLAY_NAME_MAX, STYLE_GUIDE_MAX, TABLE_NAME_MAX


class UpdateSettingsBody(BaseModel):
    """Every field optional: an omitted one is kept. `tableName: null` or "" clears it.
    An unknown field is a 422, so a typo is never silently ignored."""

    model_config = ConfigDict(populate_by_name=True, extra="forbid")

    # Lengths are checked again after trimming, in the domain.
    display_name: str | None = Field(
        None, alias="displayName", max_length=DISPLAY_NAME_MAX + 40
    )
    table_name: str | None = Field(
        None, alias="tableName", max_length=TABLE_NAME_MAX + 40
    )
    # Exact here: a longer guide is a 422 before anything is trimmed.
    style_guide: str | None = Field(
        None, alias="styleGuide", max_length=STYLE_GUIDE_MAX
    )


class SettingsOut(BaseModel):
    model_config = ConfigDict(populate_by_name=True, ser_json_by_alias=True)

    display_name: str = Field(alias="displayName")
    table_name: str | None = Field(alias="tableName")
    style_guide: str | None = Field(alias="styleGuide")
    email: str | None
    avatar_url: str | None = Field(alias="avatarUrl")
