from collections.abc import Callable, Generator, Sequence
from dataclasses import dataclass

from app.adapters.llm.prompts import profile, research, route
from app.domain.assistant import Message, Mode
from app.ports.llm import Pick, Profile, SourceCard, Usage
from app.ports.search import Hit


@dataclass(frozen=True)
class Call:
    mode: Mode
    messages: list[dict[str, str]]


class FakeLLM:
    """Deterministic Gateway adapter. No network, no SDK.

    Runs the real `compose` and keeps what it built, so a test can read the prompt.
    Routing asks every source with the question unless `router` scripts it: given
    the cards, it returns the picks, or raises LLMError.
    """

    def __init__(
        self, router: Callable[[Sequence[SourceCard]], list[Pick]] | None = None
    ) -> None:
        self.calls: list[Call] = []
        self.routes: list[list[dict[str, str]]] = []
        self._router = router

    def profile(self, mode: Mode) -> Profile:
        return profile(mode)

    def stream(
        self,
        *,
        mode: Mode,
        history: Sequence[Message],
        hits: Sequence[Hit],
        style_guide: str | None = None,
    ) -> Generator[str | Usage, None, None]:
        if mode is not Mode.RESEARCH:
            raise ValueError("fake LLM only serves research mode")
        messages, _ = research.compose(history, hits, style_guide)
        self.calls.append(Call(mode, messages))
        yield "Scripted reply from your sources "
        yield "[S1]."
        yield Usage("fake", 10, 5, 0.0)

    def route(
        self, *, question: str, sources: Sequence[SourceCard], timeout_s: float
    ) -> list[Pick]:
        self.routes.append(route.compose(question, sources))
        if self._router is not None:
            return self._router(sources)
        return [Pick(card.key, question) for card in sources][: route.MAX_PICKS]
