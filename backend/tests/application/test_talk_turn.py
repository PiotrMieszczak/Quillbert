"""In-character talks (ADR-0051): who the NPC is, what they may know, what is kept."""

import pytest
from app.adapters.llm.fake import FakeLLM
from app.adapters.llm.prompts import in_character
from app.adapters.persistence.memory.documents import InMemoryDocumentRepo
from app.application.dto import (
    TurnDelta,
    TurnFiltered,
    TurnFinished,
    TurnSearched,
    TurnStarted,
)
from app.composition import UseCases
from app.domain.assistant import Mode, Role
from app.domain.cast import Relationship
from app.domain.shared import NotFound
from app.ports.llm import Usage
from tests.conftest import index_document

SECRET = "She sold the crypt map to the ghoul smugglers."


def _vespera(use_cases: UseCases, campaign_id: str = "ashfall") -> int:
    return use_cases.create_character.execute(
        campaign_id=campaign_id,
        system_id="dnd-2024",
        name="Madame Vespera Vale",
        is_player=False,
        relationship=Relationship.PROFESSIONAL,
        role="Patron",
        location="The Gilded Lantern, Greywater",
        voice="Quiet, slow sentences; plays with a fan.",
        bio="Hires the party for dangerous work.",
        notes=SECRET,
    ).id


def _talk(use_cases: UseCases, character_id: int) -> int:
    return use_cases.start_conversation.execute(
        campaign_id="ashfall", mode=Mode.RESEARCH, character_id=character_id
    ).id


def _say(use_cases: UseCases, conversation_id: int, text: str, secret: bool = False):
    return list(
        use_cases.run_turn.execute(
            campaign_id="ashfall",
            conversation_id=conversation_id,
            content=text,
            system_name="D&D 2024",
            secret=secret,
        )
    )


def test_a_talk_answers_in_character_from_the_record(
    use_cases: UseCases, fake_llm: FakeLLM
) -> None:
    talk = _talk(use_cases, _vespera(use_cases))

    events = _say(use_cases, talk, "What work do you have?")

    assert isinstance(events[0], TurnStarted)
    assert isinstance(events[1], TurnSearched)
    assert any(isinstance(event, TurnDelta) for event in events)
    assert isinstance(events[-1], TurnFinished)
    assert fake_llm.calls == []  # never the quillbert profile
    (messages,) = fake_llm.talks
    assert messages[0] == {"role": "system", "content": in_character.SYSTEM}
    latest = messages[-1]["content"]
    assert latest.startswith("What work do you have?")
    assert "Voice: Quiet, slow sentences; plays with a fan." in latest
    assert "Game system: D&D 2024" in latest

    _, reply = use_cases.list_messages.execute(
        campaign_id="ashfall", conversation_id=talk
    )
    assert reply.role is Role.ASSISTANT
    assert reply.content == fake_llm.speech
    assert reply.citations == ()
    assert reply.tool_label == "Knows: record · 0 passages"


def test_the_gm_notes_go_only_while_the_switch_is_on(
    use_cases: UseCases, fake_llm: FakeLLM
) -> None:
    talk = _talk(use_cases, _vespera(use_cases))

    _say(use_cases, talk, "Who hired you?")
    _say(use_cases, talk, "Who hired you?", secret=True)

    off, on = fake_llm.talks
    assert all(SECRET not in m["content"] for m in off)
    assert SECRET in on[-1]["content"]


def test_only_passages_about_the_npc_reach_them(
    use_cases: UseCases, fake_llm: FakeLLM, document_repo: InMemoryDocumentRepo
) -> None:
    index_document(
        document_repo,
        "ashfall",
        "notes.md",
        "Vespera keeps a ledger of every crypt job.",
        "The crypt job pays well, says the guild.",
        "At the Gilded Lantern the crypt talk never stops.",
    )
    talk = _talk(use_cases, _vespera(use_cases))

    events = _say(use_cases, talk, "Tell me about the crypt job.")

    latest = fake_llm.talks[0][-1]["content"]
    assert "ledger of every crypt job" in latest
    assert "Gilded Lantern the crypt talk" in latest
    assert "pays well, says the guild" not in latest
    assert events[1].result == "Knows: record · 2 passages (notes.md)"


def test_talks_list_apart_from_quillbert_and_per_npc(use_cases: UseCases) -> None:
    vespera = _vespera(use_cases)
    chat = use_cases.start_conversation.execute(
        campaign_id="ashfall", mode=Mode.RESEARCH
    ).id
    talk = _talk(use_cases, vespera)
    _say(use_cases, talk, "Good evening.")

    quillbert = use_cases.list_conversations.execute(campaign_id="ashfall")
    (listed,) = use_cases.list_conversations.execute(
        campaign_id="ashfall", character_id=vespera
    )

    assert [view.id for view in quillbert] == [chat]
    assert listed.id == talk
    assert listed.character_id == vespera
    assert listed.first_line == "Good evening."
    assert listed.last_line == '"Speak, then."'
    assert listed.lines == 2


def test_a_check_line_is_counted(use_cases: UseCases, fake_llm: FakeLLM) -> None:
    vespera = _vespera(use_cases)
    talk = _talk(use_cases, vespera)
    fake_llm.speech = (
        '"A courier."\n[Insight — success] Her pause is rehearsed.\n[failure] Calm.'
    )
    _say(use_cases, talk, "How do you know?")

    (listed,) = use_cases.list_conversations.execute(
        campaign_id="ashfall", character_id=vespera
    )
    assert listed.checks == 1
    assert listed.last_line == '"A courier."'


def test_a_talk_needs_a_character_of_the_campaign(use_cases: UseCases) -> None:
    other = _vespera(use_cases, "other")
    with pytest.raises(NotFound):
        _talk(use_cases, other)
    with pytest.raises(NotFound):
        _talk(use_cases, 999)


def test_no_npc_has_read_a_written_adventure(
    use_cases: UseCases, fake_llm: FakeLLM, document_repo: InMemoryDocumentRepo
) -> None:
    index_document(
        document_repo,
        "ashfall",
        "adventure-7-the-crypt-job.md",
        "Vespera means to betray the party at the crypt.",
    )
    talk = _talk(use_cases, _vespera(use_cases))

    events = _say(use_cases, talk, "Tell me about the crypt job.")

    assert "betray" not in fake_llm.talks[0][-1]["content"]
    assert events[1].result == "Knows: record · 0 passages"


def test_a_talk_reply_the_provider_filtered_says_so(
    use_cases: UseCases, fake_llm: FakeLLM, monkeypatch: pytest.MonkeyPatch
) -> None:
    def stopped(self, **_):
        yield "“The rite begins at—”"
        yield Usage("fake", 10, 5, 0.0, finish_reason="content_filter")

    monkeypatch.setattr(fake_llm.__class__, "speak", stopped)
    talk = _talk(use_cases, _vespera(use_cases))

    events = _say(use_cases, talk, "Tell us about the rite.")

    assert isinstance(events[-2], TurnFiltered)
    _, reply = use_cases.list_messages.execute(
        campaign_id="ashfall", conversation_id=talk
    )
    assert reply.filtered is True
    assert reply.truncated is False
