import dataclasses

import pytest
from app.domain.maps import Map, Marker, TargetType
from app.domain.shared import NotFound
from app.ports.repositories import MapRepo


def _map(repo: MapRepo, campaign_id: str = "ashfall", name: str = "Vale") -> Map:
    a_map = Map(id=repo.next_id(Map), campaign_id=campaign_id, name=name)
    repo.add(a_map)
    return a_map


def _marker(repo: MapRepo, a_map: Map, **fields) -> Marker:
    marker = Marker(
        id=repo.next_id(Marker),
        campaign_id=a_map.campaign_id,
        map_id=a_map.id,
        **{"x": 0.25, "y": 0.75, "title": "Salt Gate"} | fields,
    )
    repo.add(marker)
    return marker


def test_every_field_round_trips(map_repo: MapRepo) -> None:
    a_map = _map(map_repo)
    other = _map(map_repo, name="City")
    marker = _marker(
        map_repo,
        a_map,
        description="The east gate",
        notes="Trapped",
        icon="gate",
        color="#00ff00",
        tags=("town", "port"),
        target_type=TargetType.MAP,
        target_id=other.id,
    )
    assert map_repo.get(Map, "ashfall", a_map.id) == a_map
    assert map_repo.get(Marker, "ashfall", marker.id) == marker
    assert map_repo.list_markers("ashfall", a_map.id) == [marker]


def test_another_campaign_cannot_read_change_or_remove(map_repo: MapRepo) -> None:
    a_map = _map(map_repo)
    marker = _marker(map_repo, a_map)
    assert map_repo.get(Map, "other", a_map.id) is None
    assert map_repo.get(Marker, "other", marker.id) is None
    assert map_repo.remove(Map, "other", a_map.id) is None
    assert map_repo.list_markers("other", a_map.id) == []
    with pytest.raises(NotFound):
        map_repo.update(dataclasses.replace(marker, campaign_id="other", title="X"))
    assert map_repo.get(Marker, "ashfall", marker.id) == marker


def test_maps_list_by_name_ignoring_case_and_own_campaign_only(
    map_repo: MapRepo,
) -> None:
    for name in ("ash", "Zhent", "Ash"):
        _map(map_repo, name=name)
    _map(map_repo, "other", name="Aaa")
    assert [m.name for m in map_repo.list_maps("ashfall")] == ["ash", "Ash", "Zhent"]


def test_removing_a_map_removes_its_markers(map_repo: MapRepo) -> None:
    a_map, kept = _map(map_repo), _map(map_repo, name="Kept")
    marker = _marker(map_repo, a_map)
    survivor = _marker(map_repo, kept)
    assert map_repo.remove(Map, "ashfall", a_map.id) == a_map
    assert map_repo.get(Marker, "ashfall", marker.id) is None
    assert map_repo.list_markers("ashfall", kept.id) == [survivor]


def test_markers_list_for_one_map_or_the_whole_campaign(map_repo: MapRepo) -> None:
    vale, city, theirs = _map(map_repo), _map(map_repo), _map(map_repo, "other")
    first, second = _marker(map_repo, vale), _marker(map_repo, city)
    _marker(map_repo, theirs)
    assert map_repo.list_markers("ashfall", vale.id) == [first]
    assert map_repo.list_markers("ashfall") == [first, second]


def test_a_region_link_is_stored(map_repo: MapRepo) -> None:
    link = {"target_type": TargetType.REGION, "target_id": 7}
    marker = _marker(map_repo, _map(map_repo), **link)
    assert map_repo.get(Marker, "ashfall", marker.id) == marker


def test_tags_list_distinct_sorted_and_own_campaign_only(map_repo: MapRepo) -> None:
    a_map, theirs = _map(map_repo), _map(map_repo, "other")
    _marker(map_repo, a_map, tags=("town", "Port"))
    _marker(map_repo, _map(map_repo, name="City"), tags=("town", "inn"))
    _marker(map_repo, theirs, tags=("secret",))
    assert map_repo.list_tags("ashfall") == ["Port", "inn", "town"]
    assert map_repo.list_tags("nobody") == []


def test_clear_links_unlinks_only_that_target_in_that_campaign(
    map_repo: MapRepo,
) -> None:
    a_map, theirs = _map(map_repo), _map(map_repo, "other")
    link = {"target_type": TargetType.CHARACTER, "target_id": 7}
    hit = _marker(map_repo, a_map, **link)
    faction = _marker(map_repo, a_map, target_type=TargetType.FACTION, target_id=7)
    foreign = _marker(map_repo, theirs, **link)
    map_repo.clear_links("ashfall", TargetType.CHARACTER, 7)
    cleared = map_repo.get(Marker, "ashfall", hit.id)
    assert (cleared.target_type, cleared.target_id) == (None, None)
    assert map_repo.get(Marker, "ashfall", faction.id) == faction
    assert map_repo.get(Marker, "other", foreign.id) == foreign
