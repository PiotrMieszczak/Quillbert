import pytest
from app.config import Settings


@pytest.mark.parametrize(("raw", "expected"), [("", None), ("  ", None), ("0.3", 0.3)])
def test_a_blank_chat_temperature_is_unset(
    monkeypatch: pytest.MonkeyPatch, raw: str, expected: float | None
) -> None:
    monkeypatch.setenv("CHAT_TEMPERATURE", raw)
    assert Settings().chat_temperature == expected
