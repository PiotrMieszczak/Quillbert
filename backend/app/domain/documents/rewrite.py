"""An uploaded adventure made into one the game master can edit (#315, ADR-0057): what
the model wrote down of it, and the fixes they picked, kept apart. A part counts as the
file's only when the file has its words, and every scene of the check is there whatever
the model left out."""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass, replace

from app.domain.documents.review import (
    Finder,
    Passage,
    items,
    json_object,
    one_line,
    passage_starts,
    plain,
    text_from,
    whole_text,
)

# The parts a fix may change; "scene" adds a new one.
ADVENTURE_PARTS = ("premise", "background", "timeline")
SCENE_PARTS = ("summary", "read_aloud")

_SHORT = 120
_LONG = 2000
_STORY = 20_000


@dataclass(frozen=True)
class SceneMark:
    """A scene the check found: its title, and where it opens in the text read."""

    title: str
    start: int


@dataclass(frozen=True)
class Fix:
    """A plot hole and the fix the game master picked for it."""

    problem: str
    idea: str


@dataclass(frozen=True)
class Part:
    """A piece of the adventure. `passage` is where the file says it; None when the
    file does not say it in so many words, so it reads as an idea."""

    text: str
    passage: int | None


@dataclass(frozen=True)
class SceneText:
    """A scene as far as a fix may change it."""

    title: str
    summary: str
    read_aloud: str


@dataclass(frozen=True)
class RewrittenScene:
    title: str
    # Where the scene opens in the file.
    passage: int
    purpose: str
    summary: str
    # The file's own read-aloud text, as it spells it; empty when it has none.
    read_aloud: str
    # The file's own words for the whole scene.
    words: str
    # The words are longer than a scene's notes hold, so their end is left out.
    is_cut: bool


@dataclass(frozen=True)
class Named:
    name: str
    role: str


@dataclass(frozen=True)
class Outline:
    title: Part
    premise: Part | None
    background: Part | None
    timeline: Part | None
    levels: Part | None
    place: Part | None
    # What the file says before its first scene.
    opening: str
    is_opening_cut: bool
    scenes: tuple[RewrittenScene, ...]
    characters: tuple[Named, ...]
    factions: tuple[Named, ...]


@dataclass(frozen=True)
class Change:
    """One part as it reads with the fixes in it. Always an idea."""

    # Positions in the fixes given, from 0.
    fixes: tuple[int, ...]
    part: str
    # The scene it changes, or the one a new scene follows; None is before the first.
    scene: int | None
    # A new scene's title.
    title: str | None
    text: str


@dataclass(frozen=True)
class Rewrite:
    # None when the adventure is one already and only takes the fixes.
    outline: Outline | None
    changes: tuple[Change, ...]


def read_rewrite(
    reply: str, read: Sequence[Passage], scenes: Sequence[SceneMark], fixes: int
) -> Rewrite:
    """The model's JSON as an adventure. Raises ValueError when the reply is not the
    JSON object asked for."""
    data = json_object(reply)
    return Rewrite(_outline(data, read, scenes), read_changes(data, len(scenes), fixes))


def read_fixes(reply: str, scenes: int, fixes: int) -> Rewrite:
    """The model's JSON as changes to an adventure that is written already."""
    return Rewrite(None, read_changes(json_object(reply), scenes, fixes))


def read_changes(data: dict, scenes: int, fixes: int) -> tuple[Change, ...]:
    """The changes that belong to a picked fix and a part that exists. One that names
    no fix is the model's own wish, so it is dropped."""
    kept: dict[tuple, Change] = {}
    for item in items(data, "changes"):
        listed = item.get("fixes")
        numbers = tuple(
            dict.fromkeys(
                n - 1
                for n in (listed if isinstance(listed, list) else [listed])
                if _is_number(n) and 1 <= n <= fixes
            )
        )
        part, number = item.get("part"), item.get("scene")
        scene = number - 1 if _is_number(number) and 1 <= number <= scenes else None
        text = _text(item.get("text"), _STORY if part in ADVENTURE_PARTS else _LONG)
        title = one_line(item.get("title"), _SHORT) if part == "scene" else None
        if not numbers or not text:
            continue
        if part in ADVENTURE_PARTS:
            key, scene = (part,), None
        elif part in SCENE_PARTS and scene is not None:
            key = (part, scene)
        elif part == "scene" and title:
            key = (part, scene, title)
        else:
            continue
        # A part sent twice reads as it was sent last, and only that one counts.
        kept.pop(key, None)
        kept[key] = Change(numbers, part, scene, title, text)
    return tuple(kept.values())


def read_repairs(
    reply: str, rewrite: Rewrite, scenes: int, fixes: int
) -> tuple[Change, ...]:
    """The changes with the second reading's repairs in them (#334). A repair replaces
    the part it names, and serves the fixes that part served before too."""
    kept = {_key(change): change for change in rewrite.changes}
    for repair in read_changes(json_object(reply), scenes, fixes):
        before = kept.get(_key(repair))
        # It repairs scenes that are there; it does not write new ones.
        if repair.part == "scene" and before is None:
            continue
        served = (*before.fixes, *repair.fixes) if before else repair.fixes
        kept[_key(repair)] = replace(repair, fixes=tuple(dict.fromkeys(served)))
    return tuple(kept.values())


def _key(change: Change) -> tuple:
    return (change.part, change.scene, change.title)


def as_it_reads(
    parts: Mapping[str, str],
    scenes: Sequence[RewrittenScene | SceneText],
    changes: Sequence[Change],
) -> list[tuple[str, str]]:
    """Every part under its label, with the changes in it: `parts` are the premise,
    background and timeline by name."""
    now = {(c.part, c.scene): c.text for c in changes if c.part != "scene"}

    def added(after: int | None) -> list[tuple[str, str]]:
        place = "before 1" if after is None else f"after {after + 1}"
        return [
            (f'scene {place}, "{c.title}"', c.text)
            for c in changes
            if c.part == "scene" and c.scene == after
        ]

    read = [(name, now.get((name, None), parts.get(name))) for name in ADVENTURE_PARTS]
    read += added(None)
    for at, scene in enumerate(scenes):
        read += [
            (
                f'summary {at + 1}, "{scene.title}"',
                now.get(("summary", at), scene.summary),
            ),
            (f"read_aloud {at + 1}", now.get(("read_aloud", at), scene.read_aloud)),
            *added(at),
        ]
    return [(label, text) for label, text in read if text]


def _outline(
    data: dict, read: Sequence[Passage], scenes: Sequence[SceneMark]
) -> Outline:
    finder = Finder(read)
    whole = whole_text(read)
    # Read-aloud text may run over the end of a passage.
    file = Finder([Passage(1, whole, None, None, None)])
    said = {p.number: plain(p.text)[0] for p in read}

    def named(value: object, limit: int = _SHORT) -> Part | None:
        text = one_line(value, limit)
        if not text:
            return None
        words = plain(text)[0]
        return Part(text, next((n for n, t in said.items() if words in t), None))

    def part(key: str) -> Part | None:
        item = data.get(key)
        if not isinstance(item, dict):
            return None
        text = _text(item.get("text"), _STORY)
        quote = finder.find(item.get("quote"), item.get("passage"))
        return Part(text, quote.passage if quote else None) if text else None

    def cast(key: str) -> tuple[Named, ...]:
        found: dict[str, Named] = {}
        for item in items(data, key):
            who = named(item.get("name"))
            # Only people the file names: an outline of it adds nobody.
            if who and who.passage is not None:
                role = one_line(item.get("role"), _SHORT) or ""
                found.setdefault(who.text.casefold(), Named(who.text, role))
        return tuple(found.values())

    wrote = {
        item["number"]: item
        for item in items(data, "scenes")
        if _is_number(item.get("number"))
    }
    starts = passage_starts(read)
    begins = [scene.start for scene in scenes]
    made = []
    for number, scene in enumerate(scenes, 1):
        item = wrote.get(number, {})
        words, is_cut = _cut(text_from(whole, scene.start, begins))
        aloud = file.find(item.get("read_aloud"), 1)
        made.append(
            RewrittenScene(
                scene.title,
                max(
                    (n for n, at in starts.items() if at <= scene.start),
                    default=read[0].number,
                ),
                one_line(item.get("purpose"), _SHORT) or "",
                _text(item.get("summary"), _LONG) or "",
                aloud.text if aloud else "",
                words,
                is_cut,
            )
        )
    opening, is_opening_cut = _cut(whole[: min(begins, default=0)].strip())
    return Outline(
        title=named(data.get("title")) or Part("", None),
        premise=part("premise"),
        background=part("background"),
        timeline=part("timeline"),
        levels=named(data.get("levels"), 40),
        place=named(data.get("place")),
        opening=opening,
        is_opening_cut=is_opening_cut,
        scenes=tuple(made),
        characters=cast("characters"),
        factions=cast("factions"),
    )


# Room for the line that says where the rest is.
_NOTES = _STORY - 200


def _cut(text: str) -> tuple[str, bool]:
    return text[:_NOTES].rstrip(), len(text) > _NOTES


def _is_number(value: object) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _text(value: object, limit: int) -> str | None:
    """Text with its paragraphs kept."""
    if not isinstance(value, str):
        return None
    lines = (" ".join(line.split()) for line in value.strip().splitlines())
    return "\n".join(lines)[:limit].strip() or None
