"""The in-character profile (ADR-0051): stable rules, data only in the last message."""

import hashlib
from datetime import UTC, datetime

import pytest
from app.adapters.llm.prompts import in_character, talk_profile
from app.domain.assistant import Message, Mode, Role
from app.ports.llm import Speaker
from app.ports.search import Hit

NOW = datetime(2026, 12, 29, tzinfo=UTC)
VESPERA = Speaker(
    name="Vespera",
    record=(("Name", "Vespera"), ("Voice", "Slow, with a fan."), ("Bio", None)),
    connections=("Malrec (enemy)",),
    system="D&D 2024",
)


def _message(id: int, role: Role, content: str) -> Message:
    return Message(id, 1, role, content, NOW, Mode.RESEARCH)


def _hit(content: str) -> Hit:
    return Hit(1, 1, "notes.md", 1, "Greywater", content, 1.0)


def test_the_version_is_the_hash_of_the_rules_and_the_format() -> None:
    text = f"{in_character.SYSTEM}\n{in_character.FORMAT}"
    assert in_character.VERSION == hashlib.sha256(text.encode()).hexdigest()[:12]
    assert talk_profile().prompt_id == "in_character"
    assert talk_profile().version == in_character.VERSION
    assert in_character.VERSION == "c7284f115715"


def test_the_rules_keep_rolls_with_the_table() -> None:
    assert "Never decide a roll" in in_character.SYSTEM
    assert '"[Skill — success]"' in in_character.SYSTEM
    assert "named in English" in in_character.SYSTEM
    assert "Add a DC only when" in in_character.SYSTEM


def test_data_goes_only_in_the_last_user_message() -> None:
    history = [
        _message(1, Role.USER, "Hello."),
        _message(2, Role.ASSISTANT, '"Evening."'),
        _message(3, Role.USER, "Who is Malrec?"),
    ]
    messages = in_character.compose(VESPERA, history, [_hit("Malrec owes her.")])

    assert [m["role"] for m in messages] == ["system", "user", "assistant", "user"]
    assert messages[0]["content"] == in_character.SYSTEM
    latest = messages[-1]["content"]
    assert latest.startswith("Who is Malrec?\n\nThe character you play (data):")
    assert "Voice: Slow, with a fan." in latest
    assert "Bio:" not in latest
    assert "Connections: Malrec (enemy)" in latest
    assert "Malrec owes her." in latest
    assert "Secret" not in latest
    assert all("Malrec owes her." not in m["content"] for m in messages[:-1])


def test_a_secret_is_given_only_when_present() -> None:
    speaker = Speaker(name="V", record=(("Name", "V"),), secret="Sold the map.")
    (_, latest) = in_character.compose(speaker, [_message(1, Role.USER, "Hi")], [])
    assert "Secret, known only to you: Sold the map." in latest["content"]
    assert "(none)" in latest["content"]


def test_history_must_end_with_the_gm() -> None:
    with pytest.raises(ValueError):
        in_character.compose(VESPERA, [_message(1, Role.ASSISTANT, "x")], [])
