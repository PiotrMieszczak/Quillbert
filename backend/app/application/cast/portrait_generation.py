"""Generated portraits (ADR-0036): a draft the GM accepts, never a write."""

import logging
import threading
from dataclasses import dataclass
from datetime import date

from app.domain.campaigns import SNIFF_BYTES, image_type
from app.domain.cast import Character
from app.domain.shared import DomainError, NotFound, RateLimited, ValidationFailed
from app.ports.clock import Clock
from app.ports.embeddings import Embedder, EmbeddingUnavailable
from app.ports.images import (
    DEFAULT_PORTRAIT_STYLE,
    PORTRAIT_STYLES,
    ImageGenerator,
    ImageUnavailable,
)
from app.ports.llm import LLMError, LLMProvider
from app.ports.repositories import CharacterRepo
from app.ports.search import ChunkSearch

logger = logging.getLogger(__name__)

MAX_DESCRIPTION = 1000
_BIO_CHARS = 400
# Passages about the species the look is written from.
_LOOK_HITS = 4


@dataclass(frozen=True)
class PortraitPrompt:
    description: str
    style: str
    styles: tuple[str, ...]


@dataclass(frozen=True)
class PortraitDraft:
    data: bytes
    media_type: str
    model: str


class ImageBudget:
    """Per-user images a day and a global spend a day, by UTC date (ADR-0036
    decision 7). A slot is taken before the call and given back if nothing was made,
    so parallel clicks cannot pass the limit.

    shortcut: counts in this process only and resets on restart, like RateLimit; the
    OpenRouter key's own spending limit is the backstop. Move to Postgres with the
    ADR-0028 spend cap.
    """

    def __init__(self, clock: Clock, *, per_user: int, daily_usd: float) -> None:
        self._clock = clock
        self._per_user = per_user
        self._daily_usd = daily_usd
        self._day: date | None = None
        self._counts: dict[str, int] = {}
        self._spent = 0.0
        self._lock = threading.Lock()

    def _roll(self) -> None:
        today = self._clock.now().date()
        if today != self._day:
            self._day, self._counts, self._spent = today, {}, 0.0

    def take(self, user_id: str) -> None:
        with self._lock:
            self._roll()
            if self._spent >= self._daily_usd:
                raise RateLimited("image generation is paused until tomorrow")
            if self._counts.get(user_id, 0) >= self._per_user:
                raise RateLimited(
                    f"you have made {self._per_user} images today; try again tomorrow"
                )
            self._counts[user_id] = self._counts.get(user_id, 0) + 1

    def give_back(self, user_id: str) -> None:
        with self._lock:
            self._roll()
            self._counts[user_id] = max(0, self._counts.get(user_id, 0) - 1)

    def spend(self, cost_usd: float | None) -> None:
        with self._lock:
            self._roll()
            self._spent += cost_usd or 0.0


def describe(character: Character) -> str:
    """A starting description from the saved fields. GM notes are left out
    (DEC-004)."""
    parts = [
        character.name if not character.role else f"{character.name}, {character.role}"
    ]
    profile = character.player_profile
    if profile is not None:
        kind = " ".join(x for x in (profile.race, profile.character_class) if x)
        if kind:
            parts.append(kind)
    if character.location:
        parts.append(f"From {character.location}")
    if character.tags:
        parts.append(", ".join(character.tags))
    if character.bio:
        bio = " ".join(character.bio.split())
        parts.append(
            bio if len(bio) <= _BIO_CHARS else bio[:_BIO_CHARS].rsplit(" ", 1)[0]
        )
    return ". ".join(p.rstrip(".") for p in parts) + "."


class SuggestPortraitPrompt:
    """A starting physical description for a portrait (#234). The chat model writes
    it from the character's look, species and role, grounded in passages about the
    species from the campaign and the GM's library; the GM edits it before any image
    is made. Without a model, or when it fails, the saved fields stand in."""

    def __init__(
        self,
        repo: CharacterRepo,
        llm: LLMProvider | None = None,
        search: ChunkSearch | None = None,
        embedder: Embedder | None = None,
    ) -> None:
        self._repo = repo
        self._llm = llm
        self._search = search
        self._embedder = embedder

    def execute(
        self,
        *,
        campaign_id: str,
        character_id: int,
        owner_id: str | None = None,
        system_id: str | None = None,
        setting: str | None = None,
    ) -> PortraitPrompt:
        character = self._repo.get(campaign_id, character_id)
        if character is None:
            raise NotFound("character not found")
        return PortraitPrompt(
            description=self._describe(
                character, (campaign_id, owner_id, system_id), setting
            )[:MAX_DESCRIPTION],
            style=DEFAULT_PORTRAIT_STYLE,
            styles=PORTRAIT_STYLES,
        )

    def _describe(
        self,
        character: Character,
        reach: tuple[str, str | None, str | None],
        setting: str | None,
    ) -> str:
        fallback = character.appearance or describe(character)
        if self._llm is None:
            return fallback
        species = _species(character)
        # What the species looks like is in the rules, not in the character's story.
        query = f"{species} appearance" if species else f"{character.role or ''} look"
        hits = self._hits(reach, query) if species or character.role else []
        try:
            return self._llm.describe_look(
                character=_look_input(character), setting=setting, hits=hits
            )
        except LLMError:
            logger.warning("look description failed; using the saved fields")
            return fallback

    def _hits(self, reach: tuple[str, str | None, str | None], query: str) -> list:
        if self._search is None:
            return []
        vector = None
        if self._embedder is not None:
            try:
                vector = self._embedder.embed([query], "query")[0]
            except EmbeddingUnavailable:
                vector = None
        return self._search.search(*reach, query, vector, _LOOK_HITS)


def _species(character: Character) -> str | None:
    profile = character.player_profile
    return character.species or (profile.race if profile is not None else None)


def _look_input(character: Character) -> str:
    """The fields that bear on the look, labelled. GM notes never (DEC-004)."""
    profile = character.player_profile
    fields = [
        ("Name", character.name),
        ("Species", _species(character)),
        ("Appearance (the game master's own words; follow them)", character.appearance),
        ("Role", character.role),
        ("Class", profile.character_class if profile else None),
        ("Location", character.location),
        ("Disposition", character.disposition),
        (
            "Story (for visible details only)",
            character.bio and character.bio[:_BIO_CHARS],
        ),
    ]
    return "\n".join(f"{label}: {value}" for label, value in fields if value)


class GeneratePortrait:
    """Makes a draft and returns it. Nothing is stored: the GM keeps it by uploading
    it as the portrait (SetCharacterPortrait with generated=True)."""

    def __init__(
        self, images: ImageGenerator, repo: CharacterRepo, budget: ImageBudget
    ) -> None:
        self._images = images
        self._repo = repo
        self._budget = budget

    def execute(
        self,
        *,
        user_id: str,
        campaign_id: str,
        character_id: int,
        description: str,
        style: str,
        setting: str | None = None,
    ) -> PortraitDraft:
        if self._repo.get(campaign_id, character_id) is None:
            raise NotFound("character not found")
        text = " ".join(description.split())
        if not text:
            raise ValidationFailed("describe the character first")
        if len(text) > MAX_DESCRIPTION:
            raise ValidationFailed(
                f"the description is longer than {MAX_DESCRIPTION} characters"
            )
        if style not in PORTRAIT_STYLES:
            raise ValidationFailed(f"style must be one of {', '.join(PORTRAIT_STYLES)}")
        self._budget.take(user_id)
        try:
            image = self._images.portrait(
                description=text, style=style, setting=setting
            )
        except Exception:
            # Refused or failed: not billed, so not counted.
            self._budget.give_back(user_id)
            raise
        self._budget.spend(image.cost_usd)
        try:
            media_type = image_type(image.data[:SNIFF_BYTES], "portrait")
        except DomainError as exc:
            # Billed but unusable: the spend counts, the user's slot does not.
            self._budget.give_back(user_id)
            raise ImageUnavailable(
                "the image model returned an unknown format"
            ) from exc
        return PortraitDraft(data=image.data, media_type=media_type, model=image.model)
