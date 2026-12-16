from collections.abc import Collection, Generator, Sequence
from dataclasses import dataclass

from app.adapters.llm.prompts import profile, quillbert
from app.domain.assistant import Message, Mode
from app.domain.sheets import Sheet
from app.ports.llm import Profile, ToolCall, Usage
from app.ports.search import Hit


@dataclass(frozen=True)
class Call:
    mode: Mode
    messages: list[dict[str, str]]
    tools: tuple[str, ...] = ()
    sheet: Sheet | None = None


class FakeLLM:
    """Deterministic Gateway adapter. No network, no SDK.

    Runs the real `compose` and keeps what it built, so a test can read the prompt.
    A test sets `tool_calls` to script the UI tools the model calls when offered.
    """

    def __init__(self) -> None:
        self.calls: list[Call] = []
        self.tool_calls: list[ToolCall] = []
        self.looks: list[tuple[str, str | None, tuple[str, ...]]] = []

    def profile(self, mode: Mode) -> Profile:
        return profile(mode)

    def describe_look(
        self, *, character: str, setting: str | None, hits: Sequence[Hit]
    ) -> str:
        """Echoes what it was given, so a test can see what reached the model."""
        self.looks.append((character, setting, tuple(hit.content for hit in hits)))
        seen = " ".join(hit.content for hit in hits)
        return f"Look of {character.splitlines()[0]}. {seen}".strip()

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
        messages, _ = quillbert.compose(history, hits)
        self.calls.append(Call(mode, messages, tuple(sorted(tools)), sheet))
        yield "Scripted reply from your sources "
        yield "[S1]."
        for call in self.tool_calls:
            if call.name in tools:
                yield call
        yield Usage("fake", 10, 5, 0.0)
