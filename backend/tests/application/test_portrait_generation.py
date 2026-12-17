from datetime import UTC, datetime, timedelta

import pytest
from app.adapters.llm.fake import FakeLLM
from app.adapters.llm.fake_images import FakeImages
from app.adapters.llm.prompts import portrait
from app.adapters.persistence.memory.characters import InMemoryCharacterRepo
from app.adapters.persistence.memory.chunk_search import InMemoryChunkSearch
from app.adapters.persistence.memory.documents import InMemoryDocumentRepo
from app.application.cast import GeneratePortrait, ImageBudget, SuggestPortraitPrompt
from app.application.cast.portrait_generation import describe
from app.domain.cast import Character, PlayerProfile, Relationship
from app.domain.shared import RateLimited
from app.ports.images import GeneratedImage, ImageRefused, ImageUnavailable
from tests.conftest import index_document


class Clock:
    def __init__(self) -> None:
        self.at = datetime(2026, 12, 16, 10, tzinfo=UTC)

    def now(self) -> datetime:
        return self.at


class Priced(FakeImages):
    def __init__(self, cost: float) -> None:
        super().__init__()
        self.cost = cost

    def portrait(
        self, *, description: str, style: str, setting: str | None = None
    ) -> GeneratedImage:
        image = super().portrait(description=description, style=style)
        return GeneratedImage(image.data, image.media_type, image.model, self.cost)


def _setup(images=None, *, per_user: int = 2, daily_usd: float = 5.0):
    repo = InMemoryCharacterRepo()
    character = Character(
        id=1,
        campaign_id="c1",
        name="Ansel",
        is_player=False,
        relationship=Relationship.NEUTRAL,
    )
    repo.add(character)
    clock = Clock()
    budget = ImageBudget(clock, per_user=per_user, daily_usd=daily_usd)
    use_case = GeneratePortrait(images or FakeImages(), repo, budget)

    def run(user: str = "gm", description: str = "An abbess"):
        return use_case.execute(
            user_id=user,
            campaign_id="c1",
            character_id=character.id,
            description=description,
            style="painterly",
        )

    return run, clock


def test_a_user_gets_a_daily_quota_that_resets_the_next_day() -> None:
    run, clock = _setup(per_user=2)
    run()
    run()
    with pytest.raises(RateLimited):
        run()
    run(user="other")
    clock.at += timedelta(days=1)
    run()


def test_a_refused_image_does_not_count() -> None:
    run, _ = _setup(per_user=1)
    with pytest.raises(ImageRefused):
        run(description="REFUSE")
    run()


def test_the_daily_spend_cap_pauses_everyone() -> None:
    run, clock = _setup(Priced(0.04), per_user=100, daily_usd=0.1)
    run()
    run(user="b")
    run(user="c")
    with pytest.raises(RateLimited):
        run(user="d")
    clock.at += timedelta(days=1)
    run(user="d")


def test_describe_uses_saved_fields_and_never_notes() -> None:
    character = Character(
        id=1,
        campaign_id="c1",
        name="Tamsin",
        is_player=True,
        relationship=Relationship.NEUTRAL,
        role="Scout",
        tags=("Quiet", "Archer"),
        notes="Owes the guild",
        bio="Grew up " + "in the marsh " * 60,
        player_profile=PlayerProfile(race="Elf", character_class="Ranger"),
    )
    text = describe(character)
    assert text.startswith("Tamsin, Scout. Elf Ranger. Quiet, Archer. Grew up")
    assert "guild" not in text
    assert len(text) < 450


class NotAnImage(FakeImages):
    def portrait(
        self, *, description: str, style: str, setting: str | None = None
    ) -> GeneratedImage:
        return GeneratedImage(b"<svg/>", "image/svg+xml", self.model, 0.03)


def test_bytes_that_are_not_an_image_do_not_cost_a_slot() -> None:
    run, _ = _setup(NotAnImage(), per_user=1)
    with pytest.raises(ImageUnavailable):
        run()
    with pytest.raises(ImageUnavailable):
        run()


def test_the_look_is_written_from_the_species_passages_not_the_story() -> None:
    documents = InMemoryDocumentRepo()
    index_document(
        documents, "c1", "core.pdf", "Aslan appearance: tall, maned, lion-like."
    )
    index_document(documents, "c1", "notes.md", "The fleet sails at dawn.")
    repo = InMemoryCharacterRepo()
    repo.add(
        Character(
            id=1,
            campaign_id="c1",
            name="Eihei",
            is_player=False,
            relationship=Relationship.ENEMY,
            role="Wódz ihatei",
            species="Aslan",
            bio="Wybrał Drinax jako cel.",
            notes="Secret: works for Fyukh.",
        )
    )
    llm = FakeLLM()
    suggest = SuggestPortraitPrompt(repo, llm, InMemoryChunkSearch(documents), None)

    prompt = suggest.execute(campaign_id="c1", character_id=1, setting="Traveller 2e")

    ((given, setting, passages),) = llm.looks
    assert setting == "Traveller 2e"
    assert "Species: Aslan" in given
    assert "Fyukh" not in given
    assert passages == ("Aslan appearance: tall, maned, lion-like.",)
    assert "lion-like" in prompt.description


def test_without_a_model_the_appearance_stands_in() -> None:
    repo = InMemoryCharacterRepo()
    repo.add(
        Character(
            id=1,
            campaign_id="c1",
            name="Eihei",
            is_player=False,
            relationship=Relationship.ENEMY,
            appearance="Golden mane, scarred muzzle.",
        )
    )
    prompt = SuggestPortraitPrompt(repo).execute(campaign_id="c1", character_id=1)
    assert prompt.description == "Golden mane, scarred muzzle."


def test_the_image_prompt_names_the_game_and_no_style_says_fantasy() -> None:
    frame = portrait.compose("A tall Aslan.", "painterly", "Traveller 2e")
    assert "from Traveller 2e, in that game's setting and genre" in frame
    assert not any("fantasy" in line.lower() for line in portrait.STYLES.values())
