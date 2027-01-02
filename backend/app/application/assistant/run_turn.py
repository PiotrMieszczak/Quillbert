import logging
import re
import time
from collections.abc import Callable, Generator, Iterator
from contextlib import closing
from dataclasses import replace
from datetime import date
from functools import partial
from uuid import uuid4

from app.application.assistant.external import Asked, ExternalSources
from app.application.assistant.screen import ScreenReader, ScreenView
from app.application.assistant.talk import RunTalkTurn
from app.application.assistant.tools import (
    CRUCIBLE_TOOLS,
    EDIT_ADVENTURE_DRAFT,
    EDIT_CONNECTION,
    EDIT_NOTE,
    FIGHT_ASK,
    FIGHT_RULES_QUERY,
    LINK_MARKER,
    NO_PACK,
    OPEN_ADVENTURE_DRAFT,
    OPEN_CHARACTER_DRAFT,
    OPEN_CONNECTION_DRAFT,
    OPEN_ENCOUNTER_DRAFT,
    OPEN_MAP,
    OPEN_NOTE_DRAFT,
    OPEN_QUEST_DRAFT,
    OPEN_REGION_DRAFT,
    OPEN_SESSION_DRAFT,
    SET_DIFFICULTY,
    SET_POSTURE,
    connection_names,
    draft_name,
    fight_size,
    fit_draft,
    offered,
    source_labels_in,
    while_asking,
)
from app.application.dto import (
    TurnCited,
    TurnDelta,
    TurnEvent,
    TurnFailed,
    TurnFiltered,
    TurnFinished,
    TurnRefused,
    TurnSearched,
    TurnStarted,
    TurnToolCall,
    TurnTruncated,
)
from app.application.relationships import ConnectionLines
from app.domain.assistant import Citation, Message, Role, Trace
from app.domain.combat import NO_BUDGET, Pack, budget_lines, level_of, pack_for
from app.domain.documents import Shelf
from app.domain.regions import RegionKind
from app.domain.shared import NotFound, ValidationFailed
from app.ports.clock import Clock
from app.ports.embeddings import Embedder, EmbeddingUnavailable
from app.ports.llm import LLMError, LLMProvider, ToolCall, Usage, source_labels
from app.ports.repositories import (
    AdventureRepo,
    CharacterRepo,
    ConversationRepo,
    DocumentRepo,
    FactionRepo,
    MapRepo,
    ProfileRepo,
    QuestRepo,
    RegionRepo,
    SessionRepo,
    SheetRepo,
)
from app.ports.search import ChunkSearch, Hit

logger = logging.getLogger(__name__)

# [S1], [S2] and [S1, S2]; an id the model made up is dropped later.
_CITE = re.compile(r"\[(S\d+(?:[,\s]+S\d+)*)\]")
# Paragraphs that rest on the engine's numbers or on the open page, not on a passage.
_UNSOURCED = re.compile(r"\[(?:Crucible|Screen)\]", re.IGNORECASE)
# The panel's blocks (paragraphs.ts): a blank line, or a line that opens "Idea:".
_PARAGRAPH = re.compile(r"\n\s*\n|\n(?=[ \t]*idea:)", re.IGNORECASE)
# Drafts one reply may make, one card each (ADR-0037 dec. 4).
MAX_DRAFTS = 10
# Existing characters, quests, places and sessions, named to the model when it may
# draft one.
_CAST_LIMIT = 200
# Adventures listed with their scenes; older ones open from the page.
_ADVENTURE_LIMIT = 20
# Passages searched for the GM's own encounter rules (ADR-0049).
_RULE_HITS = 3
# Tools that name a map or a marker (ADR-0043).
MAP_TOOLS = {OPEN_MAP, LINK_MARKER}
# Tools that name the two ends of a connection (ADR-0048).
CONNECTION_TOOLS = {OPEN_CONNECTION_DRAFT, EDIT_CONNECTION}
# What the chip calls a draft whose name or title is unreadable.
_UNNAMED = {
    OPEN_CHARACTER_DRAFT: ("name", "an NPC"),
    OPEN_QUEST_DRAFT: ("title", "a quest"),
    OPEN_REGION_DRAFT: ("name", "a place"),
    OPEN_SESSION_DRAFT: ("title", "a session"),
    OPEN_ADVENTURE_DRAFT: ("title", "an adventure"),
    OPEN_ENCOUNTER_DRAFT: ("name", "an encounter"),
    OPEN_NOTE_DRAFT: ("title", "a note"),
}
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


def _add(first: Usage | None, second: Usage | None) -> Usage | None:
    """Two calls of one turn as one usage; how the reply itself ended stays."""
    if first is None or second is None:
        return first or second

    def total(a, b):
        return None if a is None and b is None else (a or 0) + (b or 0)

    return replace(
        first,
        prompt_tokens=total(first.prompt_tokens, second.prompt_tokens),
        completion_tokens=total(first.completion_tokens, second.completion_tokens),
        cost_usd=total(first.cost_usd, second.cost_usd),
    )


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
        sheets: SheetRepo | None = None,
        characters: CharacterRepo | None = None,
        quests: QuestRepo | None = None,
        regions: RegionRepo | None = None,
        maps: MapRepo | None = None,
        sessions: SessionRepo | None = None,
        reader: ScreenReader | None = None,
        factions: FactionRepo | None = None,
        connections: ConnectionLines | None = None,
        adventures: AdventureRepo | None = None,
        talk: RunTalkTurn | None = None,
        documents: DocumentRepo | None = None,
    ) -> None:
        self._repo = repo
        self._talk = talk
        self._llm = llm
        self._clock = clock
        self._search = search
        self._embedder = embedder
        self._top_k = top_k
        self._history_messages = history_messages
        self._external = external
        self._profiles = profiles
        self._sheets = sheets
        self._characters = characters
        self._quests = quests
        self._regions = regions
        self._maps = maps
        self._sessions = sessions
        self._reader = reader
        self._factions = factions
        self._connections = connections
        self._adventures = adventures
        self._documents = documents

    def execute(
        self,
        *,
        campaign_id: str,
        conversation_id: int,
        content: str,
        owner_id: str | None = None,
        system_id: str | None = None,
        tools: list[str] | None = None,
        screen: list[str] | None = None,
        view: ScreenView | None = None,
        today: date | None = None,
        system_name: str | None = None,
        secret: bool = False,
    ) -> Generator[TurnEvent, None, None]:
        """A talk's conversation is answered in character instead (ADR-0051), with
        `system_name` and the GM's `secret` switch; tools, screen and view are not
        used there.

        `owner_id` and `system_id` are the campaign's: they reach the GM's library
        documents for that system (ADR-0027). `tools` are the UI tool names the
        browser offers; only known ones reach the model (ADR-0037). `screen` is what the
        GM's Crucible view shows, already cut to its fixed schema (ADR-0040); `view`
        is the page and record they have open (ADR-0046); `today` is the date where
        the GM is."""
        text = content.strip()
        if not text:
            raise ValidationFailed("content is required")

        conversation = self._repo.get(conversation_id)
        if conversation is None or conversation.campaign_id != campaign_id:
            raise NotFound("conversation not found")
        if conversation.character_id is not None:
            if self._talk is None:
                raise ValidationFailed("talks are not available")
            yield from self._talk.execute(
                conversation=conversation,
                content=text,
                owner_id=owner_id,
                system_id=system_id,
                system_name=system_name,
                secret=secret,
            )
            return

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
                offered(tools or []),
                tuple(screen or ()),
                view,
                today,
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
        tools: frozenset[str],
        screen: tuple[str, ...] = (),
        view: ScreenView | None = None,
        today: date | None = None,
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

        tools = while_asking(tools, text, self._reply_before(history))

        hits = self._search.search(*reach, text, self._query_vector(text), self._top_k)
        earlier = self._earlier_ask(history)
        if tools and earlier:
            # A draft is often asked over turns ("a new NPC" -> "a smuggler on
            # Paal"): the earlier ask still says what to search for.
            more = f"{earlier}\n{text}"
            hits = _fuse(
                [
                    hits,
                    self._search.search(
                        *reach, more, self._query_vector(more), self._top_k
                    ),
                ],
                self._top_k,
            )
        if OPEN_ENCOUNTER_DRAFT in tools and (
            FIGHT_ASK.search(text) or (earlier and FIGHT_ASK.search(earlier))
        ):
            rules = self._search.search(
                *reach,
                FIGHT_RULES_QUERY,
                self._query_vector(FIGHT_RULES_QUERY),
                _RULE_HITS,
            )
            hits = _fuse([hits, rules], self._top_k)
        documents = len({hit.document_id for hit in hits})
        searched = f"Searched {_plural(documents, 'document')}"
        campaign_id, owner_id, system_id = reach
        pack = pack_for(system_id)
        if pack is not None and not pack.postures:
            tools -= {SET_POSTURE}
        if pack is not None and pack.difficulty is None:
            tools -= {SET_DIFFICULTY}
        if pack is None and tools & CRUCIBLE_TOOLS and system_id:
            tools -= CRUCIBLE_TOOLS
            screen = (NO_PACK,)
        sheet = (
            self._sheets.get(system_id)
            if tools and self._sheets is not None and system_id is not None
            else None
        )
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
        drafts: list[ToolCall] = []
        players = (
            self._players(campaign_id) if pack and OPEN_ENCOUNTER_DRAFT in tools else []
        )
        budget = (
            self._budget(pack, players)
            if pack and OPEN_ENCOUNTER_DRAFT in tools
            else []
        )
        ask = partial(
            self._llm.stream,
            mode=mode,
            history=history,
            hits=hits,
            style_guide=self._style_guide(owner_id),
            session_id=f"conversation-{conversation_id}",
            sheet=sheet,
            fight_rules=pack.rules if pack else None,
            cast=self._cast(campaign_id) if tools else (),
            quests=self._quest_titles(campaign_id) if tools else (),
            adventures=self._adventure_titles(campaign_id) if tools else (),
            notes=self._note_titles(campaign_id) if EDIT_NOTE in tools else (),
            places=self._places(campaign_id) if tools else (),
            maps=self._atlas(campaign_id) if tools & MAP_TOOLS else (),
            screen=screen,
            page=self._page(view, campaign_id, owner_id),
            sessions=self._session_titles(campaign_id) if tools else (),
            today=today if tools else None,
            factions=self._faction_names(campaign_id)
            if tools & (CONNECTION_TOOLS | {OPEN_ADVENTURE_DRAFT, EDIT_ADVENTURE_DRAFT})
            else (),
            connections=self._connections.every(campaign_id, _CAST_LIMIT)
            if tools & CONNECTION_TOOLS and self._connections
            else (),
        )
        with closing(ask(tools=tools, budget=budget)) as deltas:
            for item in deltas:
                if isinstance(item, Usage):
                    usage = item
                    continue
                if isinstance(item, ToolCall):
                    # Up to MAX_DRAFTS per turn (ADR-0037 decision 4); a tool the
                    # browser did not offer is dropped, never run.
                    if item.name not in tools or len(drafts) >= MAX_DRAFTS:
                        logger.warning("dropped tool call %s", item.name)
                    else:
                        drafts.append(
                            replace(item, arguments=fit_draft(item.arguments, sheet))
                        )
                    continue
                if first_token is None:
                    first_token = time.monotonic()
                parts.append(item)
                yield TurnDelta(message_id=assistant_id, text=item)
        reply = "".join(parts)
        if not reply.strip() and not drafts:
            raise LLMError("the model returned no text")

        levels = {name.casefold(): level for name, level in players if level}
        for at, draft in enumerate(drafts):
            if draft.name != OPEN_ENCOUNTER_DRAFT:
                continue
            size = fight_size(draft.arguments, levels)
            if size is None or size.xp <= size.most:
                continue
            # The model often adds the XP up wrong, so an oversized fight goes back to
            # it once (ADR-0049 decision 4). A miss keeps the draft: the page says so.
            again, spent = self._redraft(
                ask, tools & {OPEN_ENCOUNTER_DRAFT, SET_DIFFICULTY}, budget, size.note
            )
            usage = _add(usage, spent)
            redone = again and fight_size(again.arguments, levels)
            if again and redone and redone.most == size.most:
                if redone.over < redone.xp <= redone.most:
                    drafts[at] = replace(draft, arguments=again.arguments)
            break

        # A draft's field sources resolve like labels in text (ADR-0037 decision 7).
        cited = reply
        for draft in drafts:
            labels = source_labels_in(draft.arguments)
            # Its own block, so a Crucible paragraph above cannot swallow it.
            cited += "\n\n" + "".join(f"[{label}]" for label in labels)
        names = [
            name
            for draft in drafts
            if draft.name in _UNNAMED or draft.name == OPEN_CONNECTION_DRAFT
            for name in (
                connection_names(draft.arguments)
                if draft.name == OPEN_CONNECTION_DRAFT
                else [
                    draft_name(draft.arguments, _UNNAMED[draft.name][0])
                    or _UNNAMED[draft.name][1]
                ]
            )
        ]
        if names:
            searched += f" · Drafted {', '.join(names)}"
        citations = self._citations(cited, hits)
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
        for draft in drafts:
            yield TurnToolCall(draft.id, draft.name, draft.arguments)
        if profile.refused(reply):
            yield TurnRefused()
        if usage is not None and usage.finish_reason == "length":
            yield TurnTruncated()
        if usage is not None and usage.finish_reason == "content_filter":
            yield TurnFiltered()
        yield TurnFinished(
            conversation_id=conversation_id, run_id=run_id, message_id=assistant_id
        )

    def _page(
        self, view: ScreenView | None, campaign_id: str, owner_id: str | None
    ) -> str | None:
        if self._reader is None or view is None:
            return None
        return self._reader.read(view, campaign_id, owner_id)

    def _cast(self, campaign_id: str) -> list[str]:
        """ "Name, role" for the campaign's characters, so a draft does not repeat
        one, a player's marked so a hook can be theirs (ADR-0055). GM notes are never
        read (DEC-004)."""
        if self._characters is None:
            return []
        cast = self._characters.page(
            campaign_id,
            is_player=None,
            relationship=None,
            name_contains=None,
            after=None,
            limit=_CAST_LIMIT,
        )
        return [
            ", ".join(
                part
                for part in (c.name, c.is_player and "player character", c.role)
                if part
            )[:200]
            for c in cast
        ]

    @staticmethod
    def _redraft(
        ask: Callable[..., Generator[str | ToolCall | Usage, None, None]],
        tools: frozenset[str],
        budget: list[str],
        note: str,
    ) -> tuple[ToolCall | None, Usage | None]:
        """One more call for a fight that was too big, told what would fit. Its text is
        dropped: the reply is already on the GM's screen."""
        again: ToolCall | None = None
        spent: Usage | None = None
        try:
            with closing(ask(tools=tools, budget=[*budget, note])) as items:
                for item in items:
                    if isinstance(item, Usage):
                        spent = item
                    elif isinstance(item, ToolCall) and again is None:
                        again = item if item.name == OPEN_ENCOUNTER_DRAFT else None
        except LLMError:
            logger.warning("the oversized fight was not redrafted", exc_info=True)
        return again, spent

    def _players(self, campaign_id: str) -> list[tuple[str, int | None]]:
        """The player characters' names and levels, for a fight's budget."""
        if self._characters is None:
            return []
        players = self._characters.page(
            campaign_id,
            is_player=True,
            relationship=None,
            name_contains=None,
            after=None,
            limit=_CAST_LIMIT,
        )
        return [(c.name, level_of(c.level, c.stats)) for c in players]

    @staticmethod
    def _budget(pack: Pack, players: list[tuple[str, int | None]]) -> list[str]:
        """How to size a fight for this party (ADR-0049): names and levels only."""
        return [NO_BUDGET] if pack.difficulty is None else budget_lines(players)

    def _quest_titles(self, campaign_id: str) -> list[str]:
        """The campaign's quest titles, so a quest draft can name its parent and
        does not repeat one. GM notes are never read (DEC-004)."""
        if self._quests is None:
            return []
        quests = self._quests.list(campaign_id)[:_CAST_LIMIT]
        return [quest.title[:200] for quest in quests]

    def _adventure_titles(self, campaign_id: str) -> list[str]:
        """The written adventures with their scenes, newest first, so a tool can name
        one and the scene a new one follows (ADR-0054)."""
        if self._adventures is None:
            return []
        return [
            f'"{a.title}", {a.status.value}, scenes: '
            + (", ".join(f'"{s.title}"' for s in a.scenes) or "none")
            for a in self._adventures.list(campaign_id)[:_ADVENTURE_LIMIT]
        ]

    def _note_titles(self, campaign_id: str) -> list[str]:
        """The saved notes by title, newest first, so a change can name one
        (ADR-0061)."""
        if self._documents is None:
            return []
        shelf = self._documents.list_shelf(Shelf.campaign(campaign_id))
        return [d.title for d in reversed(shelf) if d.title][:_CAST_LIMIT]

    def _places(self, campaign_id: str) -> list[str]:
        """The campaign's places as "name, kind, in parent", so a region draft can
        name the place it sits in and does not repeat one. GM notes are never read
        (DEC-004)."""
        if self._regions is None:
            return []
        regions = self._regions.list(campaign_id)
        # Every place names its parent, even one past the list's cap. Names are at
        # most 120 characters, so a line is never cut: the model copies it exactly.
        names = {region.id: region.name for region in regions}
        lines = []
        for region in regions[:_CAST_LIMIT]:
            line = f"{region.name}, {RegionKind(region.kind).value}"
            if region.parent_region_id in names:
                line += f", in {names[region.parent_region_id]}"
            lines.append(line)
        return lines

    def _faction_names(self, campaign_id: str) -> list[str]:
        """The campaign's factions, so a connection can name one exactly."""
        if self._factions is None:
            return []
        return [f.name for f in self._factions.list(campaign_id)[:_CAST_LIMIT]]

    def _atlas(self, campaign_id: str) -> list[str]:
        """The campaign's maps with their marker titles, so a map tool can name one
        exactly (ADR-0043). Marker notes are never read out (DEC-004)."""
        if self._maps is None:
            return []
        titles: dict[int, list[str]] = {}
        for marker in self._maps.list_markers(campaign_id)[:_CAST_LIMIT]:
            titles.setdefault(marker.map_id, []).append(f'"{marker.title}"')
        return [
            f'"{a_map.name}", markers: {", ".join(titles.get(a_map.id, ["none"]))}'
            for a_map in self._maps.list_maps(campaign_id)[:_CAST_LIMIT]
        ]

    def _session_titles(self, campaign_id: str) -> list[str]:
        """The campaign's sessions as "id. date, title", newest first, so a tool call
        can name one. The logs reach the model only as Sources."""
        if self._sessions is None:
            return []
        headings = self._sessions.headings(campaign_id, _CAST_LIMIT)
        return [
            f"{ident}. {day.isoformat()}, {title}" for ident, day, title in headings
        ]

    @staticmethod
    def _earlier_ask(history: list[Message]) -> str | None:
        """The user message before the latest, when the window holds one."""
        asks = [m.content for m in history if m.role is Role.USER]
        return asks[-2] if len(asks) > 1 else None

    @staticmethod
    def _reply_before(history: list[Message]) -> str | None:
        """Quillbert's latest reply, when the window holds one."""
        replies = [m.content for m in history if m.role is Role.ASSISTANT]
        return replies[-1] if replies else None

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
        # A paragraph of Crucible's numbers rests on the engine, and one from the open
        # page on that record, never on a passage: a label there would be a false
        # citation (ADR-0026, ADR-0040, ADR-0046).
        sourced = "\n\n".join(
            block for block in _PARAGRAPH.split(reply) if not _UNSOURCED.search(block)
        )
        for group in _CITE.findall(sourced):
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
