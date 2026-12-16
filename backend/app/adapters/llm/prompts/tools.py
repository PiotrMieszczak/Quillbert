"""UI tool schemas the Gateway offers the model (ADR-0037).

The browser names the tools it can run; the text and schema the model reads are only
these, written here, never the browser's.
"""

# Fields a draft may fill, with the longest text the NPC form takes for each.
_TEXT_FIELDS = {
    "name": ("The NPC's name, spelled as the Sources spell it.", 120),
    "role": ("Who they are in a few words, e.g. 'Port traffic officer'.", 120),
    "location": ("Where they are usually found.", 120),
    "disposition": ("Their temperament or attitude, in a few words.", 120),
    "bio": ("Their story: who they are, what they want, what they know.", 4000),
    "quote": ("One line that sounds like them.", 300),
}
DRAFT_FIELDS = (*_TEXT_FIELDS, "relationship")

OPEN_CHARACTER_DRAFT = {
    "type": "function",
    "function": {
        "name": "open_character_draft",
        "description": (
            "Open the NPC page with a new, unsaved NPC filled in, for the game "
            "master to edit and save. Call it when the game master asks you to "
            "create, add or draft an NPC. It saves nothing. One NPC per call, and "
            "at most one call per reply. Fill only what the Sources or the game "
            "master's request support, and say in `sources` which Sources each "
            "field came from."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                **{
                    field: {"type": "string", "description": text, "maxLength": limit}
                    for field, (text, limit) in _TEXT_FIELDS.items()
                },
                "relationship": {
                    "type": "string",
                    "enum": ["ally", "enemy", "family", "professional", "neutral"],
                    "description": (
                        "How they stand toward the party; neutral if unknown."
                    ),
                },
                "sources": {
                    "type": "object",
                    "description": (
                        "For each filled field, the Sources ids it was drawn "
                        'from, e.g. {"bio": ["S1", "S3"]}. Leave a field out '
                        "when it is your own idea."
                    ),
                    "properties": {
                        field: {"type": "array", "items": {"type": "string"}}
                        for field in DRAFT_FIELDS
                    },
                    "additionalProperties": False,
                },
            },
            "required": ["name"],
            "additionalProperties": False,
        },
    },
}

SCHEMAS = {"open_character_draft": OPEN_CHARACTER_DRAFT}
