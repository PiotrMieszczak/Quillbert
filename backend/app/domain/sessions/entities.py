import dataclasses
import re
from dataclasses import dataclass
from datetime import date

from app.domain.campaigns import clean_name
from app.domain.cast import clean_tags, clean_text
from app.domain.shared import ValidationFailed

# "3h 40m", or a word such as "short"; free text, only shown.
MAX_DURATION = 40


@dataclass
class GameSession:
    """One played session. Mirrors docs/data-model.md `session`; the longer name keeps
    it apart from a database or sign-in session."""

    id: int
    campaign_id: str
    title: str
    played_on: date
    duration: str | None = None
    tags: tuple[str, ...] = ()
    summary: str | None = None
    # What happened, as plain text (DEC-019).
    log: str | None = None
    # The generated document the assistant cites, once there is text (ADR-0034).
    source_document_id: int | None = None

    @property
    def sort_key(self) -> tuple[date, int]:
        """Sort descending for newest first; two on one day: the later one made."""
        return (self.played_on, self.id)


def clean_session(session: GameSession) -> GameSession:
    """The session with its text cleaned, or ValidationFailed; create and update both
    pass through here."""
    duration = clean_text(session.duration)
    if duration is not None and len(duration) > MAX_DURATION:
        raise ValidationFailed(f"duration is longer than {MAX_DURATION} characters")
    return dataclasses.replace(
        session,
        title=clean_name(session.title, "session title"),
        duration=duration,
        tags=clean_tags(list(session.tags)),
        summary=clean_text(session.summary),
        log=clean_text(session.log),
    )


def source_filename(session: GameSession) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", session.title.lower()).strip("-") or "session"
    return f"session-{session.played_on.isoformat()}-{slug[:80]}.md"


def source_text(session: GameSession) -> str | None:
    """The Markdown the assistant may cite, by the ADR-0034 method, or None when the
    GM has written nothing yet. The session's id keeps two sessions with the same text
    from sharing one deduped document."""
    if session.log is None and session.summary is None:
        return None
    parts = [
        f"# {session.title}",
        f"Session {session.id}, played on {session.played_on.isoformat()}.",
    ]
    if session.tags:
        parts.append(f"Tags: {', '.join(session.tags)}")
    # A citation shows the heading, so each one names its session.
    if session.summary is not None:
        parts += [f"## {session.title}: summary", session.summary]
    if session.log is not None:
        parts += [f"## {session.title}: log", session.log]
    return "\n\n".join(parts) + "\n"
