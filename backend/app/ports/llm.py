from collections.abc import Collection, Generator, Sequence
from dataclasses import dataclass
from datetime import date
from typing import Protocol

from app.domain.assistant import Message, Mode
from app.domain.combat import Rules
from app.domain.documents import Fix, Passage
from app.domain.sheets import Sheet
from app.ports.search import Hit


class LLMError(Exception):
    """The provider failed or refused the call. The turn ends without a reply."""


@dataclass(frozen=True)
class Usage:
    """What the provider reported for one call. The last item a stream yields."""

    model: str
    prompt_tokens: int | None
    completion_tokens: int | None
    cost_usd: float | None
    # Why the provider stopped: "stop", "length" (the token ceiling cut it), or None.
    finish_reason: str | None = None


@dataclass(frozen=True)
class ToolCall:
    """A UI tool the model called (ADR-0037). `arguments` is the model's JSON, as sent;
    the browser validates and runs it."""

    id: str
    name: str
    arguments: str


@dataclass(frozen=True)
class Profile:
    """The parts of a mode's prompt the use case records or returns itself."""

    prompt_id: str
    version: str
    refusal: str

    def refused(self, reply: str) -> bool:
        """The reply opens with the refusal sentence; ideas may follow it (ADR-0026).
        English only: translations are v2. A profile with no refusal never refuses."""
        if not self.refusal:
            return False
        return reply.strip().lower().startswith(self.refusal.rstrip(".").lower())


@dataclass(frozen=True)
class Speaker:
    """The NPC an in-character talk plays (ADR-0051), as the prompt sees it: their
    saved record as label and value, never the GM's notes unless `secret` carries
    them because the GM switched that on (DEC-004)."""

    name: str
    record: tuple[tuple[str, str | None], ...]
    secret: str | None = None
    connections: tuple[str, ...] = ()
    system: str | None = None


@dataclass(frozen=True)
class SourceCard:
    """A connected source as the router sees it (ADR-0035 decision 3): text we or the
    GM wrote, never a server's own tool text."""

    key: str
    name: str
    description: str


@dataclass(frozen=True)
class Pick:
    """A source the router chose, and the short query to send it."""

    key: str
    query: str


def source_labels(hits: Sequence[Hit]) -> dict[str, Hit]:
    """The ids the model is shown, S1.. in rank order. The map stays on the server."""
    return {f"S{n}": hit for n, hit in enumerate(hits, 1)}


class LLMProvider(Protocol):
    """The Gateway boundary (BND-002, ADR-0006). Adapters live in app.adapters.llm."""

    def profile(self, mode: Mode) -> Profile: ...

    def talk_profile(self) -> Profile:
        """The in-character profile (ADR-0051), recorded on a talk's replies."""
        ...

    def speak(
        self,
        *,
        speaker: Speaker,
        history: Sequence[Message],
        hits: Sequence[Hit],
        session_id: str | None = None,
    ) -> Generator[str | Usage, None, None]:
        """Yield the NPC's reply in deltas, then one Usage (ADR-0051). `history` ends
        with the GM's line; `hits` are passages the NPC may know. No tools, no
        citations. Raises LLMError. Closing the generator abandons the call."""
        ...

    def describe_look(
        self, *, character: str, setting: str | None, hits: Sequence[Hit]
    ) -> str:
        """A physical description of `character` (its saved fields, as text) for a
        portrait, grounded in `hits` about its species (#234). Raises LLMError."""
        ...

    def summarise(self, *, title: str, lines: Sequence[str]) -> str:
        """A short summary of one played session from every line of its log, each
        paragraph citing lines as [L1].. in the order given (ADR-0042). Raises
        LLMError, also when the reply was cut short."""
        ...

    def review(
        self, *, title: str, passages: Sequence[Passage], party: Sequence[str]
    ) -> str:
        """One whole adventure's scenes, plot hooks, plot holes and ideas, as the JSON
        `read_review` reads (ADR-0053). `party` is one line per player character. Takes
        minutes on a long file. Raises LLMError, also when the reply was cut short."""
        ...

    def rewrite(
        self,
        *,
        title: str,
        passages: Sequence[Passage],
        scenes: Sequence[str],
        fixes: Sequence[Fix],
        is_written: bool,
    ) -> str:
        """One whole adventure in parts, with the picked fixes worked in, as the JSON
        `read_rewrite` reads (ADR-0057); for one the game master wrote here
        (`is_written`), only the changed parts, as `read_fixes` reads. `scenes` are
        its scene titles in order. Raises LLMError, also when cut short."""
        ...

    def recheck(self, *, parts: Sequence[tuple[str, str]], fixes: Sequence[Fix]) -> str:
        """The rewritten adventure read cold, as (label, text) `parts`, for the picked
        problems that still stand: their repairs, as the JSON `read_repairs` reads
        (#334). Raises LLMError, also when cut short."""
        ...

    def stream(
        self,
        *,
        mode: Mode,
        history: Sequence[Message],
        hits: Sequence[Hit],
        style_guide: str | None = None,
        session_id: str | None = None,
        tools: Collection[str] = (),
        sheet: Sheet | None = None,
        fight_rules: Rules | None = None,
        cast: Sequence[str] = (),
        quests: Sequence[str] = (),
        places: Sequence[str] = (),
        maps: Sequence[str] = (),
        screen: Sequence[str] = (),
        page: str | None = None,
        sessions: Sequence[str] = (),
        today: date | None = None,
        factions: Sequence[str] = (),
        connections: Sequence[str] = (),
        budget: Sequence[str] = (),
        adventures: Sequence[str] = (),
        notes: Sequence[str] = (),
    ) -> Generator[str | ToolCall | Usage, None, None]:
        """Yield text deltas, then any tool calls, then one Usage. Prompting and
        grounding belong to the adapter; `history` ends with the question and `hits`
        may be empty. `style_guide` is the campaign owner's (ADR-0026), placed after
        the prompt. `tools` names the UI tools the model may call; the adapter writes
        their schemas and ignores a name it has none for. `sheet` is the campaign
        system's character sheet, which a draft's stats follow; `fight_rules` is the
        stat block Crucible fights with there, which a drafted foe follows (ADR-0041).
        `cast` lists the
        campaign's characters, so a new draft does not repeat one; `quests` lists
        its quest titles, which a quest draft may name as its parent; `places`
        lists its regions, which a region draft may name as the place it sits in.
        `maps` lists its maps with their marker titles, which the map tools name.
        `screen` is what the GM's Crucible view shows (ADR-0040), data the reply
        may quote; `page` is the page and record they have open (ADR-0046).
        `sessions` lists the played sessions, newest first, each with the
        id a session tool names it by; `today` is the date where the GM is.
        `connections` lists how its records are already connected and `factions` its
        factions, which the connection tools name (ADR-0048).
        `adventures` lists the written adventures with their scenes, which the
        adventure tool names (ADR-0054). `notes` lists the titles of the saved notes,
        which the note tool names (ADR-0061).
        `budget` says how to size a fight for this party (ADR-0049).
        `session_id` groups one conversation's calls at the provider. Raises
        LLMError. Closing the generator abandons the upstream call."""
        ...

    def route(
        self, *, question: str, sources: Sequence[SourceCard], timeout_s: float
    ) -> list[Pick]:
        """The sources worth asking for `question`, possibly none (ADR-0035). Sees
        the question and the cards only. Raises LLMError on a failed or unreadable
        reply, or past `timeout_s`."""
        ...
