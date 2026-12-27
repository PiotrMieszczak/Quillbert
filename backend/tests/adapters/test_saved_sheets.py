from app.adapters.persistence.memory.sheets import InMemorySheetRepo


def test_the_local_app_ships_the_saved_sheets() -> None:
    repo = InMemorySheetRepo.with_saved_sheets()

    dnd = repo.get("dnd-2024")
    traveller = repo.get("traveller-2e")

    assert dnd is not None and dnd.sections[0].key == "abilities"
    assert traveller is not None and traveller.sections[0].key == "characteristics"
    assert repo.get("dnd-2014") is None


def test_a_plain_repo_starts_empty() -> None:
    assert InMemorySheetRepo().get("dnd-2024") is None
