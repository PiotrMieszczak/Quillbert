import logging
import re
import time
from collections.abc import Generator, Iterator
from contextlib import closing
from dataclasses import replace
from uuid import uuid4

from app.application.assistant.external import Asked, ExternalSources
from app.application.dto import (
    TurnCited,
    TurnDelta,
    TurnEvent,
    TurnFailed,
    TurnFinished,
    TurnRefused,
    TurnSearched,
    TurnStarted,
    TurnTruncated,
)
from app.domain.assistant import Citation, Message, Role, Trace
from app.domain.shared import NotFound, ValidationFailed
from app.ports.clock import Clock
from app.ports.embeddings import Embedder, EmbeddingUnavailable
from app.ports.llm import LLMError, LLMProvider, Usage, source_labels
from app.ports.repositories import ConversationRepo, ProfileRepo
from app.ports.search import ChunkSearch, Hit

logger = logging.getLogger(__name__)

# [S1], [S2] and [S1, S2]; an id the model made up is dropped later.
_CITE = re.compile(r"\[(S\d+(?:[,\s]+S\d+)*)\]")
# Reciprocal rank fusion's constant, as in the SQL search (ADR-0021).
_RRF_K = 60


def _fuse(lists: list[list[Hit]], k: int) -> list[Hit]:
    """One list by reciprocal rank; at equal rank the earlier list wins."""
    ranked = sorted(
        (
            (1 / (_RRF_K + rank), position, rank, hit)
            for position, hits in enumerate(lists)
            for rank, hit in enumerate(hits, 1)
        ),
        key=lambda item: (-item[0], item[1]),
    )
    return [replace(hit, score=score) for score, _, _, hit in ranked[:k]]


def _plural(n: int, noun: str) -> str:
    return f"{n} {noun}" if n == 1 else f"{n} {noun}s"


def _ms(start: float, end: float) -> int:
    return round((end - start) * 1000)


class RunAssistantTurn:
    def __init__(
        self,
        repo: ConversationRepo,
        llm: LLMProvider,
        clock: Clock,
        search: ChunkSearch,
        embedder: Embedder | None,
        *,
        top_k: int = 6,
        history_messages: int = 6,
        external: ExternalSources | None = None,
        profiles: ProfileRepo | None = None,
    ) -> None:
        self._repo = repo
        self._llm = llm
        self._clock = clock
        self._search = search
        self._embedder = embedder
        self._top_k = top_k
        self._history_messages = history_messages
        self._external = external
        self._profiles = profiles

    def execute(
        self,
        *,
        campaign_id: str,
        conversation_id: int,
        content: str,
        owner_id: str | None = None,
        system_id: str | None = None,
    ) -> Generator[TurnEvent, None, None]:
        """`owner_id` and `system_id` are the campaign's: they reach the GM's library
        documents for that system (ADR-0027)."""
        text = content.strip()
        if not text:
            raise ValidationFailed("content is required")

        conversation = self._repo.get(conversation_id)
        if conversation is None or conversation.campaign_id != campaign_id:
            raise NotFound("conversation not found")

        self._repo.add_message(
            Message(
                id=self._repo.next_message_id(),
                conversation_id=conversation.id,
                role=Role.USER,
                content=text,
                created_at=self._clock.now(),
                mode=conversation.mode,
            )
        )

        assistant_id = self._repo.next_message_id()
        run_id = uuid4().hex
        yield TurnStarted(
            conversation_id=conversation.id,
            run_id=run_id,
            message_id=assistant_id,
        )

        try:
            yield from self._answer(
                (campaign_id, owner_id, system_id),
                conversation.id,
                assistant_id,
                text,
                run_id,
            )
        except LLMError:
            logger.exception("assistant turn failed at the provider")
            yield TurnFailed("provider_error", "The assistant could not answer.")
        except Exception:
            logger.exception("assistant turn failed")
            yield TurnFailed("internal_error", "The assistant could not answer.")

    def _answer(
        self,
        reach: tuple[str, str | None, str | None],
        conversation_id: int,
        assistant_id: int,
        text: str,
        run_id: str,
    ) -> Iterator[TurnEvent]:
        started = time.monotonic()
        conversation = self._repo.get(conversation_id)
        if conversation is None:
            raise NotFound("conversation not found")
        mode = conversation.mode
        profile = self._llm.profile(mode)
        # Oldest messages drop first; a window must open on a user message.
        history = conversation.messages[-self._history_messages :]
        while history and history[0].role is not Role.USER:
            history = history[1:]

        hits = self._search.search(*reach, text, self._query_vector(text), self._top_k)
        documents = len({hit.document_id for hit in hits})
        searched = f"Searched {_plural(documents, 'document')}"
        campaign_id, owner_id, _ = reach
        if self._external is not None and owner_id is not None:
            # Only `text`, the GM's question, is sent (ADR-0031 decision 7).
            asked = self._external.search(owner_id, campaign_id, text)
        else:
            asked = Asked()
        if asked.reached:
            hits = _fuse([hits, *asked.reached], self._top_k)
            searched += f" · {_plural(len(asked.reached), 'connection')}"
        searched += f" · {_plural(len(hits), 'passage')}"
        searched += "".join(f" · {name} not reached" for name in asked.missed)
        if not asked.routed:
            searched += " · connections not asked"
        yield TurnSearched(query=text, result=searched)

        usage: Usage | None = None
        first_token: float | None = None
        # No hits still asks the model: it says the material is silent, and may
        # offer marked ideas (ADR-0026 decision 1).
        parts: list[str] = []
        deltas = self._llm.stream(
            mode=mode,
            history=history,
            hits=hits,
            style_guide=self._style_guide(owner_id),
            session_id=f"conversation-{conversation_id}",
        )
        with closing(deltas):
            for item in deltas:
                if isinstance(item, Usage):
                    usage = item
                    continue
                if first_token is None:
                    first_token = time.monotonic()
                parts.append(item)
                yield TurnDelta(message_id=assistant_id, text=item)
        reply = "".join(parts)
        if not reply.strip():
            raise LLMError("the model returned no text")

        citations = self._citations(reply, hits)
        end = time.monotonic()
        self._repo.add_message(
            Message(
                id=assistant_id,
                conversation_id=conversation_id,
                role=Role.ASSISTANT,
                content=reply,
                created_at=self._clock.now(),
                mode=mode,
                tool_label=searched,
                citations=citations,
                trace=Trace(
                    prompt_id=profile.prompt_id,
                    prompt_version=profile.version,
                    model=usage and usage.model,
                    ttft_ms=None if first_token is None else _ms(started, first_token),
                    duration_ms=_ms(started, end),
                    prompt_tokens=usage and usage.prompt_tokens,
                    completion_tokens=usage and usage.completion_tokens,
                    cost_usd=usage and usage.cost_usd,
                    finish_reason=usage and usage.finish_reason,
                ),
            )
        )
        for citation in citations:
            yield TurnCited(citation)
        if profile.refused(reply):
            yield TurnRefused()
        if usage is not None and usage.finish_reason == "length":
            yield TurnTruncated()
        yield TurnFinished(
            conversation_id=conversation_id, run_id=run_id, message_id=assistant_id
        )

    def _style_guide(self, owner_id: str | None) -> str | None:
        """The campaign owner's style guide (ADR-0026); never another GM's."""
        if self._profiles is None or owner_id is None:
            return None
        profile = self._profiles.get(owner_id)
        return None if profile is None else profile.style_guide

    def _query_vector(self, text: str) -> list[float] | None:
        if self._embedder is None:
            return None
        try:
            return self._embedder.embed([text], "query")[0]
        except EmbeddingUnavailable:
            # Keyword search alone still answers (ADR-0016).
            logger.warning("query embedding unavailable; searching by keyword only")
            return None

    @staticmethod
    def _citations(reply: str, hits: list[Hit]) -> tuple[Citation, ...]:
        labels = source_labels(hits)
        seen: dict[str, Hit] = {}
        for group in _CITE.findall(reply):
            for label in re.findall(r"S\d+", group):
                if label in labels:
                    seen.setdefault(label, labels[label])
        return tuple(
            Citation(
                label,
                hit.chunk_id,
                hit.document_id,
                hit.filename,
                hit.page_from,
                hit.heading,
                hit.attribution,
                # No chunk to point at: the passage itself is the record (ADR-0029).
                hit.content if hit.chunk_id is None else None,
            )
            for label, hit in seen.items()
        )
