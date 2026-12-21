"""UI tools the browser may offer the model (ADR-0037). A name the browser sends that
is not here is ignored; the Gateway writes the schema for each name."""

import json
import re

from app.domain.sheets import Sheet, fit_stats

OPEN_CHARACTER_DRAFT = "open_character_draft"
OPEN_QUEST_DRAFT = "open_quest_draft"
OPEN_REGION_DRAFT = "open_region_draft"

UI_TOOLS = frozenset({OPEN_CHARACTER_DRAFT, OPEN_QUEST_DRAFT, OPEN_REGION_DRAFT})

_LABEL = re.compile(r"^S\d+$")


def offered(names: list[str]) -> frozenset[str]:
    """The browser's tool names that the server knows."""
    return UI_TOOLS.intersection(names)


def source_labels_in(arguments: str) -> list[str]:
    """The `S` labels a draft names in its `sources` map, in order of first mention.
    Malformed JSON names none: the browser shows the bad call as an error."""
    try:
        sources = json.loads(arguments).get("sources")
    except (ValueError, AttributeError):
        return []
    if not isinstance(sources, dict):
        return []
    labels: list[str] = []
    for value in sources.values():
        for label in value if isinstance(value, list) else []:
            if isinstance(label, str) and _LABEL.match(label) and label not in labels:
                labels.append(label)
    return labels


def draft_name(arguments: str, key: str = "name") -> str | None:
    """The drafted NPC's or place's name, or a quest's `title`, for the chip;
    None when the call is malformed."""
    try:
        name = json.loads(arguments).get(key)
    except (ValueError, AttributeError):
        return None
    return name.strip()[:120] if isinstance(name, str) and name.strip() else None


def fit_draft(arguments: str, sheet: Sheet | None) -> str:
    """The call's arguments with `stats` cut to what the system's sheet takes, or
    dropped when there is no sheet, so Create never fails on a suggested value.
    Malformed JSON passes through: the browser shows it as an error."""
    try:
        draft = json.loads(arguments)
    except ValueError:
        return arguments
    if not isinstance(draft, dict) or "stats" not in draft:
        return arguments
    stats = fit_stats(sheet, draft["stats"]) if sheet is not None else {}
    if stats:
        draft["stats"] = stats
    else:
        del draft["stats"]
        if isinstance(draft.get("sources"), dict):
            draft["sources"].pop("stats", None)
    return json.dumps(draft, ensure_ascii=False)
