import pytest
from app.domain.profiles import (
    default_display_name,
    display_name,
    style_guide,
    table_name,
)
from app.domain.shared import ValidationFailed


def test_a_new_profile_is_named_from_the_email() -> None:
    assert default_display_name("mira.vell@example.com") == "mira.vell"
    assert default_display_name(None) == "Game Master"
    assert default_display_name("@example.com") == "Game Master"
    assert len(default_display_name("x" * 100 + "@example.com")) == 60


def test_display_name_is_trimmed_and_bounded() -> None:
    assert display_name("  Mira  ") == "Mira"
    with pytest.raises(ValidationFailed):
        display_name("   ")
    with pytest.raises(ValidationFailed):
        display_name("x" * 61)


def test_an_empty_table_name_means_none() -> None:
    assert table_name("  ") is None
    assert table_name(None) is None
    assert table_name(" Ashfall ") == "Ashfall"
    with pytest.raises(ValidationFailed):
        table_name("x" * 81)


def test_an_empty_style_guide_means_none_and_it_is_bounded() -> None:
    assert style_guide("  \n ") is None
    assert style_guide(" Grim. ") == "Grim."
    with pytest.raises(ValidationFailed):
        style_guide("x" * 4_001)
