"""A review of one uploaded adventure (#218, ADR-0053): its scenes, plot hooks, plot
holes and ideas. The model proposes; a finding stays only when its quote is in the
file, word for word."""

import json
import re
from collections.abc import Sequence
from dataclasses import dataclass

from app.domain.documents.chunking import OVERLAP_CHARS, Chunk

# The longest text read whole. A longer one is refused, never cut (ADR-0053).
MAX_REVIEW = 600_000

HOOK_KINDS = ("combat", "exploration", "investigation", "social")
HOLE_KINDS = ("contradiction", "motive", "one_way", "dead_end", "timing")

# A shorter quote is found almost anywhere, so it proves nothing.
_MIN_QUOTE = 12
_MOST = 40
_TEXT = 600
# How much of a scene is shown beside its findings; the file holds the rest.
_SCENE_TEXT = 3000


@dataclass(frozen=True)
class Passage:
    """A numbered piece of the file, without the text it repeats from the one before."""

    number: int
    text: str
    page_from: int | None
    page_to: int | None
    heading: str | None


@dataclass(frozen=True)
class Quote:
    """The file's own words, as the file spells them, and the passage they are in."""

    text: str
    passage: int


@dataclass(frozen=True)
class Scene:
    title: str
    passage: int
    # The file's own words from where the scene opens, up to the next scene.
    text: str


@dataclass(frozen=True)
class Ending:
    title: str
    quote: Quote


@dataclass(frozen=True)
class Hook:
    title: str
    kind: str
    # Who or what draws the party in.
    draw: str
    # What it lacks: stakes, urgency, a link to a character. None when nothing does.
    missing: str | None
    quote: Quote


@dataclass(frozen=True)
class Hole:
    kind: str
    problem: str
    quotes: tuple[Quote, ...]
    # A fix. Always an idea, never cited (ADR-0026).
    idea: str | None
    # Position in `Review.scenes`; None when it belongs to no scene.
    scene: int | None


@dataclass(frozen=True)
class Review:
    scenes: tuple[Scene, ...]
    hooks: tuple[Hook, ...]
    # Worst first.
    holes: tuple[Hole, ...]
    endings: tuple[Ending, ...]
    # New hooks for this party. Ideas.
    ideas: tuple[str, ...]


def passages(chunks: Sequence[Chunk]) -> list[Passage]:
    """The indexed chunks in order, each without its overlap, so the model reads every
    sentence once."""
    found: list[Passage] = []
    before = ""
    for number, chunk in enumerate(chunks, 1):
        cut = _repeated(before, chunk.content)
        text = chunk.content[cut:].strip()
        before = chunk.content
        found.append(
            Passage(number, text, chunk.page_from, chunk.page_to, chunk.heading)
        )
    return found


def _repeated(before: str, after: str) -> int:
    """How many characters at the start of `after` close `before`."""
    # Whole paragraphs are carried over, joined by blank lines.
    most = min(len(before), len(after), OVERLAP_CHARS * 2)
    return next((n for n in range(most, 0, -1) if before.endswith(after[:n])), 0)


class _Finder:
    """Finds a quote in the passages, blind to case, line breaks and the shape of
    quotation marks and dashes, which a model rarely copies exactly."""

    def __init__(self, read: Sequence[Passage]) -> None:
        self._read = {p.number: (p.text, *_plain(p.text)) for p in read}

    def find(self, quote: object, passage: object) -> Quote | None:
        if not isinstance(quote, str):
            return None
        said = _plain(quote)[0].strip()
        # Then without the marks a model puts around a quote.
        bare = said.strip(" \"'.…")
        if len(bare) < _MIN_QUOTE:
            return None
        named = [passage] if isinstance(passage, int) and passage in self._read else []
        # The words are what counts: a right quote under a wrong number is kept, with
        # the number the file gives it.
        for wanted in dict.fromkeys((said, bare)):
            for number in [*named, *self._read]:
                text, plain, places = self._read[number]
                at = plain.find(wanted)
                if at >= 0:
                    end = places[at + len(wanted) - 1] + 1
                    return Quote(text[places[at] : end], number)
        return None


_SAME = str.maketrans(
    {**dict.fromkeys("“”„«»", '"'), **dict.fromkeys("‘’‚", "'"), "–": "-", "—": "-"}
)


def _plain(text: str) -> tuple[str, list[int]]:
    """`text` for comparing, and where each of its characters came from."""
    out: list[str] = []
    places: list[int] = []
    for at, char in enumerate(text.translate(_SAME)):
        if char.isspace():
            if not out or out[-1] == " ":
                continue
            char = " "
        for lower in char.lower():
            out.append(lower)
            places.append(at)
    return "".join(out), places


_OBJECT = re.compile(r"\{.*\}", re.DOTALL)


def read_review(reply: str, read: Sequence[Passage]) -> Review:
    """The model's JSON as a review. A finding whose quote is not in the file is
    dropped, and so is a contradiction with fewer than two different ones. Raises
    ValueError when the reply is not the JSON object asked for."""
    match = _OBJECT.search(reply)
    data = json.loads(match.group(0)) if match else None
    if not isinstance(data, dict):
        raise ValueError("the review is not a JSON object")
    finder = _Finder(read)

    opens: list[tuple[str, Quote]] = []
    # The model's scene number to its place in `opens`, as unquotable ones drop out.
    kept: dict[int, int] = {}
    for number, item in enumerate(_items(data, "scenes"), 1):
        title, quote = _line(item.get("title"), 120), _quote(finder, item)
        if title and quote:
            kept[number] = len(opens)
            opens.append((title, quote))

    hooks: list[Hook] = []
    for item in _items(data, "hooks"):
        title, quote = _line(item.get("title"), 120), _quote(finder, item)
        draw, kind = _line(item.get("draw")), item.get("kind")
        if title and quote and draw and kind in HOOK_KINDS:
            hooks.append(Hook(title, kind, draw, _line(item.get("missing")), quote))

    holes: list[Hole] = []
    for item in _items(data, "holes"):
        problem, kind = _line(item.get("problem")), item.get("kind")
        listed = item.get("quotes")
        quotes = tuple(
            dict.fromkeys(
                quote
                for each in (listed if isinstance(listed, list) else [])[:4]
                if isinstance(each, dict) and (quote := _quote(finder, each))
            )
        )
        needed = 2 if kind == "contradiction" else 1
        if not problem or kind not in HOLE_KINDS or len(quotes) < needed:
            continue
        number = item.get("scene")
        scene = kept.get(number) if isinstance(number, int) else None
        holes.append(Hole(kind, problem, quotes, _line(item.get("idea")), scene))

    endings = [
        Ending(title, quote)
        for item in _items(data, "endings")
        if (title := _line(item.get("title"), 120)) and (quote := _quote(finder, item))
    ]
    listed = data.get("ideas")
    ideas = [
        idea
        for each in (listed if isinstance(listed, list) else [])[:3]
        if (idea := _line(each))
    ]
    return Review(
        _scenes(opens, read), tuple(hooks), tuple(holes), tuple(endings), tuple(ideas)
    )


def _scenes(
    opens: Sequence[tuple[str, Quote]], read: Sequence[Passage]
) -> tuple[Scene, ...]:
    """Each scene with the file's text from its opening words to the next scene's."""
    whole = "\n\n".join(p.text for p in read)
    starts: dict[int, int] = {}
    at = 0
    for passage in read:
        starts[passage.number] = at
        at += len(passage.text) + 2
    begins = [
        starts[quote.passage] + whole[starts[quote.passage] :].find(quote.text)
        for _, quote in opens
    ]
    return tuple(
        Scene(
            title,
            quote.passage,
            whole[begin : min((b for b in begins if b > begin), default=len(whole))][
                :_SCENE_TEXT
            ].strip(),
        )
        for (title, quote), begin in zip(opens, begins, strict=True)
    )


def in_pages(
    read: Sequence[Passage], first: int | None, last: int | None
) -> list[Passage]:
    """The passages that touch pages `first` to `last`; None is an open end. A passage
    without a page number is in no range."""
    if first is None and last is None:
        return list(read)
    return [
        p
        for p in read
        if p.page_from is not None
        and (last is None or p.page_from <= last)
        and (first is None or (p.page_to or p.page_from) >= first)
    ]


def _items(data: dict, key: str) -> list[dict]:
    listed = data.get(key)
    if not isinstance(listed, list):
        return []
    return [item for item in listed[:_MOST] if isinstance(item, dict)]


def _quote(finder: _Finder, item: dict) -> Quote | None:
    return finder.find(item.get("quote"), item.get("passage"))


def _line(value: object, limit: int = _TEXT) -> str | None:
    if not isinstance(value, str):
        return None
    return " ".join(value.split())[:limit] or None
