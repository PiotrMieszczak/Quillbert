"""The findings of the check on the GM's Adventures page, as lines for the prompt
(ADR-0053). A review is not stored, so the browser sends them back, as Crucible's
forecast is (ADR-0040): only the keys below are read, cut short and counted."""

import json

from app.application.assistant.text import clean

REVIEW_VIEW = "review_view"
_KINDS = {
    "contradiction": "contradiction",
    "motive": "missing motive",
    "one_way": "only one way forward",
    "dead_end": "dead end",
    "timing": "timing",
}
_MOST = 40
_MAKING = {
    "making": "Quillbert is making the adventure from this check now",
    "made": "The adventure made from this check is ready to open there, not saved",
    "failed": "Making the adventure from this check failed",
}


def review_screen(context: list[tuple[str, str]]) -> tuple[str, ...]:
    raw = next((value for name, value in context if name == REVIEW_VIEW), None)
    try:
        view = json.loads(raw) if raw else None
    except ValueError:
        return ()
    if not isinstance(view, dict):
        return ()
    if view.get("checking") is True:
        return ("The check of this file is still running",)
    lines = [
        "Findings of the check, by number. Quillbert found them; they are not"
        " saved, and a fix is an idea:"
    ]
    for number, hole in _listed(view, "holes"):
        kind = _KINDS.get(str(hole.get("kind")))
        problem = clean(hole.get("problem"), 400)
        if not kind or not problem:
            continue
        ticked = " [ticked]" if hole.get("picked") is True else ""
        line = f"Hole {number}{ticked} ({kind}{_where(hole)}): {problem}"
        idea = clean(hole.get("idea"), 400)
        lines.append(f"{line} Fix idea: {idea}" if idea else line)
    for number, hook in _listed(view, "hooks"):
        title = clean(hook.get("title"))
        if not title:
            continue
        missing = clean(hook.get("missing"), 300)
        lacks = f". Missing: {missing}" if missing else ""
        lines.append(f"Hook {number}{_where(hook, ' (', ')')}: {title}{lacks}")
    for number, new in _listed(view, "newHooks"):
        idea = clean(new.get("idea"), 300)
        if idea:
            ticked = " [ticked]" if new.get("picked") is True else ""
            lines.append(f"New hook {number}{ticked}, an idea: {idea}")
    making = _MAKING.get(str(view.get("making")))
    if making:
        lines.append(making)
    if len(lines) == 1:
        lines = ["The check found no plot holes and no hooks in this file"]
    return tuple(lines)


def _listed(view: dict, key: str) -> list[tuple[int, dict]]:
    listed = view.get(key)
    if not isinstance(listed, list):
        return []
    return [
        (number, item)
        for number, item in enumerate(listed[:_MOST], 1)
        if isinstance(item, dict)
    ]


def _where(item: dict, before: str = ", ", after: str = "") -> str:
    parts = []
    scene, page = clean(item.get("scene")), item.get("page")
    if scene:
        parts.append(scene)
    if isinstance(page, int) and not isinstance(page, bool) and 0 < page <= 100_000:
        parts.append(f"p. {page}")
    return f"{before}{', '.join(parts)}{after}" if parts else ""
