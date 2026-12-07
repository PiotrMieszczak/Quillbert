"""A campaign's MCP connections in a turn (ADR-0031, #160)."""

import threading
from datetime import UTC, datetime
from typing import Any

import pytest
from app.adapters.clock.frozen import FrozenClock
from app.adapters.llm.fake import FakeLLM
from app.adapters.persistence.memory.chunk_search import InMemoryChunkSearch
from app.adapters.persistence.memory.connections import InMemoryConnectionRepo
from app.adapters.persistence.memory.conversations import InMemoryConversationRepo
from app.adapters.persistence.memory.documents import InMemoryDocumentRepo
from app.application.assistant import RunAssistantTurn
from app.application.assistant.external import MAX_CHARS, ExternalSources
from app.application.dto import TurnFinished, TurnSearched
from app.domain.assistant import Conversation, Mode
from app.domain.connections import Connection
from app.ports.mcp import McpError, McpTool
from tests.conftest import index_document

NOW = datetime(2026, 12, 4, tzinfo=UTC)
QUESTION = "How does grappling work?"


class FakeMcp:
    """Records every call; `tools` and `replies` are per URL."""

    def __init__(self) -> None:
        self.calls: list[tuple[str, str | None, str, dict[str, Any]]] = []
        self.listed: list[str] = []
        self.tools: dict[str, list[McpTool]] = {}
        self.replies: dict[str, list[str]] = {}
        self.fail: set[str] = set()
        self.hang = threading.Event()
        self.slow: set[str] = set()

    def list_tools(self, url: str, token: str | None) -> list[McpTool]:
        self.listed.append(url)
        if url in self.slow:
            self.hang.wait(5)
        if url in self.fail:
            raise McpError("the server could not be reached")
        return self.tools.get(url, [McpTool("search", "", True, "query")])

    def call_tool(
        self, url: str, token: str | None, name: str, arguments: dict[str, Any]
    ) -> list[str]:
        self.calls.append((url, token, name, arguments))
        return self.replies.get(url, [f"{name} says: grapple is a contest."])


@pytest.fixture
def mcp() -> FakeMcp:
    return FakeMcp()


@pytest.fixture
def connections() -> InMemoryConnectionRepo:
    return InMemoryConnectionRepo()


@pytest.fixture
def conversations() -> InMemoryConversationRepo:
    return InMemoryConversationRepo()


@pytest.fixture
def documents() -> InMemoryDocumentRepo:
    return InMemoryDocumentRepo()


@pytest.fixture
def llm() -> FakeLLM:
    return FakeLLM()


@pytest.fixture
def turn(
    connections: InMemoryConnectionRepo,
    conversations: InMemoryConversationRepo,
    documents: InMemoryDocumentRepo,
    llm: FakeLLM,
    mcp: FakeMcp,
) -> RunAssistantTurn:
    return RunAssistantTurn(
        conversations,
        llm,
        FrozenClock(NOW),
        InMemoryChunkSearch(documents),
        None,
        external=ExternalSources(connections, None, mcp, budget_s=0.5),
    )


def _connect(
    repo: InMemoryConnectionRepo,
    owner: str,
    name: str,
    *,
    tools: tuple[str, ...] = ("search",),
    on: tuple[str, ...] = ("ashfall",),
) -> Connection:
    connection = Connection(
        id=repo.next_connection_id(),
        owner_id=owner,
        name=name,
        url=f"https://{name.lower()}.example/mcp",
        consented_at=NOW,
        tools=list(tools),
    )
    repo.add(connection)
    for campaign_id in on:
        repo.switch(owner, connection.id, campaign_id, on=True)
    return connection


def _ask(
    turn: RunAssistantTurn,
    conversations: InMemoryConversationRepo,
    owner: str = "gm-a",
    question: str = QUESTION,
) -> list[Any]:
    conversation = Conversation(
        id=conversations.next_conversation_id(),
        campaign_id="ashfall",
        mode=Mode.RESEARCH,
        started_at=NOW,
    )
    conversations.save(conversation)
    return list(
        turn.execute(
            campaign_id="ashfall",
            conversation_id=conversation.id,
            content=question,
            owner_id=owner,
        )
    )


def _searched(events: list[Any]) -> str:
    return next(event for event in events if isinstance(event, TurnSearched)).result


def test_only_the_question_is_sent_never_notes_chunks_or_history(
    turn, conversations, connections, documents, mcp, llm
) -> None:
    index_document(documents, "ashfall", "Notes.pdf", "SECRET: the duke is a vampire.")
    _connect(connections, "gm-a", "Open5e")
    _ask(turn, conversations, question="earlier question about the duke")

    _ask(turn, conversations)

    sent = [arguments for *_, arguments in mcp.calls]
    assert sent == [{"query": "earlier question about the duke"}, {"query": QUESTION}]
    assert "vampire" not in repr(mcp.calls)


def test_a_result_reaches_the_prompt_and_is_cited_as_external_with_a_snapshot(
    turn, conversations, connections, mcp, llm
) -> None:
    _connect(connections, "gm-a", "Open5e")

    events = _ask(turn, conversations)

    assert _searched(events) == "Searched 0 documents · 1 connection · 1 passage"
    assert "[S1] (External · Open5e)" in llm.calls[0].messages[-1]["content"]
    (conversation,) = conversations.list_for_campaign("ashfall")
    (message,) = [m for m in conversation.messages if m.citations]
    (citation,) = message.citations
    assert (citation.chunk_id, citation.document_id) == (None, None)
    assert citation.attribution == "External · Open5e"
    assert citation.quote == "search says: grapple is a contest."


def test_external_hits_merge_with_the_campaign_by_rank(
    turn, conversations, connections, documents, llm
) -> None:
    index_document(documents, "ashfall", "SRD.pdf", "Grappling uses Athletics.")
    _connect(connections, "gm-a", "Open5e")

    events = _ask(turn, conversations)

    assert _searched(events) == "Searched 1 document · 1 connection · 2 passages"
    prompt = llm.calls[0].messages[-1]["content"]
    # At equal rank the campaign's own passage comes first.
    assert prompt.index("[S1] (SRD.pdf") < prompt.index("[S2] (External · Open5e)")


def test_only_ticked_read_only_tools_with_a_query_argument_are_called(
    turn, conversations, connections, mcp
) -> None:
    connection = _connect(
        connections, "gm-a", "Open5e", tools=("search", "delete", "lookup", "gone")
    )
    mcp.tools[connection.url] = [
        McpTool("search", "", None, "query"),  # did not say: allowed
        McpTool("delete", "", False, "query"),  # not read-only: never
        McpTool("lookup", "", True, None),  # no question argument
        McpTool("untick", "", True, "query"),  # not ticked
    ]

    _ask(turn, conversations)

    assert [name for _, _, name, _ in mcp.calls] == ["search"]


def test_a_campaign_never_calls_another_gms_server_or_one_switched_off(
    turn, conversations, connections, mcp
) -> None:
    _connect(connections, "gm-b", "Rival")  # GM B, switched on for "ashfall" too
    _connect(connections, "gm-a", "Off", on=())
    _connect(connections, "gm-a", "Elsewhere", on=("other",))

    events = _ask(turn, conversations)

    assert mcp.listed == [] and mcp.calls == []
    assert _searched(events) == "Searched 0 documents · 0 passages"


def test_a_failing_or_slow_server_never_fails_the_turn(
    turn, conversations, connections, documents, mcp
) -> None:
    index_document(documents, "ashfall", "SRD.pdf", "Grappling uses Athletics.")
    broken = _connect(connections, "gm-a", "Broken")
    slow = _connect(connections, "gm-a", "Slow")
    _connect(connections, "gm-a", "Open5e")
    mcp.fail.add(broken.url)
    mcp.slow.add(slow.url)
    try:
        events = _ask(turn, conversations)
    finally:
        mcp.hang.set()

    assert isinstance(events[-1], TurnFinished)
    assert _searched(events) == (
        "Searched 1 document · 1 connection · 2 passages"
        " · Broken not reached · Slow not reached"
    )


def test_a_long_result_is_cut_and_blank_blocks_are_dropped(
    turn, conversations, connections, mcp, llm
) -> None:
    connection = _connect(connections, "gm-a", "Open5e")
    mcp.replies[connection.url] = ["   ", "x" * (MAX_CHARS + 500)]

    _ask(turn, conversations)

    prompt = llm.calls[0].messages[-1]["content"]
    assert "x" * MAX_CHARS in prompt and "x" * (MAX_CHARS + 1) not in prompt
    assert prompt.count("(External · Open5e)") == 1


def test_a_sealed_token_without_a_key_marks_the_source_not_reached(
    turn, conversations, connections, mcp
) -> None:
    connection = _connect(connections, "gm-a", "Open5e")
    connection.sealed_token = "sealed"
    connections.update(connection)

    events = _ask(turn, conversations)

    assert mcp.listed == []
    assert _searched(events).endswith("· Open5e not reached")
