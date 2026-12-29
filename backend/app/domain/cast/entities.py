import dataclasses
from dataclasses import dataclass, field
from typing import Any

from app.domain.campaigns import clean_name
from app.domain.cast.values import (
    Relationship,
    check_level,
    check_stats,
    clean_tags,
    clean_text,
)
from app.domain.shared import ValidationFailed


@dataclass(frozen=True)
class PlayerProfile:
    """The player-character extension, always read with its character."""

    player_name: str | None = None
    character_class: str | None = None
    race: str | None = None
    background: str | None = None
    xp: str | None = None
    pronouns: str | None = None
    bonds: str | None = None


@dataclass
class Character:
    """Mirrors docs/data-model.md `character`: NPCs and player characters, split by
    `is_player`. Belongs to one campaign."""

    id: int
    campaign_id: str
    name: str
    is_player: bool
    relationship: Relationship
    role: str | None = None
    level: int | None = None
    location: str | None = None
    disposition: str | None = None
    species: str | None = None
    # What they look like, for the GM and for portraits; physical only (#234).
    appearance: str | None = None
    # How they speak and move: pace, words, tics, gestures; what an in-character talk
    # plays them by (ADR-0051).
    voice: str | None = None
    last_seen: str | None = None
    # Keyed by the campaign system's sheet once one exists (ADR-0030); free until then.
    stats: dict[str, Any] = field(default_factory=dict)
    tags: tuple[str, ...] = ()
    quote: str | None = None
    # GM-private: never in assistant context unless asked for (DEC-004).
    notes: str | None = None
    # The character's story; unlike notes, not GM-private.
    bio: str | None = None
    portrait_key: str | None = None
    # The portrait was made by an image model and accepted by the GM (ADR-0036).
    portrait_generated: bool = False
    # Present only when is_player.
    player_profile: PlayerProfile | None = None

    @property
    def sort_key(self) -> tuple[str, int]:
        """List order and paging key; the SQL repo orders by lower(name), id."""
        return (self.name.lower(), self.id)


def clean_character(character: Character) -> Character:
    """The character with its text cleaned, or ValidationFailed. Create and update both
    pass through here, so the rules cannot drift apart."""
    if character.player_profile is not None and not character.is_player:
        raise ValidationFailed("only a player character has a player profile")
    return dataclasses.replace(
        character,
        name=clean_name(character.name, "character name"),
        role=clean_text(character.role),
        level=check_level(character.level),
        location=clean_text(character.location),
        disposition=clean_text(character.disposition),
        species=clean_text(character.species),
        appearance=clean_text(character.appearance),
        voice=clean_text(character.voice),
        last_seen=clean_text(character.last_seen),
        stats=check_stats(character.stats),
        tags=clean_tags(list(character.tags)),
        quote=clean_text(character.quote),
        notes=clean_text(character.notes),
        bio=clean_text(character.bio),
        player_profile=_clean_profile(character.player_profile)
        if character.is_player
        else None,
    )


def _clean_profile(profile: PlayerProfile | None) -> PlayerProfile:
    # A player always has a profile, even an empty one; the Players page relies on it.
    if profile is None:
        return PlayerProfile()
    return PlayerProfile(
        **{
            f.name: clean_text(getattr(profile, f.name))
            for f in dataclasses.fields(profile)
        }
    )


@dataclass
class Faction:
    """Mirrors docs/data-model.md `faction`. Belongs to one campaign. Only the name
    is required: a GM noting a new power often knows nothing else yet."""

    id: int
    campaign_id: str
    name: str
    relationship: Relationship
    type: str | None = None
    influence: str | None = None
    reach: str | None = None
    motto: str | None = None
    goal: str | None = None
    # GM-private, as on a character (DEC-004).
    notes: str | None = None

    @property
    def sort_key(self) -> tuple[str, int]:
        """List order; the SQL repo orders by lower(name), id."""
        return (self.name.lower(), self.id)


def clean_faction(faction: Faction) -> Faction:
    """The faction with its text cleaned, or ValidationFailed; create and update both
    pass through here."""
    return dataclasses.replace(
        faction,
        name=clean_name(faction.name, "faction name"),
        type=clean_text(faction.type),
        influence=clean_text(faction.influence),
        reach=clean_text(faction.reach),
        motto=clean_text(faction.motto),
        goal=clean_text(faction.goal),
        notes=clean_text(faction.notes),
    )
