from collections.abc import Generator, Sequence
from dataclasses import dataclass
from typing import Protocol

from app.domain.assistant import Message, Mode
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
class Profile:
    """The parts of a mode's prompt the use case records or returns itself."""

    prompt_id: str
    version: str
    refusal: str

    def refused(self, reply: str) -> bool:
        """The reply opens with the refusal sentence; ideas may follow it (ADR-0026).
        English only: translations are v2."""
        return reply.strip().lower().startswith(self.refusal.rstrip(".").lower())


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

    def stream(
        self,
        *,
        mode: Mode,
        history: Sequence[Message],
        hits: Sequence[Hit],
        style_guide: str | None = None,
        session_id: str | None = None,
    ) -> Generator[str | Usage, None, None]:
        """Yield text deltas, then one Usage. Prompting and grounding belong to the
        adapter; `history` ends with the question and `hits` may be empty.
        `style_guide` is the campaign owner's (ADR-0026), placed after the prompt.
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
