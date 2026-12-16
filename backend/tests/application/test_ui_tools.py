import json

from app.adapters.llm.fake import FakeLLM
from app.adapters.persistence.memory.documents import InMemoryDocumentRepo
from app.application.assistant import ListMessages, RunAssistantTurn, StartConversation
from app.application.assistant.tools import (
    draft_name,
    offered,
    source_labels_in,
)
from app.application.dto import TurnCited, TurnFinished, TurnToolCall
from app.domain.assistant import Mode
from app.ports.llm import ToolCall
from tests.conftest import index_document

DRAFT = "open_character_draft"


def _args(**fields) -> str:
    return json.dumps(fields)


def _ask(run_turn: RunAssistantTurn, start: StartConversation, tools: list[str]):
    conversation_id = start.execute(campaign_id="ashfall", mode=Mode.RESEARCH).id
    events = list(
        run_turn.execute(
            campaign_id="ashfall",
            conversation_id=conversation_id,
            content="Create Selma Varde as an NPC",
            tools=tools,
        )
    )
    return conversation_id, events


def test_only_known_tool_names_are_offered() -> None:
    assert offered(["open_character_draft", "delete_campaign"]) == {DRAFT}
    assert offered([]) == frozenset()


def test_source_labels_are_read_from_the_sources_map_only() -> None:
    arguments = _args(
        name="Selma [S9]",
        sources={"bio": ["S2", "S1"], "role": ["S2", "x", 3], "quote": "S4"},
    )
    assert source_labels_in(arguments) == ["S2", "S1"]
    assert source_labels_in("not json") == []
    assert source_labels_in("[1, 2]") == []
    assert draft_name(arguments) == "Selma [S9]"
    assert draft_name(_args(name="  ")) is None


def test_the_browser_offered_draft_reaches_the_model_and_the_browser(
    start: StartConversation,
    run_turn: RunAssistantTurn,
    list_messages: ListMessages,
    document_repo: InMemoryDocumentRepo,
    fake_llm: FakeLLM,
) -> None:
    index_document(
        document_repo,
        "ashfall",
        "Paal.pdf",
        "Selma Varde runs port traffic.",
        "Selma Varde takes bribes.",
    )
    arguments = _args(
        name="Selma Varde", role="Port traffic officer", sources={"role": ["S2", "S7"]}
    )
    fake_llm.tool_calls = [
        ToolCall("call-1", DRAFT, arguments),
        ToolCall("call-2", DRAFT, _args(name="Tobias Rell")),
    ]

    conversation_id, events = _ask(run_turn, start, ["open_character_draft", "rm"])

    (call,) = fake_llm.calls
    assert call.tools == (DRAFT,)
    # One draft per turn, after the citations and before the run ends.
    drafts = [event for event in events if isinstance(event, TurnToolCall)]
    assert drafts == [TurnToolCall("call-1", DRAFT, arguments)]
    assert isinstance(events[events.index(drafts[0]) - 1], TurnCited)
    assert isinstance(events[-1], TurnFinished)
    # The text cites S1; the draft adds S2; S7 was never shown and is dropped.
    labels = [event.citation.label for event in events if isinstance(event, TurnCited)]
    assert labels == ["S1", "S2"]

    _, assistant = list_messages.execute(
        campaign_id="ashfall", conversation_id=conversation_id
    )
    assert assistant.tool_label.endswith(" · Drafted Selma Varde")
    assert [c.label for c in assistant.citations] == ["S1", "S2"]


def test_a_tool_the_browser_did_not_offer_is_never_emitted(
    start: StartConversation, run_turn: RunAssistantTurn, fake_llm: FakeLLM
) -> None:
    fake_llm.tool_calls = [ToolCall("call-1", DRAFT, _args(name="Selma"))]

    _, events = _ask(run_turn, start, [])

    (call,) = fake_llm.calls
    assert call.tools == ()
    assert not any(isinstance(event, TurnToolCall) for event in events)
