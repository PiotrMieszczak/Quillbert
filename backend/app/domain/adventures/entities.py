import dataclasses
from dataclasses import dataclass
from enum import StrEnum

from app.domain.campaigns import clean_name
from app.domain.cast import clean_text
from app.domain.shared import ValidationFailed

MAX_HOOKS = 20
MAX_SCENES = 60
MAX_ENDINGS = 20
MAX_INVOLVED = 60
# "4 to 6"; free text, because systems count differently.
MAX_LEVELS = 40


class AdventureStatus(StrEnum):
    DRAFT = "draft"
    READY = "ready"
    RUNNING = "running"
    COMPLETED = "completed"
    ABANDONED = "abandoned"


class HookKind(StrEnum):
    COMBAT = "combat"
    EXPLORATION = "exploration"
    INVESTIGATION = "investigation"
    SOCIAL = "social"


@dataclass(frozen=True)
class Hook:
    """What pulls the party in. `id` is 0 until the hook is saved."""

    text: str
    id: int = 0
    kind: HookKind = HookKind.SOCIAL
    # Which characters it catches: "Duty", "Greed".
    motivation: str | None = None
    # It comes looking for the party; otherwise they must find it.
    is_proactive: bool = False


@dataclass(frozen=True)
class Scene:
    """One beat. Its place in the adventure's list is its order; `id` is 0 until it is
    saved."""

    title: str
    id: int = 0
    # The beat's label, free text: each layout has its own words.
    purpose: str | None = None
    summary: str | None = None
    read_aloud: str | None = None
    # GM-private (DEC-004).
    gm_notes: str | None = None
    region_id: int | None = None
    is_optional: bool = False


@dataclass(frozen=True)
class Involved:
    """A character or faction in the adventure, and its part there ("the client")."""

    id: int
    role: str | None = None


@dataclass
class Adventure:
    """Mirrors docs/data-model.md `adventure`, saved whole with its hooks and scenes
    (ADR-0054). Only the title is required."""

    id: int
    campaign_id: str
    title: str
    status: AdventureStatus = AdventureStatus.DRAFT
    premise: str | None = None
    # What is really going on. GM only, but the assistant may read it.
    background: str | None = None
    # What happens if nobody steps in. GM only, as the background is.
    timeline: str | None = None
    endings: tuple[str, ...] = ()
    level_range: str | None = None
    region_id: int | None = None
    # GM-private (DEC-004).
    notes: str | None = None
    hooks: tuple[Hook, ...] = ()
    scenes: tuple[Scene, ...] = ()
    characters: tuple[Involved, ...] = ()
    factions: tuple[Involved, ...] = ()
    # The generated document the assistant cites (ADR-0034).
    source_document_id: int | None = None


def _most(items: tuple, most: int, what: str) -> None:
    if len(items) > most:
        raise ValidationFailed(f"at most {most} {what}")


def _hook(hook: Hook) -> Hook:
    text = clean_text(hook.text)
    if text is None:
        raise ValidationFailed("a hook needs its text")
    return dataclasses.replace(hook, text=text, motivation=clean_text(hook.motivation))


def _scene(scene: Scene) -> Scene:
    return dataclasses.replace(
        scene,
        title=clean_name(scene.title, "scene title"),
        purpose=clean_text(scene.purpose),
        summary=clean_text(scene.summary),
        read_aloud=clean_text(scene.read_aloud),
        gm_notes=clean_text(scene.gm_notes),
    )


def _involved(items: tuple[Involved, ...], what: str) -> tuple[Involved, ...]:
    _most(items, MAX_INVOLVED, what)
    if len({item.id for item in items}) < len(items):
        raise ValidationFailed(f"the same one is listed twice in {what}")
    return tuple(Involved(item.id, clean_text(item.role)) for item in items)


def clean_adventure(adventure: Adventure) -> Adventure:
    """The adventure with its text cleaned and its lists checked, or ValidationFailed;
    create and update both pass through here."""
    _most(adventure.hooks, MAX_HOOKS, "hooks")
    _most(adventure.scenes, MAX_SCENES, "scenes")
    _most(adventure.endings, MAX_ENDINGS, "endings")
    levels = clean_text(adventure.level_range)
    if levels is not None and len(levels) > MAX_LEVELS:
        raise ValidationFailed(f"levels are longer than {MAX_LEVELS} characters")
    return dataclasses.replace(
        adventure,
        title=clean_name(adventure.title, "adventure title"),
        premise=clean_text(adventure.premise),
        background=clean_text(adventure.background),
        timeline=clean_text(adventure.timeline),
        endings=tuple(e for e in map(clean_text, adventure.endings) if e),
        level_range=levels,
        notes=clean_text(adventure.notes),
        hooks=tuple(map(_hook, adventure.hooks)),
        scenes=tuple(map(_scene, adventure.scenes)),
        characters=_involved(adventure.characters, "characters"),
        factions=_involved(adventure.factions, "factions"),
    )
