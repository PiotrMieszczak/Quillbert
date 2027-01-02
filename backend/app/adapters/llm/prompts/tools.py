"""UI tool schemas the Gateway offers the model (ADR-0037).

The browser names the tools it can run; the text and schema the model reads are only
these, written here, never the browser's. The campaign system's sheet, when one is
saved, adds a `stats` property (ADR-0030); it is data an admin wrote, not prompt text.
"""

import copy
from typing import Any

from app.domain.adventures import MAX_LEVELS, AdventureStatus, HookKind
from app.domain.cast import Relationship
from app.domain.combat import Rules
from app.domain.combat.difficulty5e import CREATURES
from app.domain.maps import TargetType
from app.domain.quests import MAX_STEPS, QuestStatus
from app.domain.regions import RegionKind
from app.domain.relationships import MAX_LABEL, EndType
from app.domain.sessions import MAX_DURATION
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
    "voice": (
        "How they speak and move, in a few short phrases: pace, register, words "
        "they use, verbal tics, gestures.",
        600,
    ),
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

_FOE = {
    "type": "object",
    "properties": {
        "name": {
            "type": "string",
            "maxLength": 120,
            "description": (
                'A foe\'s name. An exact name from "Existing characters" takes that '
                "character's values on screen. Any other name is in the language of "
                "the game master's latest message."
            ),
        },
        "count": {
            "type": "integer",
            "minimum": 1,
            "maximum": 20,
            "description": "How many of this foe fight, 1 when left out.",
        },
        "ac": {
            "type": "integer",
            "minimum": 5,
            "maximum": 30,
            "description": "Always give it, unless the foe is an existing character.",
        },
        "hp": {
            "type": "integer",
            "minimum": 1,
            "maximum": 700,
            "description": "Always give it, unless the foe is an existing character.",
        },
        "attacks": {
            "type": "array",
            "maxItems": 4,
            "description": "Every weapon or natural attack this foe has.",
            "items": {
                "type": "object",
                "properties": {
                    "name": {"type": "string", "maxLength": 60},
                    "toHit": {"type": "integer", "minimum": -2, "maximum": 20},
                    "damage": {
                        "type": "string",
                        "maxLength": 20,
                        "description": "Dice such as 1d6+2.",
                    },
                },
                "required": ["name", "toHit", "damage"],
                "additionalProperties": False,
            },
        },
        "multiattack": {"type": "integer", "minimum": 1, "maximum": 6},
        "initiative": {"type": "integer", "minimum": -5, "maximum": 20},
        "saves": {
            "type": "object",
            "description": "Its saving throw bonuses.",
            "properties": {
                ability: {"type": "integer", "minimum": -5, "maximum": 20}
                for ability in ("STR", "DEX", "CON", "INT", "WIS", "CHA")
            },
            "additionalProperties": False,
        },
        "spells": {
            "type": "array",
            "maxItems": 12,
            "items": {"type": "string", "maxLength": 60},
            "description": (
                "Required for a foe that casts (a mage, priest, lich), left out for "
                "any other. Only spells that deal damage or heal, cantrips included, "
                "never Shield, Counterspell or Misty Step. English names, such as "
                "Fireball, whatever the language of the chat."
            ),
        },
        "cr": {
            "type": "string",
            "enum": list(CREATURES),
            "description": (
                "Its Challenge Rating. Always give it, for an existing character too."
            ),
        },
        "saveDc": {
            "type": "integer",
            "minimum": 8,
            "maximum": 30,
            "description": "Its spell save DC. Always give it with `spells`.",
        },
        "casterLevel": {
            "type": "integer",
            "minimum": 1,
            "maximum": 20,
            "description": "The level it casts at. Always give it with `spells`.",
        },
        "slots": {
            "type": "object",
            "description": (
                "How many times it can cast at each spell level. A spell it can cast "
                "twice a day counts as 2 at that spell's level."
            ),
            "properties": {
                str(level): {"type": "integer", "minimum": 0, "maximum": 9}
                for level in range(1, 10)
            },
            "additionalProperties": False,
        },
    },
    "required": ["name"],
    "additionalProperties": False,
}
_DIFFICULTY = {
    "type": "string",
    "enum": ["low", "moderate", "high"],
    "description": 'The SRD difficulty, from "Encounter budget".',
}
_POSTURE = {
    "type": "string",
    "enum": ["steady", "conserve", "blaze"],
    "description": (
        "How the party fights: steady, conserve (saves spell slots unless someone "
        "is down) or blaze (spends everything)."
    ),
}

OPEN_ENCOUNTER_DRAFT = {
    "type": "function",
    "function": {
        "name": "open_encounter_draft",
        "description": (
            "Open Crucible's setup with a new, unsaved encounter: the party, the "
            "foes and the party's posture. It saves and runs nothing; the game "
            "master checks the values, runs it and saves it. The page refuses "
            "while the game master has unsaved changes there."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "name": {"type": "string", "maxLength": 200},
                "party": {
                    "type": "array",
                    "maxItems": 8,
                    "items": {"type": "string", "maxLength": 120},
                    "description": 'Exact names from "Existing characters".',
                },
                "foes": {
                    "type": "array",
                    "maxItems": 12,
                    "items": _FOE,
                    "description": "One item per kind of foe; never repeat one.",
                },
                "difficulty": _DIFFICULTY,
                "rule": {
                    "type": "string",
                    "maxLength": 300,
                    "description": (
                        "The game master's own encounter rule from the Sources that "
                        "this fight was sized by, in one sentence that ends with "
                        "its Source id, such as [S1]. Leave it out when you used the "
                        "SRD budget."
                    ),
                },
                "posture": _POSTURE,
            },
            "required": ["name", "foes"],
            "additionalProperties": False,
        },
    },
}

# A Traveller foe: characteristics in place of AC and HP, and damage in the books' dice.
_TRAVELLER_FOE = {
    "type": "object",
    "properties": {
        "name": _FOE["properties"]["name"],
        "count": _FOE["properties"]["count"],
        **{
            key: {"type": "integer", "minimum": 1, "maximum": 30, "description": what}
            for key, what in (
                ("strength", "STR; 7 is an average human."),
                ("dexterity", "DEX; 7 is an average human."),
                ("endurance", "END; 7 is an average human."),
            )
        },
        "protection": {
            "type": "integer",
            "minimum": 0,
            "maximum": 50,
            "description": "The armour's Protection, 0 without armour.",
        },
        "weapons": {
            "type": "array",
            "maxItems": 4,
            "description": "Every weapon this foe carries; empty for bare hands.",
            "items": {
                "type": "object",
                "properties": {
                    "name": {"type": "string", "maxLength": 60},
                    "skill": {
                        "type": "integer",
                        "minimum": -3,
                        "maximum": 6,
                        "description": "Skill level with it; -3 is untrained.",
                    },
                    "melee": {
                        "type": "boolean",
                        "description": "True for a melee weapon.",
                    },
                    "damage": {
                        "type": "string",
                        "maxLength": 20,
                        "description": "Dice such as 3D-3 or 2D.",
                    },
                },
                "required": ["name", "damage"],
                "additionalProperties": False,
            },
        },
    },
    "required": ["name"],
    "additionalProperties": False,
}


def _traveller_encounter() -> dict[str, Any]:
    """`open_encounter_draft` with foes in Traveller's stat block and no
    posture: its party has no spell slots to save."""
    schema = copy.deepcopy(OPEN_ENCOUNTER_DRAFT)
    schema["function"]["description"] = schema["function"]["description"].replace(
        "the party, the foes and the party's posture", "the party and the foes"
    )
    properties = schema["function"]["parameters"]["properties"]
    properties["foes"]["items"] = _TRAVELLER_FOE
    del properties["posture"]
    del properties["difficulty"]
    return schema


TRAVELLER_ENCOUNTER_DRAFT = _traveller_encounter()

SET_POSTURE = {
    "type": "function",
    "function": {
        "name": "set_posture",
        "description": "Switch the party's posture on Crucible's open encounter.",
        "parameters": {
            "type": "object",
            "properties": {"posture": _POSTURE},
            "required": ["posture"],
            "additionalProperties": False,
        },
    },
}

SET_DIFFICULTY = {
    "type": "function",
    "function": {
        "name": "set_difficulty",
        "description": (
            "Resize the fight open in Crucible to an SRD difficulty: the page changes "
            "how many of each foe there are until their XP fits the budget. It keeps "
            "the kinds of foe, and says so when they cannot fit. Saves nothing."
        ),
        "parameters": {
            "type": "object",
            "properties": {"difficulty": _DIFFICULTY},
            "required": ["difficulty"],
            "additionalProperties": False,
        },
    },
}

REREAD_SHEETS = {
    "type": "function",
    "function": {
        "name": "reread_sheets",
        "description": (
            "On Crucible's open encounter, take every character's values from "
            "their sheet again, over the ones in setup. For a sheet that changed "
            "since, or a saved fight whose values look wrong. Saves nothing."
        ),
        "parameters": {
            "type": "object",
            "properties": {},
            "additionalProperties": False,
        },
    },
}

RUN_FORECAST = {
    "type": "function",
    "function": {
        "name": "run_forecast",
        "description": (
            "Press Run on Crucible's open encounter: the engine fights it 1,000 "
            "times and the odds show on screen. Saves nothing. You will see the "
            "result on the game master's next message, not in this reply."
        ),
        "parameters": {
            "type": "object",
            "properties": {},
            "additionalProperties": False,
        },
    },
}

OPEN_REPLAY = {
    "type": "function",
    "function": {
        "name": "open_replay",
        "description": (
            "Show one fight of the forecast on screen, round by round: a kept "
            "fight by its label, or a fight by its number."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "kept": {
                    "type": "string",
                    "enum": ["Typical", "Worst", "Best", "First death"],
                },
                "index": {"type": "integer", "minimum": 0, "maximum": 999},
            },
            "additionalProperties": False,
        },
    },
}

SET_PANEL_WIDTH = {
    "type": "function",
    "function": {
        "name": "set_panel_width",
        "description": (
            "Make this chat panel wide, or set it back to its normal width. Call "
            "it only when the game master asks for a wider, bigger, narrower or "
            "normal chat. Changes only the screen."
        ),
        "parameters": {
            "type": "object",
            "properties": {"size": {"type": "string", "enum": ["normal", "wide"]}},
            "required": ["size"],
            "additionalProperties": False,
        },
    },
}

SHOW_PORTRAIT = {
    "type": "function",
    "function": {
        "name": "show_portrait",
        "description": (
            "Open a character's page with their saved portrait at full size, where "
            "the game master can download it. Call it when they ask to see or "
            "download an existing character's portrait or picture. It makes no new "
            "picture and saves nothing."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "name": {
                    "type": "string",
                    "maxLength": 120,
                    "description": (
                        'The character\'s exact name from "Existing characters".'
                    ),
                }
            },
            "required": ["name"],
            "additionalProperties": False,
        },
    },
}

_MAP = {
    "type": "string",
    "maxLength": 120,
    "description": 'The map\'s exact name from "Existing maps".',
}
_MARKER = {
    "type": "string",
    "maxLength": 120,
    "description": 'The marker\'s exact title on that map, from "Existing maps".',
}

OPEN_MAP = {
    "type": "function",
    "function": {
        "name": "open_map",
        "description": (
            "Show one of the campaign's maps on screen, with a marker selected when "
            "named. Call it when the game master asks to see or open a map, or to "
            "find a marker on one. Name only a marker listed for that map. Not for a "
            "record on the mind map: that is open_mind_map. Saves nothing."
        ),
        "parameters": {
            "type": "object",
            "properties": {"map": _MAP, "marker": _MARKER},
            "required": ["map"],
            "additionalProperties": False,
        },
    },
}

LINK_MARKER = {
    "type": "function",
    "function": {
        "name": "link_marker",
        "description": (
            "Open an existing map marker and fill in what it links to: a place, a "
            "character, a faction or another map. Call it when the game master asks "
            "to link a marker to one of them. It saves nothing: the game master "
            "checks the form and presses Save, so never say the link is saved. One "
            "marker per reply."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "map": _MAP,
                "marker": _MARKER,
                "targetType": {
                    "type": "string",
                    "enum": [kind.value for kind in TargetType],
                    "description": "What it links to; a place is a region.",
                },
                "targetName": {
                    "type": "string",
                    "maxLength": 120,
                    "description": (
                        "The record's exact name: a place's from \"Existing places\","
                        " a character's from \"Existing characters\", a map's from "
                        '"Existing maps", or a faction\'s as the game master named it.'
                    ),
                },
            },
            "required": ["map", "marker", "targetType", "targetName"],
            "additionalProperties": False,
        },
    },
}

_SESSION_ID = {
    "type": "integer",
    "description": 'The number in front of the session under "Existing sessions".',
}
_SESSION_FACTS = {
    "playedOn": {
        "type": "string",
        "description": "The day it was played, as YYYY-MM-DD.",
    },
    "duration": {
        "type": "string",
        "maxLength": MAX_DURATION,
        "description": "How long it ran, e.g. 3h 40m, only when they said so.",
    },
    "tags": {
        "type": "array",
        "maxItems": 8,
        "items": {"type": "string", "maxLength": 40},
        "description": "One to three words on what it held, e.g. Combat, Travel.",
    },
}


def _session_sources(*fields: str) -> dict[str, Any]:
    return {
        "type": "object",
        "description": (
            'For each filled field, where it came from: "GM" for what the game '
            "master told you in this chat, or the Sources ids, e.g. "
            '{"log": ["GM", "S2"]}. Leave a field out when it is your own idea.'
        ),
        "properties": {
            field: {"type": "array", "items": {"type": "string"}} for field in fields
        },
        "additionalProperties": False,
    }


OPEN_SESSION = {
    "type": "function",
    "function": {
        "name": "open_session",
        "description": (
            "Show one of the campaign's played sessions on the Sessions page. "
            "Changes nothing."
        ),
        "parameters": {
            "type": "object",
            "properties": {"sessionId": _SESSION_ID},
            "required": ["sessionId"],
            "additionalProperties": False,
        },
    },
}

SUMMARISE_SESSION = {
    "type": "function",
    "function": {
        "name": "summarise_session",
        "description": (
            "Draft the summary of one played session from its whole log, on the "
            "Sessions page, for the game master to save or discard. Call it when "
            "they ask to summarise or recap a session. It saves nothing."
        ),
        "parameters": {
            "type": "object",
            "properties": {"sessionId": _SESSION_ID},
            "additionalProperties": False,
        },
    },
}

OPEN_SESSION_DRAFT = {
    "type": "function",
    "function": {
        "name": "open_session_draft",
        "description": (
            "Show the game master a draft card in the chat with a new, unsaved "
            "session log, which they create, edit or discard. Call it when they "
            "ask you to log or write up a session they played. It saves nothing."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "title": {
                    "type": "string",
                    "maxLength": 120,
                    "description": "A short title for the session.",
                },
                **_SESSION_FACTS,
                "log": {
                    "type": "string",
                    "maxLength": 20000,
                    "description": (
                        "What happened, in order, in plain past-tense paragraphs. "
                        "Only what the game master told you or the Sources say."
                    ),
                },
                "sources": _session_sources(
                    "title", "playedOn", "duration", "tags", "log"
                ),
            },
            "required": ["title", "log"],
            "additionalProperties": False,
        },
    },
}

EDIT_SESSION_DRAFT = {
    "type": "function",
    "function": {
        "name": "edit_session_draft",
        "description": (
            "Fill changes into a session that is already saved, on the Sessions "
            "page, unsaved, for the game master to save or undo. Send only what "
            "changes. Never for a session they ask you to log: that is a new one, "
            "for open_session_draft. It refuses while they have unsaved writing "
            "there."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "sessionId": _SESSION_ID,
                "title": {
                    "type": "string",
                    "maxLength": 120,
                    "description": "A new title.",
                },
                **_SESSION_FACTS,
                "addToLog": {
                    "type": "string",
                    "maxLength": 20000,
                    "description": (
                        "Text to add at the end of the log. It cannot rewrite what "
                        "is there: say so when they ask for that."
                    ),
                },
                "sources": _session_sources(
                    "title", "playedOn", "duration", "tags", "addToLog"
                ),
            },
            "additionalProperties": False,
        },
    },
}

OPEN_PAGE = {
    "type": "function",
    "function": {
        "name": "open_page",
        "description": (
            "Show a page of the app, or one record on it. Call it when the game "
            "master asks to open, show or go to one. For one map use open_map, and "
            "for one session open_session. `notes` is the list of notes they saved. "
            "`library` is My library, the documents "
            "every campaign of theirs reads; `settings` is their account. Those two "
            "are outside the campaign, so the chat closes when they open. It saves "
            "nothing, and refuses while they have unsaved changes on screen."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "page": {
                    "type": "string",
                    "enum": [
                        "npcs",
                        "players",
                        "factions",
                        "quests",
                        "regions",
                        "maps",
                        "sessions",
                        "documents",
                        "notes",
                        "adventures",
                        "crucible",
                        "library",
                        "settings",
                    ],
                },
                "tab": {
                    "type": "string",
                    "enum": [
                        "profile",
                        "security",
                        "assistant",
                        "connections",
                        "appearance",
                        "data",
                    ],
                    "description": (
                        "For `settings` only. profile: name and avatar; security: "
                        "email and password; assistant: style guide; connections: "
                        "connected outside sources; appearance: theme; data: their "
                        "own data."
                    ),
                },
                "name": {
                    "type": "string",
                    "maxLength": 200,
                    "description": (
                        "The exact name of the NPC, player character, faction, quest, "
                        "place or written adventure to open there. For `documents` or "
                        "`notes`, the name of a file or a saved note as they say it: "
                        "the app finds it, so call this even when you cannot see it. "
                        "Leave it out for the page alone."
                    ),
                },
            },
            "required": ["page"],
            "additionalProperties": False,
        },
    },
}

REVIEW_DOCUMENT = {
    "type": "function",
    "function": {
        "name": "review_document",
        "description": (
            "Check one adventure, uploaded or written here, for plot holes and plot "
            "hooks. It reads all of it and shows every finding with its quote on the "
            "Adventures page. Call it when the game master asks to check, review or "
            "critique an adventure, or to find its plot holes or hooks. It takes a "
            "minute or more and saves nothing."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "filename": {
                    "type": "string",
                    "maxLength": 300,
                    "description": (
                        "The adventure this message names, as they wrote it: a file "
                        "in Sources or a written adventure, never another one that is "
                        "on the screen or in the lists. An empty string only "
                        "for the one open on the Adventures page."
                    ),
                },
                "pageFrom": {
                    "type": "integer",
                    "minimum": 1,
                    "description": "First page, only when they ask for some pages.",
                },
                "pageTo": {"type": "integer", "minimum": 1},
            },
            "required": ["filename"],
            "additionalProperties": False,
        },
    },
}

SHOW_FINDING = {
    "type": "function",
    "function": {
        "name": "show_finding",
        "description": (
            "Open one finding of the check on the Adventures page, with its scene and "
            "quote. Call it when the game master asks to see or go to a plot hole or "
            "a hook listed on their screen, not when they ask about it or how to fix "
            "it: that is answered in words."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "kind": {"type": "string", "enum": ["hole", "hook"]},
                "number": {
                    "type": "integer",
                    "minimum": 1,
                    "description": "Its number in the list on their screen.",
                },
            },
            "required": ["kind", "number"],
            "additionalProperties": False,
        },
    },
}

PICK_FIXES = {
    "type": "function",
    "function": {
        "name": "pick_fixes",
        "description": (
            "Tick the findings of the check on the Adventures page that the game "
            "master wants used, and make the adventure from them. For an uploaded "
            "file it drafts an adventure they can edit; for one written here it works "
            "the fixes in. Call it when they choose fixes or new hooks, or ask to make "
            "the file an adventure or to work the fixes in. To check again is "
            "`review_document`, not this. It saves nothing."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "holes": {
                    "type": "array",
                    "items": {"type": "integer", "minimum": 1},
                    "maxItems": 40,
                    "description": (
                        "The numbers of every hole ticked afterwards: those marked "
                        "[ticked] on their screen that stay, and the new ones. Only "
                        "holes with a fix idea. Empty for none."
                    ),
                },
                "newHooks": {
                    "type": "array",
                    "items": {"type": "integer", "minimum": 1},
                    "maxItems": 40,
                    "description": "The same for the lines called New hook.",
                },
                "then": {
                    "type": "string",
                    "enum": ["wait", "make"],
                    "description": (
                        '"make" only when they ask for the adventure itself, or to '
                        'work the fixes in. "wait" when they name which fix or '
                        'hook to use ("Use the fix for hole 3"): that ticks it, '
                        "and they go on choosing."
                    ),
                },
            },
            "required": ["holes", "newHooks", "then"],
            "additionalProperties": False,
        },
    },
}

_SCENE_TITLE = {"type": "string", "maxLength": 120}
_SCENE_TEXT = {
    "purpose": {
        "type": "string",
        "maxLength": 120,
        "description": (
            "The beat in a word or two, e.g. Hook, Obstacle, Setback, Climax, Reveal."
        ),
    },
    "summary": {
        "type": "string",
        "maxLength": 2000,
        "description": "What happens, in one to three sentences.",
    },
    "readAloud": {
        "type": "string",
        "maxLength": 4000,
        "description": (
            "Text to read to the players: what they see and hear, no secrets."
        ),
    },
    "place": {
        "type": "string",
        "maxLength": 120,
        "description": 'Where it happens, by an exact name from "Existing places".',
    },
    "isOptional": {
        "type": "boolean",
        "description": "True when it can be skipped if time runs short.",
    },
}
_HOOK_FACTS = {
    "kind": {"type": "string", "enum": [kind.value for kind in HookKind]},
    "motivation": {
        "type": "string",
        "maxLength": 120,
        "description": "What it plays on, e.g. Duty, Greed.",
    },
    "isProactive": {
        "type": "boolean",
        "description": "True when it comes to the party, false when they must find it.",
    },
}


def _several(item: dict[str, Any], description: str, most: int = 20) -> dict[str, Any]:
    return {
        "type": "array",
        "maxItems": most,
        "description": description,
        "items": item,
    }


def _item(required: list[str], **properties: Any) -> dict[str, Any]:
    return {
        "type": "object",
        "properties": properties,
        "required": required,
        "additionalProperties": False,
    }


_TITLES = {"type": "string", "maxLength": 120}
_MEMBER = _item(
    ["name"],
    name=_TITLES,
    role={
        "type": "string",
        "maxLength": 120,
        "description": 'Their part in it, e.g. "the client".',
    },
)

_ITEM_SOURCES = {
    "type": "array",
    "items": {"type": "string"},
    "description": (
        "The Sources ids it was drawn from. Leave it out when it is your own idea."
    ),
}
_CITED = ("premise", "background", "timeline")

OPEN_ADVENTURE_DRAFT = {
    "type": "function",
    "function": {
        "name": "open_adventure_draft",
        "description": (
            "Show the game master a draft card in the chat with the whole outline of a "
            "new, unsaved adventure, which they create, edit or discard. Only for an "
            "adventure whose subject the game master has given in their own words, now "
            'or earlier. For a bare "make me an adventure", do not call it: ask what '
            "kind they want. It saves nothing. "
            "One call carries everything: premise, background, hooks, scenes and "
            "endings. Never for one that is listed under "
            '"Existing adventures": that is edit_adventure_draft.'
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "about": {
                    "type": "string",
                    "maxLength": 300,
                    "description": (
                        "The game master's own words that say what the adventure is "
                        "about, copied from their messages. With no such words, do "
                        "not call this tool."
                    ),
                },
                "language": {
                    "type": "string",
                    "maxLength": 40,
                    "description": (
                        "The language of the game master's latest message, such as "
                        "Polish. The title and every text below are written in it."
                    ),
                },
                "title": _TITLES | {"description": "The adventure's title."},
                "premise": {
                    "type": "string",
                    "maxLength": 4000,
                    "description": (
                        "The adventure in two or three sentences, without its secret."
                    ),
                },
                "background": {
                    "type": "string",
                    "maxLength": 8000,
                    "description": (
                        "What is really going on, GM only: who wants what, and why now."
                    ),
                },
                "timeline": {
                    "type": "string",
                    "maxLength": 8000,
                    "description": (
                        "What happens, step by step, if nobody steps in. GM only."
                    ),
                },
                "levelRange": {
                    "type": "string",
                    "maxLength": MAX_LEVELS,
                    "description": (
                        'Such as "3 to 5". Leave it out unless they said it.'
                    ),
                },
                "place": _SCENE_TEXT["place"]
                | {
                    "description": (
                        "Where most of it happens: an exact name from "
                        '"Existing places", or a new one.'
                    )
                },
                "hooks": _several(
                    _item(
                        ["playerCharacter", "text", "kind"],
                        playerCharacter={
                            "type": "string",
                            "maxLength": 120,
                            "description": (
                                "The exact name of the player character this hook "
                                "starts from, whom its text then names. Only a name "
                                'marked "player character" in "Existing characters", '
                                "never an NPC such as the one who hires them; an "
                                "empty string when it is for the whole party. At "
                                "least one hook has a name here when any are marked."
                            ),
                        },
                        text={
                            "type": "string",
                            "maxLength": 2000,
                            "description": (
                                "What pulls the party in, in one or two sentences."
                            ),
                        },
                        **_HOOK_FACTS,
                        sources=_ITEM_SOURCES,
                    ),
                    "At least three. The first one starts from a player character, "
                    "when any are marked, and its text names them. The first three "
                    "are of three different kinds: social, investigation, and "
                    "exploration or combat.",
                    6,
                )
                | {"minItems": 3},
                "scenes": _several(
                    _item(
                        ["title", "purpose", "summary"],
                        title=_SCENE_TITLE,
                        purpose=_SCENE_TEXT["purpose"],
                        summary={
                            "type": "string",
                            "maxLength": 2000,
                            "description": (
                                "Two or three sentences: what happens, what the party "
                                "can learn or win there, and how it leads on."
                            ),
                        },
                        place=_SCENE_TEXT["place"]
                        | {
                            "description": (
                                "Where it happens: an exact name from "
                                '"Existing places", or a new one.'
                            )
                        },
                        isOptional=_SCENE_TEXT["isOptional"],
                        sources=_ITEM_SOURCES,
                    ),
                    "Three to eight, in the order they are likely played.",
                    8,
                )
                | {"minItems": 3},
                "endings": _several(
                    {"type": "string", "maxLength": 2000},
                    "Two or three ways it can end, a bad one among them.",
                    4,
                ),
                "characters": _several(
                    _MEMBER,
                    "Everyone with a part in it, player characters a hook is about "
                    'included: exact names from "Existing characters" wherever one '
                    "fits, and new names only for parts nobody there can play.",
                ),
                "factions": _several(
                    _MEMBER,
                    'Factions with a part in it, by exact names from "Existing '
                    'factions" wherever one fits.',
                ),
                "sources": {
                    "type": "object",
                    "description": (
                        "For each of these, the Sources ids it was drawn from, e.g. "
                        '{"background": ["S2"]}. Leave one out when it is your own '
                        "idea."
                    ),
                    "properties": {
                        field: {"type": "array", "items": {"type": "string"}}
                        for field in _CITED
                    },
                    "additionalProperties": False,
                },
            },
            "required": [
                "about",
                "language",
                "title",
                "premise",
                "background",
                "timeline",
                "hooks",
                "scenes",
                "endings",
                "characters",
            ],
            "additionalProperties": False,
        },
    },
}

EDIT_ADVENTURE_DRAFT = {
    "type": "function",
    "function": {
        "name": "edit_adventure_draft",
        "description": (
            "Fill changes into the form of one written adventure on the Adventures "
            "page, unsaved, for the game master to save or undo. Send only what "
            "changes; everything else stays. Never for an uploaded file, and never "
            "for an adventure that is neither open on screen nor listed under "
            '"Existing adventures".'
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "adventure": {
                    "type": "string",
                    "maxLength": 120,
                    "description": (
                        'Its exact title from "Existing adventures". Leave it out for '
                        "the one open on screen."
                    ),
                },
                "title": _TITLES | {"description": "A new title for the adventure."},
                "status": {
                    "type": "string",
                    "enum": [status.value for status in AdventureStatus],
                },
                "levelRange": {"type": "string", "maxLength": MAX_LEVELS},
                "place": _SCENE_TEXT["place"],
                "premise": {
                    "type": "string",
                    "maxLength": 4000,
                    "description": "The new premise, in place of the one there.",
                },
                "background": {
                    "type": "string",
                    "maxLength": 8000,
                    "description": (
                        "What is really going on, GM only; replaces what is there."
                    ),
                },
                "timeline": {
                    "type": "string",
                    "maxLength": 8000,
                    "description": (
                        "What happens if nobody steps in, GM only; replaces what is "
                        "there."
                    ),
                },
                "addScenes": _several(
                    _item(
                        ["title"],
                        title=_SCENE_TITLE,
                        after=_SCENE_TITLE
                        | {
                            "description": (
                                "The exact title of the scene it comes right after, or "
                                '"start" to put it first. Leave it out for the end.'
                            )
                        },
                        **_SCENE_TEXT,
                        gmNotes={
                            "type": "string",
                            "maxLength": 4000,
                            "description": (
                                "For the game master only: what can go wrong, what "
                                "the others want, what is hidden."
                            ),
                        },
                    ),
                    "New scenes.",
                    10,
                ),
                "changeScenes": _several(
                    _item(
                        ["scene"],
                        scene=_SCENE_TITLE
                        | {"description": "The scene's exact title now."},
                        title=_SCENE_TITLE | {"description": "A new title."},
                        **_SCENE_TEXT,
                        addToGmNotes={
                            "type": "string",
                            "maxLength": 4000,
                            "description": (
                                "Text to add to its GM notes. You cannot see or "
                                "rewrite what is there."
                            ),
                        },
                    ),
                    "Changes they asked for to scenes that are there; send only what "
                    "changes in each. Leave it out when they ask for a new scene.",
                    20,
                ),
                "sceneOrder": _several(
                    _SCENE_TITLE,
                    "Every scene's exact title in the new order, new ones included. "
                    "Only when they ask to move or reorder scenes.",
                    60,
                ),
                "removeScenes": _several(
                    _SCENE_TITLE, "Exact titles, only when they ask to remove them."
                ),
                "addHooks": _several(
                    _item(
                        ["text"],
                        text={"type": "string", "maxLength": 2000},
                        **_HOOK_FACTS,
                    ),
                    "New plot hooks.",
                ),
                "changeHooks": _several(
                    _item(
                        ["number"],
                        number={
                            "type": "integer",
                            "minimum": 1,
                            "description": "The hook's number on their screen.",
                        },
                        text={"type": "string", "maxLength": 2000},
                        **_HOOK_FACTS,
                    ),
                    "Changes to hooks that are there.",
                ),
                "removeHooks": _several(
                    {"type": "integer", "minimum": 1},
                    "Hook numbers, only when they ask to remove them.",
                ),
                "endings": _several(
                    {"type": "string", "maxLength": 2000},
                    "The whole new list of ways it can end, the ones to keep included.",
                ),
                "addCharacters": _several(
                    _MEMBER, 'By exact names from "Existing characters".'
                ),
                "addFactions": _several(
                    _MEMBER, 'By exact names from "Existing factions".'
                ),
            },
            "additionalProperties": False,
        },
    },
}

_END_TYPE = {"type": "string", "enum": [end.value for end in EndType]}
_END_NAME = {"type": "string", "maxLength": 120}
_FROM_TO = {
    "fromType": _END_TYPE
    | {"description": "What the first one is; a place is a region."},
    "fromName": _END_NAME | {"description": "The first one's exact existing name."},
    "toType": _END_TYPE | {"description": "What the second one is."},
    "toName": _END_NAME | {"description": "The second one's exact existing name."},
}
_CONNECTION_FACTS = {
    "kind": {
        "type": "string",
        "enum": [kind.value for kind in Relationship],
        "description": (
            "How the two stand to each other, not to the party. Rivals are enemy; "
            "neutral when none of the others fits."
        ),
    },
    "label": {
        "type": "string",
        "maxLength": MAX_LABEL,
        "description": (
            'A few words on it, e.g. "rivals" or "owes her 200 gold", in the '
            "language of the game master's latest message. Leave it out when it "
            "would only repeat the kind."
        ),
    },
}

OPEN_CONNECTION_DRAFT = {
    "type": "function",
    "function": {
        "name": "open_connection_draft",
        "description": (
            "Show the game master new, unsaved connections between existing records, "
            "each as a card in the chat that they create or discard. Call it when "
            "they ask to connect two of them, or to find connections in their "
            "material, and only for records on the lists of existing ones. It saves "
            "nothing, so never say they are connected now. Not for who gave a quest, "
            "where it happens, a subquest's parent, or a place inside another: those "
            "are set on the quest or the place."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "connections": {
                    "type": "array",
                    "minItems": 1,
                    "maxItems": 10,
                    "description": (
                        "Every pair to connect, one item each. When asked to find "
                        "connections, one item for each pair the Sources tie together."
                    ),
                    "items": {
                        "type": "object",
                        "properties": {
                            **_FROM_TO,
                            **_CONNECTION_FACTS,
                            "sources": {
                                "type": "object",
                                "description": (
                                    "For `kind` and `label`, the Sources ids each "
                                    'came from, or "GM" when the game master said '
                                    'it, e.g. {"kind": ["S2"]}. Leave one out when '
                                    "it is your own idea."
                                ),
                                "properties": {
                                    field: {
                                        "type": "array",
                                        "items": {"type": "string"},
                                    }
                                    for field in _CONNECTION_FACTS
                                },
                                "additionalProperties": False,
                            },
                        },
                        "required": [
                            "fromType",
                            "fromName",
                            "toType",
                            "toName",
                            "kind",
                        ],
                        "additionalProperties": False,
                    },
                },
            },
            "required": ["connections"],
            "additionalProperties": False,
        },
    },
}

EDIT_CONNECTION = {
    "type": "function",
    "function": {
        "name": "edit_connection",
        "description": (
            "Open a saved connection, on the mind map when that is on screen or else "
            "on the first record's page, with a change filled in. Call it when the "
            "game master tells you to change a connection under "
            '"Existing connections", never for a question about one. It '
            "saves nothing: they check it and press Save, so never say it is "
            "changed. To remove one, call it without a change: "
            "they press Remove there. One connection per reply. It refuses while "
            "they have unsaved changes."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                **_FROM_TO,
                "kind": _CONNECTION_FACTS["kind"]
                | {"description": "The new kind. Leave it out to keep it."},
                "label": _CONNECTION_FACTS["label"]
                | {
                    "description": (
                        "The new words, in the language of the game master's latest "
                        "message. Leave it out to keep them, or when they would only "
                        "repeat the kind."
                    )
                },
            },
            "required": ["fromType", "fromName", "toType", "toName"],
            "additionalProperties": False,
        },
    },
}

OPEN_MIND_MAP = {
    "type": "function",
    "function": {
        "name": "open_mind_map",
        "description": (
            "Show the campaign's mind map: characters, factions, quests and places as "
            "cards, with lines for how they connect. Call it when the game master asks "
            "to see the map of connections, to be shown who or what is connected to a "
            "record, or to be shown a record on the map while the mind map is on "
            "screen. It saves nothing. Not when that record is in focus on it already: "
            "answer in words instead. Not for a map of a place: that is open_map."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "type": _END_TYPE
                | {"description": "What the record in `name` is; a place is a region."},
                "name": _END_NAME
                | {
                    "description": (
                        "The exact existing name of the record to put in focus with "
                        "everything it is connected to. An empty string only for the "
                        "whole map."
                    )
                },
                "show": {
                    "type": "array",
                    "items": _END_TYPE,
                    "description": (
                        "Only these kinds of record, when they ask for that. Leave it "
                        "out to show every kind."
                    ),
                },
            },
            # Asked for even when empty: left optional, the model often called this
            # with no arguments although the game master had named the record.
            "required": ["name"],
            "additionalProperties": False,
        },
    },
}

OPEN_TALK = {
    "type": "function",
    "function": {
        "name": "open_talk",
        "description": (
            "Start an in-character talk with one existing character: the chat "
            "switches to that character, who then answers the game master in their "
            "own voice. Call it when the game master asks you to play, speak as, "
            'voice or impersonate a character listed under "Existing characters". '
            "Never call it for a name that is not listed there: ask instead whether "
            "they meant a listed character or want this one created first. It saves "
            "nothing and creates no character."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "name": {
                    "type": "string",
                    "maxLength": 120,
                    "description": (
                        'The character\'s exact name from "Existing characters", '
                        "without the role after the comma."
                    ),
                },
            },
            "required": ["name"],
            "additionalProperties": False,
        },
    },
}

OPEN_NOTE_DRAFT = {
    "type": "function",
    "function": {
        "name": "open_note_draft",
        "description": (
            "Show the game master a card in the chat with a short note to keep in the "
            "campaign, which they edit, save or discard. Call it when they ask you to "
            "remember, note or keep something, or accept an idea you gave. Once they "
            "save it, the note is a Source in later chats. It saves nothing."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "language": {
                    "type": "string",
                    "maxLength": 40,
                    "description": (
                        "The language of the game master's latest message, such as "
                        "Polish. The title and the text are written in it."
                    ),
                },
                "title": {
                    "type": "string",
                    "maxLength": 120,
                    "description": "What was decided, in under 8 words.",
                },
                "text": {
                    "type": "string",
                    "maxLength": 20000,
                    "description": (
                        "Only what they decided or told you, stated as campaign fact "
                        "in 1 to 5 sentences that make sense without this chat: name "
                        'who and what, never "he" or "the second idea" alone. Leave '
                        'out ideas they did not accept, "Idea:" and Source ids.'
                    ),
                },
            },
            "required": ["language", "title", "text"],
            "additionalProperties": False,
        },
    },
}

EDIT_NOTE = {
    "type": "function",
    "function": {
        "name": "edit_note",
        "description": (
            "Fill changes into a note that is already saved, on its page, unsaved, for "
            "the game master to save or discard. Send only what changes. Never for "
            "something new to remember: that is open_note_draft. It refuses while they "
            "have unsaved writing on screen."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "language": {
                    "type": "string",
                    "maxLength": 40,
                    "description": (
                        "The language the note is written in, such as Polish. Every "
                        "new word is written in it."
                    ),
                },
                "note": {
                    "type": "string",
                    "maxLength": 120,
                    "description": (
                        'Its exact title from "Existing notes". Leave it out for the '
                        "note open on their screen."
                    ),
                },
                "newTitle": {
                    "type": "string",
                    "maxLength": 120,
                    "description": "Only when the title should change.",
                },
                "replace": {
                    "type": "array",
                    "maxItems": 20,
                    "description": "Words of the note to put other words in place of.",
                    "items": {
                        "type": "object",
                        "properties": {
                            "old": {
                                "type": "string",
                                "maxLength": 20000,
                                "description": (
                                    "The words as they stand in the note, copied "
                                    "exactly: the whole sentence that changes."
                                ),
                            },
                            "new": {
                                "type": "string",
                                "maxLength": 20000,
                                "description": (
                                    "What stands there instead. Empty to take the "
                                    "words out."
                                ),
                            },
                        },
                        "required": ["old", "new"],
                        "additionalProperties": False,
                    },
                },
                "addText": {
                    "type": "string",
                    "maxLength": 20000,
                    "description": (
                        "A new paragraph for the end of the note, stated as campaign "
                        'fact. No "Idea:" and no Source ids.'
                    ),
                },
            },
            "required": ["language"],
            "additionalProperties": False,
        },
    },
}

SCHEMAS = {
    "open_character_draft": OPEN_CHARACTER_DRAFT,
    "open_quest_draft": OPEN_QUEST_DRAFT,
    "open_region_draft": OPEN_REGION_DRAFT,
    "open_session": OPEN_SESSION,
    "open_session_draft": OPEN_SESSION_DRAFT,
    "edit_session_draft": EDIT_SESSION_DRAFT,
    "summarise_session": SUMMARISE_SESSION,
    "open_encounter_draft": OPEN_ENCOUNTER_DRAFT,
    "set_posture": SET_POSTURE,
    "set_difficulty": SET_DIFFICULTY,
    "reread_sheets": REREAD_SHEETS,
    "run_forecast": RUN_FORECAST,
    "open_replay": OPEN_REPLAY,
    "set_panel_width": SET_PANEL_WIDTH,
    "show_portrait": SHOW_PORTRAIT,
    "open_map": OPEN_MAP,
    "link_marker": LINK_MARKER,
    "open_page": OPEN_PAGE,
    "open_connection_draft": OPEN_CONNECTION_DRAFT,
    "edit_connection": EDIT_CONNECTION,
    "review_document": REVIEW_DOCUMENT,
    "show_finding": SHOW_FINDING,
    "pick_fixes": PICK_FIXES,
    "open_adventure_draft": OPEN_ADVENTURE_DRAFT,
    "edit_adventure_draft": EDIT_ADVENTURE_DRAFT,
    "open_mind_map": OPEN_MIND_MAP,
    "open_talk": OPEN_TALK,
    "open_note_draft": OPEN_NOTE_DRAFT,
    "edit_note": EDIT_NOTE,
}

_STATS_TEXT = (
    "The character's game statistics, on this system's sheet. Take them from the "
    "Sources when they give them; otherwise suggest values that fit the "
    "character's occupation and experience, and leave `stats` out of `sources`. "
    "Every weapon or attack goes in the sheet's own weapon or attack list with its "
    "damage, and armour in its own fields; an equipment list holds only the rest."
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


def schemas(
    names: list[str], sheet: Sheet | None, fight_rules: Rules | None = None
) -> list[dict[str, Any]]:
    """The schemas for the offered names: the character draft with the sheet's stats,
    the encounter draft with foes in the campaign's rules."""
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
        if name == "open_encounter_draft" and fight_rules is Rules.TRAVELLER:
            schema = TRAVELLER_ENCOUNTER_DRAFT
        elif name == "open_encounter_draft" and "set_difficulty" not in names:
            # No budget in this system's open rules, so no CR to spend it with.
            schema = copy.deepcopy(schema)
            properties = schema["function"]["parameters"]["properties"]
            del properties["difficulty"]
            del properties["foes"]["items"]["properties"]["cr"]
        offered.append(schema)
    return offered
