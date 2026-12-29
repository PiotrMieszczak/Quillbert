"""The document the assistant cites for a written adventure (ADR-0034, ADR-0054)."""

import re
from collections.abc import Mapping
from dataclasses import dataclass, field

from app.domain.adventures.entities import Adventure, AdventureStatus, Involved

# In every heading, because a passage is read apart from the rest of its document.
PLANNED = "planned, not played"
_FILENAME = re.compile(r"adventure-\d+-[a-z0-9-]+\.md")


@dataclass(frozen=True)
class Names:
    """The names behind the ids an adventure holds."""

    characters: Mapping[int, str] = field(default_factory=dict)
    factions: Mapping[int, str] = field(default_factory=dict)
    regions: Mapping[int, str] = field(default_factory=dict)


def source_filename(adventure: Adventure) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", adventure.title.lower()).strip("-")
    return f"adventure-{adventure.id}-{slug[:80] or 'untitled'}.md"


def is_source(filename: str) -> bool:
    """Whether a file is a written adventure's generated document."""
    return _FILENAME.fullmatch(filename) is not None


def _cast(items: tuple[Involved, ...], names: Mapping[int, str]) -> list[str]:
    return [
        f"{names[item.id]} ({item.role})" if item.role else names[item.id]
        for item in items
        if item.id in names
    ]


def source_text(adventure: Adventure, names: Names) -> str | None:
    """The Markdown the assistant may cite, or None while only a title is there. GM
    notes, the adventure's and its scenes', are never in it. Until the adventure is
    completed every heading says it is a plan."""
    a = adventure
    parts: list[str] = []
    planned = a.status is not AdventureStatus.COMPLETED
    mark = f" ({PLANNED})" if planned else ""

    def section(name: str, *paragraphs: str | None) -> None:
        kept = [p for p in paragraphs if p]
        if kept:
            parts.extend([f"## {a.title}{mark}: {name}", *kept])

    section("premise", a.premise)
    section("background, GM only", a.background)
    section(
        "hooks",
        *(
            f"{h.text} ({h.kind.value}"
            + (f"; draws on {h.motivation}" if h.motivation else "")
            + f"; {'comes to the party' if h.is_proactive else 'must be found'})"
            for h in a.hooks
        ),
    )
    for number, scene in enumerate(a.scenes, 1):
        facts = [
            scene.purpose and f"Purpose: {scene.purpose}.",
            scene.region_id in names.regions
            and f"Place: {names.regions[scene.region_id or 0]}.",
            scene.is_optional and "Optional scene.",
        ]
        section(
            f"scene {number}, {scene.title}",
            " ".join(fact for fact in facts if fact),
            scene.summary,
            scene.read_aloud and f"Read aloud: {scene.read_aloud}",
        )
    section("if nobody steps in, GM only", a.timeline)
    section("possible endings", *a.endings)
    cast = _cast(a.characters, names.characters) + _cast(a.factions, names.factions)
    section("who is involved", ", ".join(cast))
    if not parts:
        return None
    where = names.regions.get(a.region_id or 0)
    about = [
        f"Adventure {a.id}, status: {a.status.value}.",
        "The game master's plan: none of it has happened in play unless a session log "
        "says so."
        if planned
        else "",
        f"Levels: {a.level_range}." if a.level_range else "",
        f"Place: {where}." if where else "",
    ]
    head = [f"# {a.title}{mark}", " ".join(line for line in about if line)]
    return "\n\n".join([*head, *parts]) + "\n"
