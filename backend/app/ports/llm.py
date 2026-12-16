from collections.abc import Collection, Generator, Sequence
from dataclasses import dataclass
from typing import Protocol

from app.domain.assistant import Message, Mode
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
        English only: translations are v2."""
        return reply.strip().lower().startswith(self.refusal.rstrip(".").lower())


def source_labels(hits: Sequence[Hit]) -> dict[str, Hit]:
    """The ids the model is shown, S1.. in rank order. The map stays on the server."""
    return {f"S{n}": hit for n, hit in enumerate(hits, 1)}


class LLMProvider(Protocol):
    """The Gateway boundary (BND-002, ADR-0006). Adapters live in app.adapters.llm."""

    def profile(self, mode: Mode) -> Profile: ...

    def describe_look(
        self, *, character: str, setting: str | None, hits: Sequence[Hit]
    ) -> str:
        """A physical description of `character` (its saved fields, as text) for a
        portrait, grounded in `hits` about its species (#234). Raises LLMError."""
        ...

    def stream(
        self,
        *,
        mode: Mode,
        history: Sequence[Message],
        hits: Sequence[Hit],
        session_id: str | None = None,
        tools: Collection[str] = (),
        sheet: Sheet | None = None,
    ) -> Generator[str | ToolCall | Usage, None, None]:
        """Yield text deltas, then any tool calls, then one Usage. Prompting and
        grounding belong to the adapter; `history` ends with the question and `hits`
        may be empty. `tools` names the UI tools the model may call; the adapter
        writes their schemas and ignores a name it has none for. `sheet` is the
        campaign system's character sheet, which a draft's stats follow.
        `session_id` groups one conversation's calls at the provider. Raises
        LLMError. Closing the generator abandons the upstream call."""
        ...
