"""UI tools the browser may offer the model (ADR-0037). A name the browser sends that
is not here is ignored; the Gateway writes the schema for each name."""

import json
import re

OPEN_CHARACTER_DRAFT = "open_character_draft"

UI_TOOLS = frozenset({OPEN_CHARACTER_DRAFT})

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


def draft_name(arguments: str) -> str | None:
    """The drafted NPC's name, for the chip; None when the call is malformed."""
    try:
        name = json.loads(arguments).get("name")
    except (ValueError, AttributeError):
        return None
    return name.strip()[:120] if isinstance(name, str) and name.strip() else None
