from dataclasses import dataclass
from datetime import date, datetime
from typing import Any

from app.domain.assistant import Citation, Mode, Role
from app.domain.campaigns import System
from app.domain.cast import PlayerProfile, Relationship
from app.domain.documents import DocumentKind, DocumentStatus


@dataclass(frozen=True)
class ConversationView:
    id: int
    campaign_id: str
    mode: Mode
    started_at: datetime
    # A talk's NPC, and the lines the Talks tab lists it by (ADR-0051).
    character_id: int | None = None
    first_line: str | None = None
    last_line: str | None = None
    lines: int = 0
    checks: int = 0


@dataclass(frozen=True)
class MessageView:
    id: int
    role: Role
    content: str
    created_at: datetime
    mode: Mode
    tool_label: str | None
    citations: tuple[Citation, ...] = ()
    # The reply is the refusal: nothing in the material answered it.
    refused: bool = False
    # The token ceiling cut the reply.
    truncated: bool = False
    # The provider's content filter stopped the reply (#341).
    filtered: bool = False


@dataclass(frozen=True)
class CampaignView:
    id: str
    name: str
    system: System
    tint: str
    # Changes whenever the banner does; None when there is no banner.
    image_version: str | None
    session_count: int
    last_played_at: date | None


@dataclass(frozen=True)
class CharacterView:
    id: int
    name: str
    is_player: bool
    relationship: Relationship
    role: str | None
    level: int | None
    location: str | None
    disposition: str | None
    species: str | None
    appearance: str | None
    voice: str | None
    last_seen: str | None
    stats: dict[str, Any]
    tags: tuple[str, ...]
    quote: str | None
    notes: str | None
    bio: str | None
    # Changes whenever the portrait does; None when there is none.
    portrait_version: str | None
    portrait_generated: bool
    player_profile: PlayerProfile | None


@dataclass(frozen=True)
class CharacterPage:
    items: tuple[CharacterView, ...]
    # Opaque; None on the last page.
    next_cursor: str | None


@dataclass(frozen=True)
class CampaignImage:
    data: bytes
    media_type: str


@dataclass(frozen=True)
class DocumentView:
    id: int
    filename: str
    kind: DocumentKind
    page_count: int | None
    meta: str | None
    status: DocumentStatus
    progress: int
    error: str | None
    systems: tuple[str, ...] = ()
    # Set for a note only (ADR-0061).
    title: str | None = None


@dataclass(frozen=True)
class NoteView:
    document: DocumentView
    text: str
    saved_at: datetime


@dataclass(frozen=True)
class NoteResult:
    note: NoteView
    # False when the campaign already had this very note.
    created: bool


@dataclass(frozen=True)
class UploadResult:
    document: DocumentView
    # False when the campaign already had these bytes and that document is returned.
    created: bool


@dataclass(frozen=True)
class TurnStarted:
    conversation_id: int
    run_id: str
    message_id: int


@dataclass(frozen=True)
class TurnSearched:
    """The retrieval step ran; `result` is the line the tool chip shows."""

    query: str
    result: str


@dataclass(frozen=True)
class TurnDelta:
    message_id: int
    text: str


@dataclass(frozen=True)
class TurnFinished:
    conversation_id: int
    run_id: str
    message_id: int


@dataclass(frozen=True)
class TurnCited:
    citation: Citation


@dataclass(frozen=True)
class TurnToolCall:
    """The model called a UI tool; the browser runs it after the run (ADR-0037)."""

    id: str
    name: str
    arguments: str


@dataclass(frozen=True)
class TurnTruncated:
    """The token ceiling cut the reply; the panel says so."""


@dataclass(frozen=True)
class TurnFiltered:
    """The provider's content filter stopped the reply; the panel says so (#341)."""


@dataclass(frozen=True)
class TurnRefused:
    """The stored reply is the refusal; the panel shows what to do next."""


@dataclass(frozen=True)
class TurnFailed:
    """The turn ended with no assistant message stored."""

    code: str
    message: str


TurnEvent = (
    TurnStarted
    | TurnSearched
    | TurnDelta
    | TurnCited
    | TurnToolCall
    | TurnRefused
    | TurnTruncated
    | TurnFiltered
    | TurnFinished
    | TurnFailed
)
