from app.domain.sessions import (
    MAX_SUMMARY_LOG,
    SummaryPart,
    log_lines,
    read_summary,
)
from app.domain.shared import NotFound, ValidationFailed
from app.ports.llm import LLMError, LLMProvider
from app.ports.repositories import SessionRepo


class DraftSessionSummary:
    """Drafts a session's summary from its whole saved log (AC-012, ADR-0042). It
    reads the record itself, never search results, and stores nothing (BND-007)."""

    def __init__(self, repo: SessionRepo, llm: LLMProvider) -> None:
        self._repo = repo
        self._llm = llm

    def execute(self, *, campaign_id: str, session_id: int) -> list[SummaryPart]:
        session = self._repo.get(campaign_id, session_id)
        if session is None:
            raise NotFound("session not found")
        if session.log is None:
            raise ValidationFailed("This session has no saved log to summarise yet.")
        if len(session.log) > MAX_SUMMARY_LOG:
            raise ValidationFailed(
                f"This log is {len(session.log):,} characters long. Quillbert reads a"
                f" whole log of up to {MAX_SUMMARY_LOG:,}, so shorten it or split it"
                " into two sessions."
            )
        lines = log_lines(session.log)
        parts = read_summary(
            self._llm.summarise(title=session.title, lines=lines), lines
        )
        if not any(part.sources for part in parts):
            raise LLMError("the summary cites no line of the log")
        return parts
