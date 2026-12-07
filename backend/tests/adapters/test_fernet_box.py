import pytest
from app.adapters.secrets import FernetBox
from cryptography.fernet import Fernet


def test_a_secret_round_trips_and_is_not_stored_in_the_clear() -> None:
    box = FernetBox(Fernet.generate_key().decode())
    sealed = box.seal("bearer-123")
    assert "bearer-123" not in sealed
    assert box.open(sealed) == "bearer-123"


def test_another_key_cannot_open_it() -> None:
    sealed = FernetBox(Fernet.generate_key().decode()).seal("bearer-123")
    with pytest.raises(ValueError):
        FernetBox(Fernet.generate_key().decode()).open(sealed)


def test_a_malformed_key_fails_at_start_up() -> None:
    with pytest.raises(ValueError):
        FernetBox("not-a-key")
