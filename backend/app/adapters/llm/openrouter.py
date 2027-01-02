import json
import logging
import time
from collections.abc import Collection, Generator, Sequence
from datetime import date

import httpx

from app.adapters.llm.prompts import (
    in_character,
    look,
    profile,
    quillbert,
    review,
    rewrite,
    route,
    summary,
    talk_profile,
)
from app.adapters.llm.prompts.tools import schemas
from app.domain.assistant import Message, Mode
from app.domain.combat import Rules
from app.domain.documents import Fix, Passage
from app.domain.sheets import Sheet
from app.ports.llm import (
    LLMError,
    Pick,
    Profile,
    SourceCard,
    Speaker,
    ToolCall,
    Usage,
)
from app.ports.search import Hit

logger = logging.getLogger(__name__)

URL = "https://openrouter.ai/api/v1/chat/completions"

# OpenRouter endpoint tags that serve the chat models with zero data retention
# (ADR-0019 IMP-003), per openrouter.ai/api/v1/endpoints/zdr. Google AI Studio is
# absent on purpose: it retains prompts. azure serves gpt-6-luna; it has no EU tag.
ZDR_PROVIDERS = frozenset(
    {"google-vertex/eu", "google-vertex/us", "google-vertex/global", "azure"}
)

# A review of a long file thinks for minutes (ADR-0053); past this it has failed.
REVIEW_TIMEOUT_S = 300


class OpenRouterChat:
    """Quillbert's replies from a chat model through OpenRouter. The only caller of chat
    completions (BND-002).

    Fails closed (ADR-0019 IMP-003): a provider outside ZDR_PROVIDERS is refused before
    any request exists, and every request pins that one endpoint with zdr, no
    fallbacks and data_collection deny, so OpenRouter errors rather than reroute.
    """

    def __init__(
        self,
        *,
        api_key: str,
        model: str,
        provider: str,
        max_tokens: int,
        client: httpx.Client | None = None,
        allowed: frozenset[str] = ZDR_PROVIDERS,
        reasoning_effort: str | None = "low",
        temperature: float | None = None,
        review_max_tokens: int = 24_000,
        review_effort: str | None = "medium",
    ) -> None:
        if provider not in allowed:
            raise ValueError(f"{provider!r} is not on the zero-retention allowlist")
        self.model = model
        self._max_tokens = max_tokens
        self._reasoning_effort = reasoning_effort
        self._temperature = temperature
        self._review_max_tokens = review_max_tokens
        self._review_effort = review_effort
        self._provider = {
            "only": [provider],
            "zdr": True,
            "allow_fallbacks": False,
            "data_collection": "deny",
            # A parameter the endpoint cannot honour is an error, not a silent strip.
            "require_parameters": True,
        }
        # Connect and write fast; a long read is a model thinking, not a dead link.
        self._client = client or httpx.Client(timeout=httpx.Timeout(60, connect=10))
        self._headers = {"Authorization": f"Bearer {api_key}"}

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
        # The same pinned zero-retention endpoint as chat (BND-002); no tools.
        body = self._chat_body(in_character.compose(speaker, history, hits), session_id)
        for item in self._run(body):
            if not isinstance(item, ToolCall):
                yield item

    def describe_look(
        self, *, character: str, setting: str | None, hits: Sequence[Hit]
    ) -> str:
        # Same pinned zero-retention endpoint as chat (BND-002); one short answer.
        body: dict = {
            "model": self.model,
            "messages": look.compose(character, setting, hits),
            "max_tokens": self._max_tokens,
            "provider": self._provider,
        }
        if self._reasoning_effort:
            body["reasoning"] = {"effort": self._reasoning_effort}
        try:
            response = self._client.post(URL, json=body, headers=self._headers)
        except httpx.HTTPError as exc:
            raise LLMError(f"OpenRouter look: {type(exc).__name__}") from exc
        if response.status_code != 200:
            raise LLMError(
                f"OpenRouter look: HTTP {response.status_code} "
                f"{_error_message(response.content)}"
            )
        try:
            text = response.json()["choices"][0]["message"]["content"] or ""
        except (ValueError, KeyError, IndexError, TypeError) as exc:
            raise LLMError("OpenRouter look: malformed reply") from exc
        if not text.strip():
            raise LLMError("OpenRouter look: empty reply")
        return " ".join(text.split())

    def summarise(self, *, title: str, lines: Sequence[str]) -> str:
        # The same pinned zero-retention endpoint as chat (BND-002, ADR-0042).
        text, usage = self._answer(
            "summary",
            summary.compose(title, lines),
            max_tokens=self._max_tokens,
            effort=self._reasoning_effort,
        )
        # No message carries it, so its cost is logged only, as routing's is.
        logger.info(
            "summary of %d log lines, %s tokens, cost %s",
            len(lines),
            usage.get("total_tokens"),
            usage.get("cost"),
        )
        return text

    def review(
        self, *, title: str, passages: Sequence[Passage], party: Sequence[str]
    ) -> str:
        return self._read_whole(
            "review", passages, review.compose(title, passages, party)
        )

    def rewrite(
        self,
        *,
        title: str,
        passages: Sequence[Passage],
        scenes: Sequence[str],
        fixes: Sequence[Fix],
        is_written: bool,
    ) -> str:
        return self._read_whole(
            "rewrite",
            passages,
            rewrite.compose(title, passages, scenes, fixes, is_written),
        )

    def recheck(self, *, parts: Sequence[tuple[str, str]], fixes: Sequence[Fix]) -> str:
        return self._read_whole("recheck", parts, rewrite.compose_recheck(parts, fixes))

    def _read_whole(
        self, name: str, passages: Sequence, messages: list[dict[str, str]]
    ) -> str:
        # The same endpoint again (ADR-0053), with more room and more thought than a
        # chat reply: it reads a whole adventure and answers once.
        started = time.monotonic()
        text, usage = self._answer(
            name,
            messages,
            max_tokens=self._review_max_tokens,
            effort=self._review_effort,
            timeout_s=REVIEW_TIMEOUT_S,
            is_json=True,
        )
        logger.info(
            "%s of %d passages in %.0f s, %s tokens, cost %s",
            name,
            len(passages),
            time.monotonic() - started,
            usage.get("total_tokens"),
            usage.get("cost"),
        )
        return text

    def _answer(
        self,
        name: str,
        messages: list[dict[str, str]],
        *,
        max_tokens: int,
        effort: str | None,
        timeout_s: float = 60,
        is_json: bool = False,
    ) -> tuple[str, dict]:
        """One whole, non-streaming reply and its usage. A cut reply is a failure:
        half an answer reads as a whole one."""
        body: dict = {
            "model": self.model,
            "messages": messages,
            "max_tokens": max_tokens,
            "usage": {"include": True},
            "provider": self._provider,
        }
        if effort:
            body["reasoning"] = {"effort": effort}
        if is_json:
            body["response_format"] = {"type": "json_object"}
        try:
            response = self._client.post(
                URL,
                json=body,
                headers=self._headers,
                timeout=httpx.Timeout(timeout_s, connect=10),
            )
        except httpx.HTTPError as exc:
            raise LLMError(f"OpenRouter {name}: {type(exc).__name__}") from exc
        if response.status_code != 200:
            raise LLMError(
                f"OpenRouter {name}: HTTP {response.status_code} "
                f"{_error_message(response.content)}"
            )
        try:
            data = response.json()
            choice = data["choices"][0]
            text = choice["message"]["content"] or ""
            finish_reason = choice.get("finish_reason")
        except (ValueError, KeyError, IndexError, TypeError) as exc:
            raise LLMError(f"OpenRouter {name}: malformed reply") from exc
        if finish_reason == "length":
            raise LLMError(f"OpenRouter {name}: cut at max_tokens")
        if not text.strip():
            raise LLMError(f"OpenRouter {name}: empty reply")
        return text, data.get("usage") or {}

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
        body = self._chat_body(messages, session_id)
        offered = schemas(sorted(tools), sheet, fight_rules)
        if offered:
            # Server-written schemas only (ADR-0037); require_parameters makes an
            # endpoint without tool support an error, not a silent strip.
            body["tools"] = offered
        yield from self._run(body)

    def _chat_body(self, messages: list[dict], session_id: str | None) -> dict:
        body: dict = {
            "model": self.model,
            "messages": messages,
            "stream": True,
            "max_tokens": self._max_tokens,
            "usage": {"include": True},
            "provider": self._provider,
        }
        if session_id:
            # Groups a conversation's calls, so the provider can reuse its cache.
            body["session_id"] = session_id
        if self._temperature is not None:
            # Off by default: some models reject it (docs/assistant-prompts.md).
            body["temperature"] = self._temperature
        if self._reasoning_effort:
            # Thinking tokens count against max_tokens; some endpoints cannot turn
            # thinking off, so the lowest accepted effort is configuration.
            body["reasoning"] = {"effort": self._reasoning_effort}
        return body

    def _run(self, body: dict) -> Generator[str | ToolCall | Usage, None, None]:
        """Streams one chat completion: text deltas, then tool calls, then Usage."""
        model = self.model
        usage: dict = {}
        finish_reason: str | None = None
        # Streamed tool calls arrive in pieces, keyed by index.
        calls: dict[int, dict[str, str]] = {}
        try:
            with self._client.stream(
                "POST", URL, json=body, headers=self._headers
            ) as response:
                if response.status_code != 200:
                    raise LLMError(
                        f"OpenRouter chat: HTTP {response.status_code} "
                        f"{_error_message(response.read())}"
                    )
                for line in response.iter_lines():
                    # Blank lines and ": OPENROUTER PROCESSING" keep-alives.
                    if not line.startswith("data:"):
                        continue
                    payload = line.removeprefix("data:").strip()
                    if payload == "[DONE]":
                        break
                    chunk = json.loads(payload)
                    if "error" in chunk:
                        raise LLMError("OpenRouter chat: error mid-stream")
                    model = chunk.get("model", model)
                    usage = chunk.get("usage") or usage
                    for choice in chunk.get("choices", []):
                        finish_reason = choice.get("finish_reason") or finish_reason
                        delta = choice.get("delta") or {}
                        if text := delta.get("content"):
                            yield text
                        for piece in delta.get("tool_calls") or []:
                            call = calls.setdefault(
                                piece.get("index", 0),
                                {"id": "", "name": "", "arguments": ""},
                            )
                            call["id"] = piece.get("id") or call["id"]
                            function = piece.get("function") or {}
                            call["name"] = function.get("name") or call["name"]
                            call["arguments"] += function.get("arguments") or ""
        except (httpx.HTTPError, ValueError) as exc:
            # ValueError: a malformed SSE payload.
            raise LLMError(f"OpenRouter chat: {type(exc).__name__}") from exc
        for index, call in sorted(calls.items()):
            if call["name"]:
                yield ToolCall(
                    id=call["id"] or f"call-{index}",
                    name=call["name"],
                    arguments=call["arguments"] or "{}",
                )
        logger.info("chat reply from %s", model)
        if finish_reason == "length":
            logger.warning("chat reply cut at max_tokens=%s", self._max_tokens)
        yield Usage(
            model=model,
            prompt_tokens=usage.get("prompt_tokens"),
            completion_tokens=usage.get("completion_tokens"),
            cost_usd=usage.get("cost"),
            finish_reason=finish_reason,
        )

    def route(
        self, *, question: str, sources: Sequence[SourceCard], timeout_s: float
    ) -> list[Pick]:
        """One short, non-streaming call that picks sources (ADR-0035)."""
        body = {
            "model": self.model,
            "messages": route.compose(question, sources),
            "temperature": route.TEMPERATURE,
            # Room for low-effort thinking plus a few picks.
            "max_tokens": 1024,
            "response_format": {"type": "json_object"},
            "usage": {"include": True},
            "provider": self._provider,
        }
        if self._reasoning_effort:
            body["reasoning"] = {"effort": self._reasoning_effort}
        try:
            response = self._client.post(
                URL,
                json=body,
                headers=self._headers,
                timeout=httpx.Timeout(timeout_s, connect=min(timeout_s, 3)),
            )
            if response.status_code != 200:
                raise LLMError(
                    f"OpenRouter route: HTTP {response.status_code} "
                    f"{_error_message(response.content)}"
                )
            data = response.json()
            text = data["choices"][0]["message"]["content"] or ""
            picks = route.parse(text, sources)
        except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError) as exc:
            raise LLMError(f"OpenRouter route: {type(exc).__name__}") from exc
        usage = data.get("usage") or {}
        # Not on the message trace (ADR-0035 NEG-001): logged only.
        logger.info(
            "routing picked %d of %d sources, %s tokens, cost %s",
            len(picks),
            len(sources),
            usage.get("total_tokens"),
            usage.get("cost"),
        )
        return picks


def _error_message(body: bytes) -> str:
    """OpenRouter's error text, for the log; never shown to the GM."""
    try:
        return str(json.loads(body)["error"]["message"])[:200]
    except (ValueError, KeyError, TypeError):
        return ""
