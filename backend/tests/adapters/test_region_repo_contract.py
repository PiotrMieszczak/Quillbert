import dataclasses

import pytest
from app.domain.regions import Region, RegionKind
from app.domain.shared import NotFound
from app.ports.repositories import RegionRepo


def _add(repo: RegionRepo, campaign_id: str = "ashfall", **fields) -> Region:
    region = Region(
        id=repo.next_region_id(),
        campaign_id=campaign_id,
        **{"name": "Ashfall Vale"} | fields,
    )
    repo.add(region)
    return region


def test_a_region_round_trips_every_field(region_repo: RegionRepo) -> None:
    vale = _add(region_repo, kind=RegionKind.REALM)
    region = _add(
        region_repo,
        name="Temple of the Ember",
        kind=RegionKind.BUILDING,
        parent_region_id=vale.id,
        is_notable=True,
        summary="A soot-black temple.",
        description="Bells ring at dusk.",
        read_aloud="The doors are warm to the touch.",
        notes="The vestry key is a copy.",
        tags=("temple", "ember"),
    )
    assert region_repo.get("ashfall", region.id) == region


def test_another_campaign_cannot_read_change_or_remove(
    region_repo: RegionRepo,
) -> None:
    region = _add(region_repo)
    assert region_repo.get("other", region.id) is None
    assert region_repo.remove("other", region.id) is None
    with pytest.raises(NotFound):
        region_repo.update(dataclasses.replace(region, campaign_id="other"))
    assert region_repo.get("ashfall", region.id) == region


def test_list_is_in_creation_order(region_repo: RegionRepo) -> None:
    first = _add(region_repo, name="Zeta")
    second = _add(region_repo, name="Alpha")
    _add(region_repo, "other", name="Theirs")
    assert [r.id for r in region_repo.list("ashfall")] == [first.id, second.id]


def test_removing_a_region_moves_the_places_inside_up(
    region_repo: RegionRepo,
) -> None:
    top = _add(region_repo, name="Top")
    middle = _add(region_repo, name="Middle", parent_region_id=top.id)
    leaf = _add(region_repo, name="Leaf", parent_region_id=middle.id)
    assert region_repo.remove("ashfall", middle.id) == middle
    assert region_repo.get("ashfall", leaf.id).parent_region_id == top.id
    region_repo.remove("ashfall", top.id)
    assert region_repo.get("ashfall", leaf.id).parent_region_id is None


def test_update_persists(region_repo: RegionRepo) -> None:
    region = _add(region_repo, summary="Old")
    changed = dataclasses.replace(region, is_notable=True, summary=None, tags=("x",))
    region_repo.update(changed)
    assert region_repo.get("ashfall", region.id) == changed
