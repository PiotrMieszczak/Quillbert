import json
from collections.abc import Callable, Collection, Generator, Sequence
from dataclasses import dataclass
from datetime import date

from app.adapters.llm.prompts import (
    in_character,
    profile,
    quillbert,
    review,
    rewrite,
    route,
    summary,
    talk_profile,
)
from app.domain.assistant import Message, Mode
from app.domain.combat import Rules
from app.domain.documents import Fix, Passage
from app.domain.sheets import Sheet
from app.ports.llm import Pick, Profile, SourceCard, Speaker, ToolCall, Usage
from app.ports.search import Hit


@dataclass(frozen=True)
class Call:
    mode: Mode
    messages: list[dict[str, str]]
    tools: tuple[str, ...] = ()
    sheet: Sheet | None = None
    fight_rules: Rules | None = None


class FakeLLM:
    """Deterministic Gateway adapter. No network, no SDK.

    Runs the real `compose` and keeps what it built, so a test can read the prompt.
    A test sets `tool_calls` to script the UI tools the model calls when offered.
    Routing asks every source with the question unless `router` scripts it: given
    the cards, it returns the picks, or raises LLMError.
    """

    def __init__(
        self, router: Callable[[Sequence[SourceCard]], list[Pick]] | None = None
    ) -> None:
        self.calls: list[Call] = []
        self.tool_calls: list[ToolCall] = []
        self.looks: list[tuple[str, str | None, tuple[str, ...]]] = []
        self.routes: list[list[dict[str, str]]] = []
        self.summaries: list[list[dict[str, str]]] = []
        self.summary = "The party went on. [L1]"
        self.reviews: list[list[dict[str, str]]] = []
        # The JSON a review answers with; None finds one scene and nothing wrong.
        self.review_reply: str | None = None
        # The composed rewrites, and the JSON one answers with.
        self.rewrites: list[list[dict[str, str]]] = []
        self.rewrite_reply = "{}"
        # The composed second readings, and the repairs one answers with.
        self.rechecks: list[list[dict[str, str]]] = []
        self.recheck_reply = '{"changes": []}'
        # In-character turns: the composed messages, and the scripted reply.
        self.talks: list[list[dict]] = []
        self.speech = '*Taps the table.*\n"Speak, then."'
        self._router = router

    def profile(self, mode: Mode) -> Profile:
        return profile(mode)

    def talk_profile(self) -> Profile:
        return talk_profile()

    def speak(
        self,
        *,
        speaker: Speaker,
        history: Sequence[Message],
        hits: Sequence[Hit],
        session_id: str | None = None,
    ) -> Generator[str | Usage, None, None]:
        self.talks.append(in_character.compose(speaker, history, hits))
        yield self.speech
        yield Usage("fake", 10, 5, 0.0)

    def describe_look(
        self, *, character: str, setting: str | None, hits: Sequence[Hit]
    ) -> str:
        """Echoes what it was given, so a test can see what reached the model."""
        self.looks.append((character, setting, tuple(hit.content for hit in hits)))
        seen = " ".join(hit.content for hit in hits)
        return f"Look of {character.splitlines()[0]}. {seen}".strip()

    def summarise(self, *, title: str, lines: Sequence[str]) -> str:
        self.summaries.append(summary.compose(title, lines))
        return self.summary

    def review(
        self, *, title: str, passages: Sequence[Passage], party: Sequence[str]
    ) -> str:
        self.reviews.append(review.compose(title, passages, party))
        if self.review_reply is not None:
            return self.review_reply
        first = passages[0]
        scene = {
            "title": first.heading or title,
            "passage": first.number,
            "quote": first.text[:80],
        }
        return json.dumps({"scenes": [scene]})

    def rewrite(
        self,
        *,
        title: str,
        passages: Sequence[Passage],
        scenes: Sequence[str],
        fixes: Sequence[Fix],
        is_written: bool,
    ) -> str:
        self.rewrites.append(
            rewrite.compose(title, passages, scenes, fixes, is_written)
        )
        return self.rewrite_reply

    def recheck(self, *, parts: Sequence[tuple[str, str]], fixes: Sequence[Fix]) -> str:
        self.rechecks.append(rewrite.compose_recheck(parts, fixes))
        return self.recheck_reply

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
        messages, _ = quillbert.compose(
            history,
            hits,
            style_guide,
            cast,
            quests,
            places,
            maps,
            screen,
            page,
            sessions,
            today,
            factions,
            connections,
            budget,
            adventures,
            notes,
        )
        self.calls.append(
            Call(mode, messages, tuple(sorted(tools)), sheet, fight_rules)
        )
        yield "Scripted reply from your sources "
        yield "[S1]."
        for call in self.tool_calls:
            if call.name in tools:
                yield call
        yield Usage("fake", 10, 5, 0.0)

    def route(
        self, *, question: str, sources: Sequence[SourceCard], timeout_s: float
    ) -> list[Pick]:
        self.routes.append(route.compose(question, sources))
        if self._router is not None:
            return self._router(sources)
        return [Pick(card.key, question) for card in sources][: route.MAX_PICKS]
