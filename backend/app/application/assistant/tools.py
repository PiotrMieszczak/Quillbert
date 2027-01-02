"""UI tools the browser may offer the model (ADR-0037). A name the browser sends that
is not here is ignored; the Gateway writes the schema for each name."""

import json
import re
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import date

from app.application.assistant.text import clean
from app.domain.combat import (
    CREATURES,
    DIFFICULTIES,
    foes_xp,
    limits,
    lower_ratings,
)
from app.domain.sheets import Sheet, fit_stats

OPEN_CHARACTER_DRAFT = "open_character_draft"
OPEN_QUEST_DRAFT = "open_quest_draft"
OPEN_REGION_DRAFT = "open_region_draft"
OPEN_SESSION = "open_session"
OPEN_SESSION_DRAFT = "open_session_draft"
EDIT_SESSION_DRAFT = "edit_session_draft"
SUMMARISE_SESSION = "summarise_session"
# Crucible (ADR-0040): each changes only what is on screen.
OPEN_ENCOUNTER_DRAFT = "open_encounter_draft"
SET_POSTURE = "set_posture"
SET_DIFFICULTY = "set_difficulty"
REREAD_SHEETS = "reread_sheets"
RUN_FORECAST = "run_forecast"
OPEN_REPLAY = "open_replay"
# On screen only: the chat's width, and a character's portrait at full size.
SET_PANEL_WIDTH = "set_panel_width"
SHOW_PORTRAIT = "show_portrait"
# Maps (ADR-0043): show a map, or fill a marker's link for the GM to save.
OPEN_MAP = "open_map"
LINK_MARKER = "link_marker"
# Any page, or a record on it by name (ADR-0046).
OPEN_PAGE = "open_page"
# Connections between two records (ADR-0048).
OPEN_CONNECTION_DRAFT = "open_connection_draft"
EDIT_CONNECTION = "edit_connection"
# The check of an adventure (ADR-0053): run it, or show one of its findings.
REVIEW_DOCUMENT = "review_document"
SHOW_FINDING = "show_finding"
# Ticks the fixes to use, and makes the adventure from them, unsaved (ADR-0057).
PICK_FIXES = "pick_fixes"
# A new adventure as one draft card (ADR-0055).
OPEN_ADVENTURE_DRAFT = "open_adventure_draft"
# A written adventure: fills changes into its form (ADR-0054).
EDIT_ADVENTURE_DRAFT = "edit_adventure_draft"
# The mind map, whole or around one record (ADR-0050).
OPEN_MIND_MAP = "open_mind_map"
# Speak as an NPC: opens that NPC's talk (ADR-0051).
OPEN_TALK = "open_talk"
# A note of what the GM decided, for them to save (ADR-0060).
OPEN_NOTE_DRAFT = "open_note_draft"
# A saved note: fills changes into its page (ADR-0061).
EDIT_NOTE = "edit_note"

UI_TOOLS = frozenset(
    {
        OPEN_CHARACTER_DRAFT,
        OPEN_QUEST_DRAFT,
        OPEN_REGION_DRAFT,
        OPEN_SESSION,
        OPEN_SESSION_DRAFT,
        EDIT_SESSION_DRAFT,
        SUMMARISE_SESSION,
        OPEN_ENCOUNTER_DRAFT,
        SET_POSTURE,
        SET_DIFFICULTY,
        REREAD_SHEETS,
        RUN_FORECAST,
        OPEN_REPLAY,
        SET_PANEL_WIDTH,
        SHOW_PORTRAIT,
        OPEN_MAP,
        LINK_MARKER,
        OPEN_PAGE,
        OPEN_CONNECTION_DRAFT,
        EDIT_CONNECTION,
        REVIEW_DOCUMENT,
        SHOW_FINDING,
        PICK_FIXES,
        OPEN_ADVENTURE_DRAFT,
        EDIT_ADVENTURE_DRAFT,
        OPEN_MIND_MAP,
        OPEN_TALK,
        OPEN_NOTE_DRAFT,
        EDIT_NOTE,
    }
)

CRUCIBLE_TOOLS = frozenset(
    {
        OPEN_ENCOUNTER_DRAFT,
        SET_POSTURE,
        SET_DIFFICULTY,
        REREAD_SHEETS,
        RUN_FORECAST,
        OPEN_REPLAY,
    }
)
# Takes the place of the Crucible view where the campaign's system has no rules pack.
NO_PACK = (
    "Crucible has no rules for this campaign's game system yet, so no fight can be "
    "set up or run here. If asked for one, say so in plain words without [Crucible]."
)

# The GM's own way of sizing a fight wins over the SRD (ADR-0049), but "a hard fight"
# seldom matches the note that holds it, so an ask about a fight searches for it too.
FIGHT_ASK = re.compile(
    r"encounter|fight|combat|battle|ambush|\bfoes?\b|enem|boss\b|difficult|challeng"
    r"|harder|easier|deadl|walk[aięcę]|starci|potyczk|bitw|zasadzk|wyzwani|spotkani"
    r"|wrog|przeciwnik|trudn|łatw|latwiej",
    re.IGNORECASE,
)
FIGHT_RULES_QUERY = (
    "house rules for building encounters: difficulty, XP budget, number of foes."
    " Zasady budowania starć: trudność, budżet PD, liczba przeciwników."
)

# "Help me create an adventure" says nothing about it. Told to ask first, the model
# still drafts one in seven, so the tool waits until the game master has said more.
_ADVENTURE_ASK = re.compile(r"adventure|one-?shot|przyg[oó]d", re.IGNORECASE)
_MAKE_ASK = re.compile(
    r"\b(?:make|creat|build|writ|draft|generat|design|prepar|plan|invent|give|need|want"
    r"|help|new|stw[oó]rz|zr[oó]b|napisz|wymy[sś]l|przygotuj|u[lł][oó][zż]|zaplanuj"
    r"|potrzebuj|chc|pom[oó][zż]|daj|now[aąey])",
    re.IGNORECASE,
)
_SURPRISE = re.compile(r"surpris|whatever|anything|zaskocz|cokolwiek", re.IGNORECASE)
# "Make it an adventure" is about the file on screen (ADR-0057), not a new idea. "An
# adventure, it's for tonight" and "about this mine" are.
_FROM_FILE = re.compile(
    r"\b(?:make|turn|convert|rewrite) (?:it|this|that) (?:an?|into)\b"
    r"|\b(?:the|this|that|my) (?:[\w-]+ )?(?:file|pdf)\b"
    r"|\bz (?:tego|(?:tego |mojego )?pliku|niego)\b",
    re.IGNORECASE,
)
_FEW_WORDS = 12
# The whole order in one phrase, with no "in" or "for" that would make it about a
# part of an adventure: "make me a pirate adventure", "zrób mi piracką przygodę".
_ONLY_MAKE = re.compile(
    r"\b(?:make|create|build|write|draft|generate|design|invent|plan|prepare)"
    r"(?: me| us| up)?(?: an?| another| some)?(?: new)?"
    r"(?: (?!(?:for|in|to|of|this|that|my|our|the)\b)[\w-]+){0,2}"
    r" (?:adventure|one-?shot)"
    r"|\b(?:stwórz|stworzyć|zrób|zrobić|napisz|napisać|wymyśl|wymyślić|przygotuj"
    r"|przygotować)(?: mi| nam)?(?: (?!(?:do|w|z|dla|tej|tę|mojej)\b)[\w-]+){0,2}"
    r" przygod",
    re.IGNORECASE,
)


def asks_first(text: str, reply_before: str | None) -> bool:
    """Whether a new adventure is asked for in so few words that Quillbert asks what
    kind first (ADR-0056). An answer to its list of questions, however short, is
    enough; one question about something else before it is not."""
    return (
        len(text.split()) < _FEW_WORDS
        and _ADVENTURE_ASK.search(text) is not None
        and _MAKE_ASK.search(text) is not None
        and _SURPRISE.search(text) is None
        and _FROM_FILE.search(text) is None
        and (reply_before or "").count("?") < 2
    )


def while_asking(
    tools: frozenset[str], text: str, reply_before: str | None
) -> frozenset[str]:
    """The tools left while Quillbert asks what kind of adventure. A message that is
    only the order to make one means no other tool, and without the drafting tool the
    model sometimes reaches for another."""
    if not asks_first(text, reply_before):
        return tools
    if _ONLY_MAKE.search(text):
        return frozenset()
    return tools - {OPEN_ADVENTURE_DRAFT}


_LABEL = re.compile(r"^S\d+$")
# A label written into a sentence: [S1], or either one of [S1, S2].
_RULE_LABEL = re.compile(r"\bS\d+\b(?=[^\[\]]*\])")


def offered(names: list[str]) -> frozenset[str]:
    """The browser's tool names that the server knows."""
    return UI_TOOLS.intersection(names)


def source_labels_in(arguments: str) -> list[str]:
    """The `S` labels a draft names in its `sources` map, or in those of the
    connections it lists, on an adventure's hooks and scenes, and in an encounter's
    `rule`, in order of first mention.
    Malformed JSON names none: the browser shows the bad call as an error."""
    try:
        draft = json.loads(arguments)
    except ValueError:
        return []
    labels: list[str] = []
    listed = [
        item for key in ("connections", "hooks", "scenes") for item in _list(draft, key)
    ]
    for item in [draft, *listed]:
        sources = item.get("sources") if isinstance(item, dict) else None
        # A map of fields, or one hook's or scene's own list.
        for value in sources.values() if isinstance(sources, dict) else [sources]:
            for label in value if isinstance(value, list) else []:
                if (
                    isinstance(label, str)
                    and _LABEL.match(label)
                    and label not in labels
                ):
                    labels.append(label)
    rule = draft.get("rule") if isinstance(draft, dict) else None
    for label in _RULE_LABEL.findall(rule) if isinstance(rule, str) else []:
        if label not in labels:
            labels.append(label)
    return labels


@dataclass(frozen=True)
class FightSize:
    """What a drafted fight is worth against the difficulty the model gave it."""

    xp: int
    over: int
    most: int
    note: str


def fight_size(arguments: str, levels: Mapping[str, int]) -> FightSize | None:
    """The drafted fight's size (ADR-0049), or None when it cannot be told: a party
    member not in `levels` (by casefolded name), a foe without a CR, no difficulty, or
    a fight sized by the game master's own rule, which only they can count."""
    try:
        draft = json.loads(arguments)
    except ValueError:
        return None
    if not isinstance(draft, dict) or draft.get("rule"):
        return None
    party, foes = draft.get("party"), draft.get("foes")
    difficulty = draft.get("difficulty")
    if not (isinstance(party, list) and party and isinstance(foes, list) and foes):
        return None
    if difficulty not in DIFFICULTIES:
        return None
    known = [levels.get(str(name).strip().casefold()) for name in party]
    counted: list[tuple[str, int]] = []
    for foe in foes:
        cr = foe.get("cr") if isinstance(foe, dict) else None
        count = foe.get("count", 1) if isinstance(foe, dict) else None
        if not isinstance(cr, str) or cr not in CREATURES:
            return None
        if not isinstance(count, int) or count < 1:
            return None
        counted.append((cr, count))
    fighting = [level for level in known if level]
    if len(fighting) < len(known):
        return None
    over, most = limits(fighting, difficulty)
    xp = foes_xp(counted)
    changes = [
        f"{foes[at].get('name')} at CR {cr} instead of {counted[at][0]}, its AC, HP and"
        " damage lowered to match"
        for at, cr in lower_ratings(counted, over, most)
    ]
    note = (
        f"Your draft is too big: {xp:,} XP, and {difficulty} is at most {most:,}. The"
        f" draft: {json.dumps(draft, ensure_ascii=False)}. Changes that fit, make one:"
        f" {'; '.join(changes) or 'fewer or weaker foes'}. Send it unchanged"
        " only if the game master's message gives how many foes there are, or a CR."
    )
    return FightSize(xp, over, most, note)


def _list(draft: object, key: str) -> list[object]:
    listed = draft.get(key) if isinstance(draft, dict) else None
    return listed if isinstance(listed, list) else []


def connection_names(arguments: str) -> list[str]:
    """Each connection a call drafts, as "X with Y" for the chip."""
    try:
        listed = _list(json.loads(arguments), "connections")
    except ValueError:
        listed = []
    names = []
    for item in listed:
        ends = [draft_name(json.dumps(item), key) for key in ("fromName", "toName")]
        names.append(f"{ends[0]} with {ends[1]}" if all(ends) else "a connection")
    return names or ["a connection"]


def draft_name(arguments: str, key: str = "name") -> str | None:
    """The drafted NPC's or place's name, or a quest's, session's or adventure's
    `title`, for the chip; None when the call is malformed."""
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


TODAY = "today"


def local_today(context: list[tuple[str, str]]) -> date | None:
    """The date where the GM is, from the client's `today` entry, so "last night" in a
    session draft lands on the right day. Anything but YYYY-MM-DD gives None."""
    raw = next((value for name, value in context if name == TODAY), "")
    try:
        return date.fromisoformat(raw) if len(raw) == 10 else None
    except ValueError:
        return None


NPC_SECRET = "npc_secret"


def npc_secret(context: list[tuple[str, str]]) -> bool:
    """The GM's switch for an NPC's own notes in a talk (ADR-0051, DEC-004): only the
    exact value "on" sends them."""
    return any(name == NPC_SECRET and value == "on" for name, value in context)


CRUCIBLE_VIEW = "crucible_view"
# In the engine's order, each in words the reply can repeat: "death" is a win in which a
# PC died, and a wipe can hold deaths too, so a bare "death 0" read as "nobody died".
_OUTCOMES = {
    "clean": "clean win",
    "drop": "won with a PC down",
    "death": "won but a PC died",
    "tpk": "total party wipe",
    "stalled": "stalled",
}
_POSTURES = ("steady", "conserve", "blaze")
_KEPT = ("Typical", "Worst", "Best", "First death")


def _count(value: object, top: int = 1000) -> int | None:
    ok = isinstance(value, int) and not isinstance(value, bool) and 0 <= value <= top
    return value if ok else None


def _names(value: object, most: int = 24) -> list[str]:
    if not isinstance(value, list):
        return []
    return [n for n in (clean(v) for v in value[:most]) if n]


_BANDS = {
    "low": "Low",
    "moderate": "Moderate",
    "high": "High",
    "over": "over the High budget",
}


def _size(view: object) -> list[str]:
    """The SRD size of the fight on screen (ADR-0049), and what stands out in it."""
    if not isinstance(view, dict):
        return []
    lines: list[str] = []
    rule = clean(view.get("rule"), 300)
    if rule:
        lines.append(f"Sized by the game master's own rule: {rule}")
    xp, budget = _count(view.get("xp"), 10**7), view.get("budget")
    if view.get("level") in _BANDS and xp is not None and isinstance(budget, list):
        totals = [_count(n, 10**7) for n in budget]
        if len(totals) == 3 and None not in totals:
            low, moderate, high = totals
            lines.append(
                f"SRD size, not a prediction: {_BANDS[view['level']]}, {xp:,} XP"
                f" (low up to {low:,}, moderate up to {moderate:,}, high up to"
                f" {high:,})"
            )
    for key, words in (
        ("noLevel", "No level, so no SRD budget"),
        ("noCr", "No CR, so no SRD size"),
        ("aboveParty", "CR above the party's level"),
        ("odd", "Values far from SRD creatures of that CR"),
    ):
        names = _names(view.get(key))
        if names:
            lines.append(f"{words}: {', '.join(names)}")
    if view.get("crowded") is True:
        lines.append("More than two foes per character")
    return lines


def crucible_screen(context: list[tuple[str, str]]) -> list[str]:
    """What the GM's Crucible view shows, as lines for the prompt (ADR-0040 dec. 3,
    ADR-0045: an out-of-date forecast is marked, and a missing one is said).
    `context` is the client's (description, value) pairs. Only the `crucible_view`
    entry is read, and only the keys below; numbers must be in range and text is
    cut short. Anything else, or a value that is not a JSON object, gives none."""
    raw = next((value for name, value in context if name == CRUCIBLE_VIEW), None)
    if raw is None:
        return []
    try:
        view = json.loads(raw)
    except ValueError:
        return []
    if not isinstance(view, dict):
        return []
    lines: list[str] = []
    name = clean(view.get("encounter"), 200)
    saved = view.get("saved") is True
    lines.append(f"Encounter: {name or 'untitled'} ({'saved' if saved else 'unsaved'})")
    for side in ("party", "foes"):
        names = _names(view.get(side))
        if names:
            lines.append(f"{side.capitalize()}: {', '.join(names)}")
    posture = view.get("posture")
    if posture in _POSTURES:
        lines.append(f"Party posture: {posture}")
    lines += _size(view.get("difficulty"))
    missing = _names(view.get("missing"))
    if missing:
        lines.append(f"Cannot run until filled in: {' '.join(missing)}")
    forecast = view.get("forecast")
    if forecast is None:
        lines.append("Forecast: none, this setup has not been run")
    if isinstance(forecast, dict):
        fights = _count(forecast.get("fights"))
        counts = forecast.get("counts")
        if fights and isinstance(counts, dict):
            if forecast.get("stale") is True:
                ran = forecast.get("ranPosture")
                was = f", when the party posture was {ran}" if ran in _POSTURES else ""
                lines.append(
                    "The setup above changed after this forecast ran. The results"
                    f" below are for the earlier setup{was}"
                )
            parts = [
                f"{words} {n}"
                for outcome, words in _OUTCOMES.items()
                if (n := _count(counts.get(outcome))) is not None
            ]
            lines.append(f"Forecast of {fights} fights: {', '.join(parts)}")
            # Every fight with a death, wipes included; never fewer than the wins
            # with a death, nor more fights than ran.
            deaths = _count(forecast.get("deaths"), fights)
            floor = _count(counts.get("death")) or 0
            if deaths is not None and deaths >= floor:
                lines.append(f"Fights where a PC died, wipes included: {deaths}")
        median = forecast.get("medianRounds")
        if isinstance(median, int | float) and 0 <= median <= 20:
            lines.append(f"Median rounds: {median:g}")
        kept = forecast.get("kept")
        for fight in kept[:4] if isinstance(kept, list) else []:
            if not isinstance(fight, dict) or fight.get("label") not in _KEPT:
                continue
            index, rounds = (
                _count(fight.get("index"), 999),
                _count(fight.get("rounds"), 20),
            )
            outcome = fight.get("outcome")
            if index is None or rounds is None or outcome not in _OUTCOMES:
                continue
            lines.append(
                f"Kept fight {fight['label']}: #{index},"
                f" {_OUTCOMES[outcome]} in {rounds} rounds"
            )
        ignored = _names(forecast.get("notModelled"), 60)
        if ignored:
            lines.append(f"Not modelled: {', '.join(ignored)}")
    replay = view.get("replay")
    if isinstance(replay, dict):
        index, rounds = (
            _count(replay.get("index"), 999),
            _count(replay.get("rounds"), 20),
        )
        if (
            index is not None
            and rounds is not None
            and replay.get("outcome") in _OUTCOMES
        ):
            lines.append(
                f"Replaying fight #{index}: {replay['outcome']} in {rounds} rounds"
            )
    return lines
