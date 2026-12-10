"""The GM's app-side profile (docs/data-model.md § User). Credentials stay in Supabase
Auth (ADR-0020); this holds only what the GM shows as themselves."""

from dataclasses import dataclass

from app.domain.shared import ValidationFailed

DISPLAY_NAME_MAX = 60
TABLE_NAME_MAX = 80
# Sent with every reply (ADR-0026), so it is bounded against the prompt budget.
STYLE_GUIDE_MAX = 4_000
# An uploaded avatar is refused above this, before it is decoded.
AVATAR_MAX_BYTES = 2 * 1024 * 1024
# Every stored avatar is re-encoded to a square of this many pixels.
AVATAR_SIZE = 256
FALLBACK_NAME = "Game Master"


@dataclass
class Profile:
    user_id: str  # the Supabase Auth user id, as on campaign.owner_id
    display_name: str
    table_name: str | None = None
    avatar_key: str | None = None
    # The GM's writing standards, after the system prompt in every campaign (ADR-0026).
    style_guide: str | None = None


def display_name(value: str) -> str:
    """The name trimmed, or ValidationFailed when it is empty or too long."""
    name = value.strip()
    if not name:
        raise ValidationFailed("display name can't be empty")
    if len(name) > DISPLAY_NAME_MAX:
        raise ValidationFailed(
            f"display name must be {DISPLAY_NAME_MAX} characters or fewer"
        )
    return name


def table_name(value: str | None) -> str | None:
    """The table or group name trimmed; empty means none."""
    name = (value or "").strip()
    if len(name) > TABLE_NAME_MAX:
        raise ValidationFailed(
            f"table name must be {TABLE_NAME_MAX} characters or fewer"
        )
    return name or None


def style_guide(value: str | None) -> str | None:
    """The guide with outer blank space removed; empty means none."""
    guide = (value or "").strip()
    if len(guide) > STYLE_GUIDE_MAX:
        raise ValidationFailed(
            f"style guide must be {STYLE_GUIDE_MAX:,} characters or fewer"
        )
    return guide or None


def default_display_name(email: str | None) -> str:
    """A first name for a new profile: the email's local part, else a generic one."""
    local = (email or "").partition("@")[0].strip()[:DISPLAY_NAME_MAX].strip()
    return local or FALLBACK_NAME
