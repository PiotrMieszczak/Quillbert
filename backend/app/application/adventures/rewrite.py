"""An uploaded adventure as one the game master can edit, and picked fixes worked into
one they wrote (#315, ADR-0057)."""

from collections.abc import Sequence
from dataclasses import dataclass

from app.application.documents import Reading, ReviewDocument
from app.domain.adventures import Adventure
from app.domain.documents import (
    Fix,
    Rewrite,
    SceneMark,
    read_fixes,
    read_rewrite,
    whole_text,
)
from app.domain.shared import ValidationFailed
from app.ports.llm import LLMError, LLMProvider
from app.ports.repositories import AdventureRepo


@dataclass(frozen=True)
class RewriteJob:
    """A checked request: what to read, and what to do with it."""

    reading: Reading
    scenes: tuple[SceneMark, ...]
    fixes: tuple[Fix, ...]
    # The adventure the file was made from; None for an uploaded one.
    adventure: Adventure | None


class RewriteAdventure:
    """Reads the whole file again, as its check did, and stores nothing (BND-007)."""

    def __init__(
        self, documents: ReviewDocument, adventures: AdventureRepo, llm: LLMProvider
    ) -> None:
        self._documents = documents
        self._adventures = adventures
        self._llm = llm

    def read(
        self,
        *,
        campaign_id: str,
        owner_id: str,
        document_id: int,
        scenes: Sequence[SceneMark],
        fixes: Sequence[Fix],
        page_from: int | None = None,
        page_to: int | None = None,
    ) -> RewriteJob:
        """Every reason to refuse is raised here, before any model call. `scenes` are
        the check's, by where they open in the same pages."""
        reading = self._documents.read(
            campaign_id=campaign_id,
            owner_id=owner_id,
            document_id=document_id,
            page_from=page_from,
            page_to=page_to,
        )
        adventure = next(
            (
                a
                for a in self._adventures.list(campaign_id)
                if a.source_document_id == document_id
            ),
            None,
        )
        if adventure is not None:
            if not fixes:
                raise ValidationFailed("Pick at least one fix to work in.")
            return RewriteJob(reading, (), tuple(fixes), adventure)
        length = len(whole_text(reading.passages))
        if not scenes or any(scene.start >= length for scene in scenes):
            raise ValidationFailed(
                "Check this file again first: its scenes are not known."
            )
        return RewriteJob(reading, tuple(scenes), tuple(fixes), None)

    def rewrite(self, job: RewriteJob) -> Rewrite:
        written = job.adventure
        titles = [s.title for s in (written.scenes if written else job.scenes)]
        read = job.reading.passages
        reply = self._llm.rewrite(
            title=written.title if written else job.reading.document.filename,
            passages=read,
            scenes=titles,
            fixes=job.fixes,
            is_written=written is not None,
        )
        try:
            if written:
                return read_fixes(reply, len(titles), len(job.fixes))
            return read_rewrite(reply, read, job.scenes, len(job.fixes))
        except ValueError as exc:
            raise LLMError(f"the rewrite is unreadable: {exc}") from exc
