"""The vetted apps a GM can connect (ADR-0031 decision 2: a constant in the repo).

Descriptions are ours, written for the GM. A server's own tool text is untrusted
(ADR-0031 CON-002) and never shown on a catalog card.
"""

from dataclasses import dataclass
from enum import StrEnum

from app.domain.shared import DomainError, ValidationFailed


class Connect(StrEnum):
    SIGNIN = "signin"  # a hosted server reached with OAuth (#197)
    SERVER = "server"  # an address the GM runs and gives us
    BUILTIN = "builtin"  # served inside Quillbert (#198)


class ToolNotAllowed(DomainError):
    """A tool outside a catalog entry's allowlist was ticked."""


@dataclass(frozen=True)
class CatalogEntry:
    id: str
    name: str
    category: str  # rules, notes or boards
    connect: Connect
    description: str
    setup_help: str
    # The fixed address of a sign-in entry; a server entry takes the GM's.
    url: str | None = None
    # Tools that may be ticked. None: any tool the server marks read-only (Custom).
    allowed_tools: tuple[str, ...] | None = None


CATALOG: tuple[CatalogEntry, ...] = (
    CatalogEntry(
        id="notion",
        name="Notion",
        category="notes",
        connect=Connect.SIGNIN,
        url="https://mcp.notion.com/mcp",
        # Set from the live tool list when sign-in lands (#197); none until then.
        allowed_tools=(),
        description=(
            "Pages and databases you share with Quillbert: session notes, wikis, "
            "NPC tables."
        ),
        setup_help="Sign in with Notion and pick the pages Quillbert may read.",
    ),
    CatalogEntry(
        id="miro",
        name="Miro",
        category="boards",
        connect=Connect.SIGNIN,
        url="https://mcp.miro.com",
        allowed_tools=(),
        description=(
            "Boards you pick: maps, relationship webs, faction charts and session "
            "plans."
        ),
        setup_help="Sign in with Miro and choose a team.",
    ),
    CatalogEntry(
        id="obsidian",
        name="Obsidian",
        category="notes",
        connect=Connect.SERVER,
        # The read tools of cyanheads/obsidian-mcp-server 3.x; its writes are left out.
        allowed_tools=(
            "obsidian_search_notes",
            "obsidian_get_note",
            "obsidian_list_notes",
            "obsidian_list_tags",
        ),
        description=(
            "Your vault, through an MCP server you host. Quillbert searches and "
            "reads notes, never writes them."
        ),
        setup_help=(
            "Run obsidian-mcp-server with MCP_TRANSPORT_TYPE=http and auth on, "
            "behind HTTPS, then give its /mcp address and token."
        ),
    ),
    CatalogEntry(
        id="srd",
        name="5e rules reference",
        category="rules",
        connect=Connect.BUILTIN,
        allowed_tools=(),
        description="SRD 5.2 rules, spells and monsters, cited to the page.",
        setup_help="Built in: nothing leaves Quillbert.",
    ),
    CatalogEntry(
        id="custom",
        name="Custom server",
        category="other",
        connect=Connect.SERVER,
        description=(
            "Any MCP server you run that speaks Streamable HTTP, such as your own "
            "VTT bridge. Only its read-only tools can be ticked."
        ),
        setup_help="Give its https address, and a token if it needs one.",
    ),
)

_BY_ID = {entry.id: entry for entry in CATALOG}


def catalog_entry(entry_id: str) -> CatalogEntry:
    entry = _BY_ID.get(entry_id)
    if entry is None:
        raise ValidationFailed("unknown catalog entry")
    return entry


def check_tools(entry_id: str | None, tools: list[str]) -> None:
    """Refuse a tool its catalog entry does not allow."""
    if entry_id is None:
        return
    allowed = catalog_entry(entry_id).allowed_tools
    if allowed is None:
        return
    refused = sorted(set(tools) - set(allowed))
    if refused:
        raise ToolNotAllowed(f"not allowed for this app: {', '.join(refused)}")
