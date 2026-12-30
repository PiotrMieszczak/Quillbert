"""The scripted chat model and the word-based embedder behind the end-to-end tests."""

import json
import math
import re
import time
from collections.abc import Generator, Sequence
from itertools import count
from typing import Any

from app.adapters.llm.fake import FakeLLM
from app.adapters.llm.fake_embedder import FakeEmbedder
from app.domain.assistant import Message
from app.ports.llm import LLMError, ToolCall, Usage
from pydantic import BaseModel

# A real model takes seconds. A reply that beats the page's first load of the
# conversation vanishes until a reload (#346); drop this once that is fixed.
THINKING_SECONDS = 0.5


class ScriptedCall(BaseModel):
    name: str
    args: dict[str, Any]


class Script(BaseModel):
    """What Quillbert answers to one question, and the UI tools it calls after."""

    question: str
    reply: str
    calls: list[ScriptedCall] = []


class ScriptedLLM(FakeLLM):
    """Answers each question as the test scripted it. An unscripted question, or a call
    to a tool this turn does not offer, fails the turn, so the test sees it."""

    def __init__(self) -> None:
        super().__init__()
        self.scripts: dict[str, Script] = {}
        self._ids = count(1)

    def stream(
        self, *, history: Sequence[Message], **kwargs: Any
    ) -> Generator[str | ToolCall | Usage, None, None]:
        question = history[-1].content
        script = self.scripts.get(question)
        if script is None:
            raise LLMError(f"No script for {question!r}.")
        missing = {call.name for call in script.calls} - set(kwargs.get("tools", ()))
        if missing:
            raise LLMError(f"Not offered this turn: {sorted(missing)}.")
        # The parent composes the real prompt; only its canned reply is replaced.
        usage = [
            item
            for item in super().stream(history=history, **kwargs)
            if isinstance(item, Usage)
        ]
        time.sleep(THINKING_SECONDS)
        yield script.reply
        for call in script.calls:
            yield ToolCall(f"e2e-{next(self._ids)}", call.name, json.dumps(call.args))
        yield from usage


class WordEmbedder(FakeEmbedder):
    """Texts that share words get close vectors, so search finds the right passage."""

    def _vector(self, text: str) -> list[float]:
        words = {word for word in re.findall(r"\w+", text.lower()) if len(word) > 3}
        vectors = [super(WordEmbedder, self)._vector(word) for word in words or {""}]
        summed = [sum(column) for column in zip(*vectors, strict=True)]
        norm = math.sqrt(sum(x * x for x in summed))
        return [x / norm for x in summed]
