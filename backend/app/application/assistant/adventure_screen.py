"""An adventure as the prompt reads it (ADR-0054): the saved one, or the form the GM has
open with changes not saved yet. The form exists only in the browser, so the browser
sends it, as Crucible's setup is (ADR-0040): only the keys below are read, cut short.
GM notes, the adventure's and its scenes', are never in either (DEC-004)."""

import json
from collections.abc import Iterable

from app.application.assistant.text import clean
from app.domain.adventures import MAX_HOOKS, MAX_SCENES, Adventure, Names

ADVENTURE_FORM = "adventure_form"
_FIELD = 1500
# The open scene is read whole enough to work on; the others by what they are.
_BRIEF = 300


def _cut(value: str | None, limit: int) -> str | None:
    text = (value or "").strip()
    return text if len(text) <= limit else f"{text[:limit]} (cut here, it goes on)"


def _scene_lines(
    scenes: Iterable[tuple[str, str | None, str | None, str | None]], open_at: int
) -> list[str]:
    """`scenes` are (title, purpose, summary, read-aloud), in order."""
    lines = []
    for number, (title, purpose, summary, aloud) in enumerate(scenes, 1):
        chosen = number == open_at
        line = f"Scene {number}: {title}" + (f" ({purpose})" if purpose else "")
        line += " (open on screen)" if chosen else ""
        if summary:
            line += f". Summary: {_cut(summary, _FIELD if chosen else _BRIEF)}"
        if aloud:
            line += f". Read aloud: {_cut(aloud, _FIELD if chosen else _BRIEF)}"
        lines.append(line)
    return lines or ["Scenes: none yet"]


def adventure_lines(
    adventure: Adventure, names: Names, scene_id: int | None
) -> list[str]:
    a = adventure
    cast = [
        f"{who[item.id]} ({item.role})" if item.role else who[item.id]
        for items, who in (
            (a.characters, names.characters),
            (a.factions, names.factions),
        )
        for item in items
        if item.id in who
    ]
    pairs = (
        ("Adventure", a.title),
        ("Status", a.status.value),
        ("Levels", a.level_range),
        ("Where", names.regions.get(a.region_id or 0)),
        ("Premise", a.premise),
        ("Background, GM only", a.background),
        ("If nobody steps in, GM only", a.timeline),
        ("Endings", "; ".join(a.endings)),
        ("Involved", ", ".join(cast)),
    )
    lines = [f"{label}: {_cut(value, _FIELD)}" for label, value in pairs if value]
    lines += [
        f"Hook {n}: {_cut(hook.text, _BRIEF)}" for n, hook in enumerate(a.hooks, 1)
    ]
    at = next((n for n, s in enumerate(a.scenes, 1) if s.id == scene_id), 0)
    return lines + _scene_lines(
        ((s.title, s.purpose, s.summary, s.read_aloud) for s in a.scenes), at
    )


def adventure_form(context: list[tuple[str, str]]) -> tuple[str, ...]:
    """The open form's lines, or none when it holds nothing unsaved."""
    raw = next((value for name, value in context if name == ADVENTURE_FORM), None)
    try:
        form = json.loads(raw) if raw else None
    except ValueError:
        return ()
    if not isinstance(form, dict):
        return ()

    def listed(key: str, most: int) -> list:
        value = form.get(key)
        return value[:most] if isinstance(value, list) else []

    pairs = (
        ("Adventure", clean(form.get("title"))),
        ("Premise", clean(form.get("premise"), _FIELD)),
        ("Background, GM only", clean(form.get("background"), _FIELD)),
        ("If nobody steps in, GM only", clean(form.get("timeline"), _FIELD)),
        (
            "Endings",
            "; ".join(e for e in (clean(v, 300) for v in listed("endings", 20)) if e),
        ),
    )
    lines = [f"{label}: {value}" for label, value in pairs if value]
    hooks = [clean(h, _BRIEF) for h in listed("hooks", MAX_HOOKS)]
    lines += [f"Hook {n}: {hook}" for n, hook in enumerate(hooks, 1) if hook]
    scenes = [s for s in listed("scenes", MAX_SCENES) if isinstance(s, dict)]
    at = form.get("openScene")
    return (
        *lines,
        *_scene_lines(
            (
                (
                    clean(s.get("title")) or "untitled",
                    clean(s.get("purpose")),
                    clean(s.get("summary"), _FIELD),
                    clean(s.get("readAloud"), _FIELD),
                )
                for s in scenes
            ),
            at if isinstance(at, int) else 0,
        ),
    )
