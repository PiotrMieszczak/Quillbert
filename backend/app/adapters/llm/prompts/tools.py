"""UI tool schemas the Gateway offers the model (ADR-0037).

The browser names the tools it can run; the text and schema the model reads are only
these, written here, never the browser's. The campaign system's sheet, when one is
saved, adds a `stats` property (ADR-0030); it is data an admin wrote, not prompt text.
"""

import copy
from typing import Any

from app.domain.quests import MAX_STEPS, QuestStatus
from app.domain.regions import RegionKind
from app.domain.sheets import Sheet, SheetField

# Fields a draft may fill, with the longest text the character form takes for each.
_TEXT_FIELDS = {
    "name": ("The character's name, spelled as the Sources spell it.", 120),
    "role": ("Who they are in a few words, e.g. 'Port traffic officer'.", 120),
    "location": ("Where they are usually found.", 120),
    "disposition": ("Their temperament or attitude, in a few words.", 120),
    "species": ("Their species or people, as the Sources name it, e.g. 'Aslan'.", 120),
    "appearance": (
        "What they look like, physically only: species features, build, age, "
        "face, fur, skin or hair, clothes, gear. No story, plans or history.",
        2000,
    ),
    "bio": ("Their story: who they are, what they want, what they know.", 4000),
    "quote": ("One line that sounds like them.", 300),
}
# Player characters only: the Player tab's profile.
_PROFILE_FIELDS = {
    "playerName": ("The real person who plays this character.", 120),
    "class": ("Class, career or profession in the game's terms.", 120),
    "race": ("Race, species or homeworld in the game's terms.", 120),
    "background": ("Background in the game's terms.", 120),
}
DRAFT_FIELDS = (*_TEXT_FIELDS, *_PROFILE_FIELDS, "relationship", "stats")

OPEN_CHARACTER_DRAFT = {
    "type": "function",
    "function": {
        "name": "open_character_draft",
        "description": (
            "Show the game master a draft card in the chat with a new, unsaved "
            "NPC or player character, which they create, edit or discard. Call "
            "it when the game master asks you to create, add or draft an NPC or "
            "a player character. It saves nothing. One character per call; when "
            "asked for several, call it once for each, up to ten in one reply. "
            "Fill every field you can. In `sources`, "
            "list the Sources ids each field came from; leave out a field you "
            "invented, so it shows as your idea."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "isPlayer": {
                    "type": "boolean",
                    "description": (
                        "True for a player character; false or absent for an NPC."
                    ),
                },
                **{
                    field: {"type": "string", "description": text, "maxLength": limit}
                    for field, (text, limit) in _TEXT_FIELDS.items()
                },
                **{
                    field: {
                        "type": "string",
                        "description": f"Player characters only. {text}",
                        "maxLength": limit,
                    }
                    for field, (text, limit) in _PROFILE_FIELDS.items()
                },
                "relationship": {
                    "type": "string",
                    "enum": ["ally", "enemy", "family", "professional", "neutral"],
                    "description": (
                        "How they stand toward the party; neutral if unknown."
                    ),
                },
                "portrait": {
                    "type": "boolean",
                    "description": (
                        "True when the game master wants a portrait made for "
                        "this character."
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

# Fields a quest draft may fill, with the longest text the quest form takes.
_QUEST_TEXT = {
    "title": ("The quest's title, spelled as the Sources spell it.", 120),
    "summary": ("What the quest is, in one or two sentences.", 2000),
    "description": (
        "The quest in full: the hook, what is at stake, where it leads, who is "
        "involved.",
        20000,
    ),
    "reward": ("What the party is offered or stands to gain.", 2000),
    "parentTitle": (
        "When this is a subquest: the exact title of its parent, from "
        '"Existing quests". Leave it out otherwise.',
        120,
    ),
    "giverName": (
        'Who gives the quest: the exact name of someone under "Existing '
        'characters". Leave it out when the giver is not there.',
        120,
    ),
}
QUEST_FIELDS = (*_QUEST_TEXT, "status", "stepsTotal")

OPEN_QUEST_DRAFT = {
    "type": "function",
    "function": {
        "name": "open_quest_draft",
        "description": (
            "Show the game master a draft card in the chat with a new, unsaved "
            "quest or subquest for the quest log, which they create, edit or "
            "discard. Call it when the game master asks you to create, add or "
            "draft a quest, a subquest or a hook for the quest log. It saves "
            "nothing. One quest per call; when asked for several, call it once "
            "for each, up to ten in one reply. In `sources`, list the Sources ids "
            "each field came from; leave out a field you invented, so it shows "
            "as your idea."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                **{
                    field: {"type": "string", "description": text, "maxLength": limit}
                    for field, (text, limit) in _QUEST_TEXT.items()
                },
                "status": {
                    "type": "string",
                    "enum": [status.value for status in QuestStatus],
                    "description": (
                        "Where it sits in the log: available if the party has not "
                        "taken it up, inprogress if they have."
                    ),
                },
                "stepsTotal": {
                    "type": "integer",
                    "minimum": 0,
                    "maximum": MAX_STEPS,
                    "description": (
                        "How many steps the quest takes, when it breaks into "
                        "clear steps; 0 or absent when it does not."
                    ),
                },
                "sources": {
                    "type": "object",
                    "description": (
                        "For each filled field, the Sources ids it was drawn "
                        'from, e.g. {"reward": ["S2"]}. Leave a field out when it '
                        "is your own idea."
                    ),
                    "properties": {
                        field: {"type": "array", "items": {"type": "string"}}
                        for field in QUEST_FIELDS
                    },
                    "additionalProperties": False,
                },
            },
            "required": ["title"],
            "additionalProperties": False,
        },
    },
}

# Fields a region draft may fill, with the longest text the region page takes.
_REGION_TEXT = {
    "name": ("The place's name, spelled as the Sources spell it.", 120),
    "summary": ("What the place is, in one sentence.", 2000),
    "description": (
        "What the party sees, hears and finds on arriving, and who is about.",
        20000,
    ),
    "readAloud": (
        "Words the game master reads out when the party arrives, in the second person.",
        20000,
    ),
    "parentName": (
        'The exact name of the place it sits inside, from "Existing places". '
        "Leave it out when it sits in none of them.",
        120,
    ),
}
REGION_FIELDS = (*_REGION_TEXT, "kind", "isNotable")

OPEN_REGION_DRAFT = {
    "type": "function",
    "function": {
        "name": "open_region_draft",
        "description": (
            "Show the game master a draft card in the chat with a new, unsaved "
            "place for the campaign's regions, which they create, edit or "
            "discard. Call it when the game master asks you to create, add or "
            "draft a place: a realm, town, district, site, building or wild "
            "place. It saves nothing. One place per call; when asked for several, "
            "call it once for each, up to ten in one reply. In `sources`, list the "
            "Sources ids each field came from; leave out a field you invented, so "
            "it shows as your idea."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                **{
                    field: {"type": "string", "description": text, "maxLength": limit}
                    for field, (text, limit) in _REGION_TEXT.items()
                },
                "kind": {
                    "type": "string",
                    "enum": [kind.value for kind in RegionKind],
                    "description": "The scale of the place.",
                },
                "isNotable": {
                    "type": "boolean",
                    "description": (
                        "True for a place the party will return to, so it shows on "
                        "the pages of the places around it."
                    ),
                },
                "sources": {
                    "type": "object",
                    "description": (
                        "For each filled field, the Sources ids it was drawn "
                        'from, e.g. {"description": ["S2"]}. Leave a field out when '
                        "it is your own idea."
                    ),
                    "properties": {
                        field: {"type": "array", "items": {"type": "string"}}
                        for field in REGION_FIELDS
                    },
                    "additionalProperties": False,
                },
            },
            "required": ["name"],
            "additionalProperties": False,
        },
    },
}

SCHEMAS = {
    "open_character_draft": OPEN_CHARACTER_DRAFT,
    "open_quest_draft": OPEN_QUEST_DRAFT,
    "open_region_draft": OPEN_REGION_DRAFT,
}

_STATS_TEXT = (
    "The character's game statistics, on this system's sheet. Take them from the "
    "Sources when they give them; otherwise suggest values that fit the "
    "character's occupation and experience, and leave `stats` out of `sources`."
)


def _field_schema(field: SheetField) -> dict[str, Any]:
    if field.type == "int":
        schema: dict[str, Any] = {"type": "integer", "description": field.label}
        if field.min is not None:
            schema["minimum"] = field.min
        if field.max is not None:
            schema["maximum"] = field.max
        return schema
    if field.type == "text":
        return {"type": "string", "description": field.label, "maxLength": 2000}
    return {
        "type": "array",
        "description": field.label,
        "items": _object(field.item_fields or []),
    }


def _object(fields: list[SheetField]) -> dict[str, Any]:
    return {
        "type": "object",
        "properties": {field.key: _field_schema(field) for field in fields},
        "additionalProperties": False,
    }


def stats_schema(sheet: Sheet) -> dict[str, Any]:
    """The `stats` property for a sheet: `{section: {field: value}}`."""
    return {
        "type": "object",
        "description": _STATS_TEXT,
        "properties": {
            section.key: {**_object(section.fields), "description": section.label}
            for section in sheet.sections
        },
        "additionalProperties": False,
    }


def schemas(names: list[str], sheet: Sheet | None) -> list[dict[str, Any]]:
    """The schemas for the offered names, the draft tool with the sheet's stats."""
    offered = []
    for name in names:
        if name not in SCHEMAS:
            continue
        schema = SCHEMAS[name]
        if name == "open_character_draft" and sheet is not None:
            schema = copy.deepcopy(schema)
            schema["function"]["parameters"]["properties"]["stats"] = stats_schema(
                sheet
            )
        offered.append(schema)
    return offered
