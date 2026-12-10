"""A GM's MCP connection: a read-only knowledge source (ADR-0031)."""

import dataclasses
from dataclasses import dataclass, field
from datetime import datetime
from urllib.parse import urlsplit

from app.domain.shared import ValidationFailed

# ADR-0031 decision 5.
MAX_CONNECTIONS = 3
# The client keeps at most 50 tools of a server, so more could never be ticked.
MAX_TOOLS = 50


@dataclass
class Connection:
    """Owned by one GM, not by a campaign (ADR-0031 NEG-003); `campaign_ids` are the
    campaigns it is switched on for, none until the GM switches one on."""

    id: int
    owner_id: str
    name: str
    url: str
    # When the GM agreed that questions leave Quillbert (decision 8).
    consented_at: datetime
    # The bearer token as the secret box sealed it; the plain token never lives here.
    sealed_token: str | None = None
    # Tools the GM ticked; each turn calls these with the question (#160).
    tools: list[str] = field(default_factory=list)
    campaign_ids: list[str] = field(default_factory=list)
    # The catalog entry it was added from (#195); None for one added by raw URL.
    catalog_id: str | None = None


def clean_connection(connection: Connection) -> Connection:
    """Trim the name and tools and refuse a URL that is not plain HTTPS. The address
    guard still checks the host on every call; nothing here resolves it."""
    name = " ".join(connection.name.split())
    if not name:
        raise ValidationFailed("name is required")
    url = connection.url.strip()
    try:
        parts = urlsplit(url)
        _ = parts.port  # raises on a malformed port
    except ValueError as exc:
        raise ValidationFailed("url must be a plain https address") from exc
    if (
        parts.scheme != "https"
        or not parts.hostname
        or parts.username
        or parts.password
    ):
        raise ValidationFailed("url must be a plain https address")
    tools = list(dict.fromkeys(t.strip() for t in connection.tools if t.strip()))
    if len(tools) > MAX_TOOLS:
        raise ValidationFailed(f"at most {MAX_TOOLS} tools can be ticked")
    return dataclasses.replace(connection, name=name, url=url, tools=tools)
