from collections.abc import Sequence
from dataclasses import dataclass

from app.domain.cast import Character
from app.domain.documents import (
    MAX_REVIEW,
    Document,
    DocumentStatus,
    Passage,
    Review,
    Shelf,
    in_pages,
    passages,
    read_review,
)
from app.domain.shared import NotFound, ValidationFailed
from app.ports.llm import LLMError, LLMProvider
from app.ports.repositories import CharacterRepo, DocumentRepo

_PARTY = 20
_BIO = 600


@dataclass(frozen=True)
class Reading:
    """A file that may be reviewed: checked, and read whole or for a page range."""

    document: Document
    passages: list[Passage]
    party: list[str]


class ReviewDocument:
    """Reviews one uploaded adventure for plot hooks and plot holes (#218, ADR-0053). It
    reads every indexed passage itself, never search results, and stores nothing
    (BND-007)."""

    def __init__(
        self, documents: DocumentRepo, characters: CharacterRepo, llm: LLMProvider
    ) -> None:
        self._documents = documents
        self._characters = characters
        self._llm = llm

    def read(
        self,
        *,
        campaign_id: str,
        owner_id: str,
        document_id: int,
        page_from: int | None = None,
        page_to: int | None = None,
    ) -> Reading:
        """The file, from the campaign's shelf or the game master's own library. Every
        reason to refuse is raised here, before any model call."""
        document, shelf = self._find(campaign_id, owner_id, document_id)
        if document.status is not DocumentStatus.INDEXED:
            raise ValidationFailed(
                "This file is not ready yet. Check it once it says Indexed."
            )
        if page_from and page_to and page_from > page_to:
            raise ValidationFailed("The first page must come before the last one.")
        whole = passages(self._documents.read_chunks(shelf, document_id))
        chosen = [p for p in in_pages(whole, page_from, page_to) if p.text]
        if not chosen:
            raise ValidationFailed(
                "There is no text on those pages."
                if whole and (page_from or page_to)
                else "There is no text to read in this file."
            )
        length = sum(len(p.text) for p in chosen)
        if length > MAX_REVIEW:
            paged = any(p.page_from is not None for p in chosen)
            way = (
                "so choose the pages to check"
                if paged
                else "so split it into smaller files"
            )
            raise ValidationFailed(
                f"This is {length:,} characters long. Quillbert reads up to"
                f" {MAX_REVIEW:,} at once, {way}."
            )
        return Reading(document, chosen, self._party(campaign_id))

    def review(self, reading: Reading) -> Review:
        reply = self._llm.review(
            title=reading.document.filename,
            passages=reading.passages,
            party=reading.party,
        )
        try:
            return read_review(reply, reading.passages)
        except ValueError as exc:
            raise LLMError(f"the review is unreadable: {exc}") from exc

    def _find(
        self, campaign_id: str, owner_id: str, document_id: int
    ) -> tuple[Document, Shelf]:
        for shelf in (Shelf.campaign(campaign_id), Shelf.gm(owner_id)):
            document = self._documents.get(shelf, document_id)
            if document is not None:
                return document, shelf
        raise NotFound("document not found")

    def _party(self, campaign_id: str) -> list[str]:
        """One line per player character. GM notes are never read (DEC-004)."""
        cast: Sequence[Character] = self._characters.page(
            campaign_id,
            is_player=True,
            relationship=None,
            name_contains=None,
            after=None,
            limit=_PARTY,
        )
        return [_line(character) for character in cast]


def _line(character: Character) -> str:
    profile = character.player_profile
    kind = (
        " ".join(part for part in (profile.race, profile.character_class) if part)
        if profile
        else ""
    ) or character.role
    about = [
        text
        for text in (character.bio, profile and profile.bonds)
        if text and text.strip()
    ]
    line = f"{character.name}, {kind}" if kind else character.name
    return f"{line}: {' '.join(' '.join(about).split())[:_BIO]}" if about else line
