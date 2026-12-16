"""Generated portraits (ADR-0036): a draft the GM accepts, never a write."""

import threading
from dataclasses import dataclass
from datetime import date

from app.domain.campaigns import SNIFF_BYTES, image_type
from app.domain.cast import Character
from app.domain.shared import DomainError, NotFound, RateLimited, ValidationFailed
from app.ports.clock import Clock
from app.ports.images import (
    DEFAULT_PORTRAIT_STYLE,
    PORTRAIT_STYLES,
    ImageGenerator,
    ImageUnavailable,
)
from app.ports.repositories import CharacterRepo

MAX_DESCRIPTION = 1000
_BIO_CHARS = 400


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
    def __init__(self, repo: CharacterRepo) -> None:
        self._repo = repo

    def execute(self, *, campaign_id: str, character_id: int) -> PortraitPrompt:
        character = self._repo.get(campaign_id, character_id)
        if character is None:
            raise NotFound("character not found")
        return PortraitPrompt(
            description=describe(character)[:MAX_DESCRIPTION],
            style=DEFAULT_PORTRAIT_STYLE,
            styles=PORTRAIT_STYLES,
        )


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
            image = self._images.portrait(description=text, style=style)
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
