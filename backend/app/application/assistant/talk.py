"""One turn of an in-character talk: Quillbert speaks as one NPC (ADR-0012, ADR-0051).

What the NPC knows is assembled here, not left to the prompt (ADR-0051 decision 2):
their saved record, their connections, and only those passages that mention them,
where they are, or what they are connected to. Their GM notes go along only while
the GM keeps that switch on (DEC-004). Nothing said is cited, and a talk is never
indexed (AC-017, BND-008).
"""

import json
import logging
import re
import time
from collections.abc import Generator, Iterator
from contextlib import closing
from uuid import uuid4

from app.application.dto import (
    TurnDelta,
    TurnEvent,
    TurnFailed,
    TurnFiltered,
    TurnFinished,
    TurnSearched,
    TurnStarted,
    TurnTruncated,
)
from app.application.relationships import ConnectionLines
from app.domain.adventures import is_source
from app.domain.assistant import Conversation, Message, Role, Trace
from app.domain.cast import Character
from app.domain.relationships import End, EndType
from app.domain.shared import NotFound, ValidationFailed
from app.ports.clock import Clock
from app.ports.embeddings import Embedder, EmbeddingUnavailable
from app.ports.llm import LLMError, LLMProvider, Speaker, Usage
from app.ports.repositories import CharacterRepo, ConversationRepo
from app.ports.search import ChunkSearch, Hit

logger = logging.getLogger(__name__)

# Words of a name that say nothing about who is meant.
_TITLES = frozenset(
    "lord lady madame madam sir dame master mistress captain brother sister father "
    "mother king queen prince princess duke duchess count countess baron baroness "
    "doctor the of von van de del".split()
)
# Passages the NPC may know, after the filter; more is not better context.
_KNOWN = 4
# A stat block past this is left out: the record's words matter more than its numbers.
_STATS_LIMIT = 1500


def _ms(start: float, end: float) -> int:
    return round((end - start) * 1000)


def _terms(character: Character, connections: list[str]) -> list[str]:
    """What a passage must mention for the NPC to know it: their name, where they
    are, or what they are connected to. Lower case, four letters or more."""
    terms = {character.name.lower()}
    terms |= {
        word
        for word in re.findall(r"[^\W\d_]+", character.name.lower())
        if len(word) >= 4 and word not in _TITLES
    }
    if character.location:
        terms.add(character.location.lower())
        terms.add(character.location.split(",")[0].strip().lower())
    for line in connections:
        # "Malrec Thorne (enemy, rivals)": the name before the bracket.
        terms.add(line.rsplit(" (", 1)[0].strip().lower())
    return [term for term in terms if len(term) >= 4]


def _mentions(hit: Hit, terms: list[str]) -> bool:
    text = f"{hit.heading or ''}\n{hit.content}".lower()
    return any(re.search(rf"(?<!\w){re.escape(term)}(?!\w)", text) for term in terms)


def _record(character: Character) -> tuple[tuple[str, str | None], ...]:
    """The saved record as the prompt reads it. GM notes are not part of it."""
    stats = json.dumps(character.stats, ensure_ascii=False) if character.stats else None
    return (
        ("Name", character.name),
        ("Role", character.role),
        ("Species", character.species),
        ("Disposition", character.disposition),
        ("Relationship to the party", character.relationship.value),
        ("Usually found", character.location),
        ("Appearance", character.appearance),
        ("Voice", character.voice),
        ("Quote", character.quote),
        ("Bio", character.bio),
        ("Tags", ", ".join(character.tags) or None),
        ("Sheet", stats if stats and len(stats) <= _STATS_LIMIT else None),
    )


class RunTalkTurn:
    def __init__(
        self,
        repo: ConversationRepo,
        llm: LLMProvider,
        clock: Clock,
        search: ChunkSearch,
        embedder: Embedder | None,
        characters: CharacterRepo,
        *,
        connections: ConnectionLines | None = None,
        top_k: int = 12,
        history_messages: int = 16,
    ) -> None:
        self._repo = repo
        self._llm = llm
        self._clock = clock
        self._search = search
        self._embedder = embedder
        self._characters = characters
        self._connections = connections
        self._top_k = top_k
        self._history_messages = history_messages

    def execute(
        self,
        *,
        conversation: Conversation,
        content: str,
        owner_id: str | None = None,
        system_id: str | None = None,
        system_name: str | None = None,
        secret: bool = False,
    ) -> Generator[TurnEvent, None, None]:
        """`secret` is the GM's switch for this NPC's notes (DEC-004); off sends none.
        `owner_id` and `system_id` reach the GM's library for that system (ADR-0027)."""
        text = content.strip()
        if not text:
            raise ValidationFailed("content is required")
        if conversation.character_id is None:
            raise ValidationFailed("not a talk")
        character = self._characters.get(
            conversation.campaign_id, conversation.character_id
        )
        if character is None:
            raise NotFound("character not found")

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
            conversation_id=conversation.id, run_id=run_id, message_id=assistant_id
        )
        try:
            yield from self._speak(
                conversation.id,
                character,
                text,
                (conversation.campaign_id, owner_id, system_id),
                system_name,
                secret,
                assistant_id,
                run_id,
            )
        except LLMError:
            logger.exception("talk turn failed at the provider")
            yield TurnFailed("provider_error", f"{character.name} could not answer.")
        except Exception:
            logger.exception("talk turn failed")
            yield TurnFailed("internal_error", f"{character.name} could not answer.")

    def _speak(
        self,
        conversation_id: int,
        character: Character,
        text: str,
        reach: tuple[str, str | None, str | None],
        system_name: str | None,
        secret: bool,
        assistant_id: int,
        run_id: str,
    ) -> Iterator[TurnEvent]:
        started = time.monotonic()
        conversation = self._repo.get(conversation_id)
        if conversation is None:
            raise NotFound("conversation not found")
        history = conversation.messages[-self._history_messages :]
        while history and history[0].role is not Role.USER:
            history = history[1:]

        connections = (
            self._connections.of(reach[0], End(EndType.CHARACTER, character.id))
            if self._connections is not None
            else []
        )
        # The GM's line with the NPC's name: what this NPC would be asked about.
        query = f"{character.name}\n{text}"
        hits = self._search.search(*reach, query, self._vector(query), self._top_k)
        terms = _terms(character, connections)
        # A written adventure is the GM's plan, with what is really going on: no NPC
        # has read it (ADR-0054).
        heard = [hit for hit in hits if not is_source(hit.filename)]
        known = [hit for hit in heard if _mentions(hit, terms)][:_KNOWN]
        notes = (character.notes or "").strip() if secret else ""

        given = ["record"]
        if notes:
            given.append("GM secret")
        if connections:
            given.append(f"{len(connections)} connections")
        files = sorted({hit.filename for hit in known})
        given.append(
            f"{len(known)} passage{'' if len(known) == 1 else 's'}"
            + (f" ({', '.join(files)})" if files else "")
        )
        label = "Knows: " + " · ".join(given)
        yield TurnSearched(query=query, result=label)

        speaker = Speaker(
            name=character.name,
            record=_record(character),
            secret=notes or None,
            connections=tuple(connections),
            system=system_name,
        )
        usage: Usage | None = None
        first_token: float | None = None
        parts: list[str] = []
        deltas = self._llm.speak(
            speaker=speaker,
            history=history,
            hits=known,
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

        profile = self._llm.talk_profile()
        end = time.monotonic()
        self._repo.add_message(
            Message(
                id=assistant_id,
                conversation_id=conversation_id,
                role=Role.ASSISTANT,
                content=reply,
                created_at=self._clock.now(),
                mode=conversation.mode,
                tool_label=label,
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
        if usage is not None and usage.finish_reason == "length":
            yield TurnTruncated()
        if usage is not None and usage.finish_reason == "content_filter":
            yield TurnFiltered()
        yield TurnFinished(
            conversation_id=conversation_id, run_id=run_id, message_id=assistant_id
        )

    def _vector(self, text: str) -> list[float] | None:
        if self._embedder is None:
            return None
        try:
            return self._embedder.embed([text], "query")[0]
        except EmbeddingUnavailable:
            logger.warning("query embedding unavailable; searching by keyword only")
            return None
