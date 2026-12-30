"""An uploaded adventure as one the game master can edit, and picked fixes worked into
one they wrote (#315, ADR-0057)."""

import logging
from collections.abc import Sequence
from dataclasses import dataclass, replace

from app.application.documents import Reading, ReviewDocument
from app.domain.adventures import Adventure
from app.domain.documents import (
    ADVENTURE_PARTS,
    Fix,
    Rewrite,
    SceneMark,
    SceneText,
    as_it_reads,
    read_fixes,
    read_repairs,
    read_rewrite,
    whole_text,
)
from app.domain.shared import ValidationFailed
from app.ports.llm import LLMError, LLMProvider
from app.ports.repositories import AdventureRepo

logger = logging.getLogger(__name__)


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
                made = read_fixes(reply, len(titles), len(job.fixes))
            else:
                made = read_rewrite(reply, read, job.scenes, len(job.fixes))
        except ValueError as exc:
            raise LLMError(f"the rewrite is unreadable: {exc}") from exc
        return repaired(self._llm, made, job.fixes, written)


def repaired(
    llm: LLMProvider, made: Rewrite, fixes: Sequence[Fix], written: Adventure | None
) -> Rewrite:
    """The rewrite after a second reading that repairs the picked holes still in it
    (#334). It is good without one, so a failure here only costs the repairs."""
    if not fixes:
        return made
    if made.outline:
        outline, scenes = made.outline, made.outline.scenes
        parts = {
            name: part.text
            for name in ADVENTURE_PARTS
            if (part := getattr(outline, name))
        }
    else:
        scenes = tuple(
            SceneText(s.title, s.summary or "", s.read_aloud or "")
            for s in written.scenes
        )
        parts = {name: getattr(written, name) or "" for name in ADVENTURE_PARTS}
    try:
        reply = llm.recheck(parts=as_it_reads(parts, scenes, made.changes), fixes=fixes)
        changes = read_repairs(reply, made, len(scenes), len(fixes))
    except (LLMError, ValueError) as exc:
        logger.warning("the rewrite was not checked again: %s", exc)
        return made
    return replace(made, changes=changes)
