import dataclasses

import pytest
from app.adapters.persistence.sqlalchemy.repositories import (
    SqlAdventureRepo,
    SqlCharacterRepo,
    SqlFactionRepo,
    SqlRegionRepo,
)
from app.domain.adventures import (
    Adventure,
    AdventureStatus,
    Hook,
    HookKind,
    Involved,
    Scene,
)
from app.domain.cast import Character, Faction, Relationship
from app.domain.regions import Region
from app.domain.relationships import End, EndType
from app.domain.shared import NotFound
from app.ports.repositories import AdventureRepo


def _add(repo: AdventureRepo, campaign_id: str = "ashfall", **fields) -> Adventure:
    return repo.add(
        Adventure(
            id=repo.next_adventure_id(),
            campaign_id=campaign_id,
            **{"title": "The Salt-Wake Bargain"} | fields,
        )
    )


def test_an_adventure_round_trips_with_its_lists_in_order(
    adventure_repo: AdventureRepo,
) -> None:
    saved = _add(
        adventure_repo,
        status=AdventureStatus.RUNNING,
        premise="The harbour is running dry.",
        background="Maerwyn sold the tide.",
        timeline="On night three the harbour empties.",
        endings=("The charm comes home", "The harbour runs dry"),
        level_range="4 to 6",
        notes="Mine alone.",
        hooks=(
            Hook("The guild asks quietly", 0, HookKind.SOCIAL, "Duty", True),
            Hook("The sea bares a wreck", 0, HookKind.EXPLORATION),
        ),
        scenes=(
            Scene("The quay", purpose="Hook", read_aloud="Salt.", gm_notes="Lies."),
            Scene("The wreck", summary="They dig.", is_optional=True),
        ),
    )
    assert [h.text for h in saved.hooks] == [
        "The guild asks quietly",
        "The sea bares a wreck",
    ]
    assert all(item.id for item in (*saved.hooks, *saved.scenes))
    assert adventure_repo.get("ashfall", saved.id) == saved


def test_scenes_are_reordered_added_and_removed_and_keep_their_ids(
    adventure_repo: AdventureRepo,
) -> None:
    saved = _add(adventure_repo, scenes=(Scene("A"), Scene("B"), Scene("C")))
    a, b, c = saved.scenes
    after = adventure_repo.update(
        dataclasses.replace(
            saved, scenes=(c, Scene("New"), dataclasses.replace(a, title="A2"))
        )
    )
    assert [s.title for s in after.scenes] == ["C", "New", "A2"]
    assert (after.scenes[0].id, after.scenes[2].id) == (c.id, a.id)
    assert after.scenes[1].id not in (0, a.id, b.id, c.id)
    assert adventure_repo.get("ashfall", saved.id) == after


def test_another_campaign_cannot_read_change_or_remove(
    adventure_repo: AdventureRepo,
) -> None:
    saved = _add(adventure_repo)
    assert adventure_repo.get("other", saved.id) is None
    assert adventure_repo.list("other") == []
    assert adventure_repo.remove("other", saved.id) is None
    with pytest.raises(NotFound):
        adventure_repo.update(dataclasses.replace(saved, campaign_id="other"))
    assert adventure_repo.get("ashfall", saved.id) == saved


def test_the_newest_is_first_and_a_removed_one_is_gone(
    adventure_repo: AdventureRepo,
) -> None:
    first = _add(adventure_repo, title="First", scenes=(Scene("A"),))
    second = _add(adventure_repo, title="Second")
    assert adventure_repo.list("ashfall") == [second, first]
    assert adventure_repo.remove("ashfall", first.id) == first
    assert adventure_repo.list("ashfall") == [second]


def test_a_deleted_record_leaves_only_its_own_campaigns_adventures(sessions) -> None:
    repo = SqlAdventureRepo(sessions)
    neutral = Relationship.NEUTRAL
    SqlCharacterRepo(sessions).add(
        Character(71, "ashfall", "Mae", is_player=False, relationship=neutral)
    )
    SqlFactionRepo(sessions).add(Faction(72, "ashfall", "Guild", neutral))
    SqlRegionRepo(sessions).add(Region(id=73, campaign_id="ashfall", name="Quay"))
    saved = _add(
        repo,
        region_id=73,
        scenes=(Scene("A", region_id=73),),
        characters=(Involved(71, "the client"),),
        factions=(Involved(72),),
    )
    ends = (
        End(EndType.CHARACTER, 71),
        End(EndType.FACTION, 72),
        End(EndType.REGION, 73),
    )
    for end in ends:
        repo.remove_end("other", end)
    assert repo.get("ashfall", saved.id) == saved
    for end in ends:
        repo.remove_end("ashfall", end)
    assert repo.get("ashfall", saved.id) == dataclasses.replace(
        saved,
        region_id=None,
        scenes=(dataclasses.replace(saved.scenes[0], region_id=None),),
        characters=(),
        factions=(),
    )
