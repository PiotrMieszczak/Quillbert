import dataclasses

import pytest
from app.domain.cast import Relationship
from app.domain.relationships import Edge, End, EndType, Spot, clean_edge
from app.domain.shared import Conflict, NotFound
from app.ports.repositories import EdgeRepo

VESPERA = End(EndType.CHARACTER, 1)
MALREC = End(EndType.CHARACTER, 2)
COURT = End(EndType.FACTION, 1)
QUEST = End(EndType.QUEST, 1)
CRYPT = End(EndType.REGION, 1)


def _add(
    repo: EdgeRepo, source: End, target: End, campaign_id: str = "ashfall", **fields
) -> Edge:
    edge = clean_edge(Edge(repo.next_edge_id(), campaign_id, source, target, **fields))
    repo.add(edge)
    return edge


def test_an_edge_round_trips_every_field(edge_repo: EdgeRepo) -> None:
    edge = _add(
        edge_repo, VESPERA, MALREC, kind=Relationship.ENEMY, label="owes her 200 gold"
    )
    assert edge_repo.get("ashfall", edge.id) == edge
    changed = dataclasses.replace(edge, kind=Relationship.FAMILY, label=None)
    edge_repo.update(changed)
    assert edge_repo.get("ashfall", edge.id) == changed


@pytest.mark.parametrize("other", [MALREC, COURT, QUEST, CRYPT])
def test_a_pair_is_stored_once_whichever_way_round(
    edge_repo: EdgeRepo, other: End
) -> None:
    edge = _add(edge_repo, VESPERA, other)
    for source, target in ((VESPERA, other), (other, VESPERA)):
        with pytest.raises(Conflict):
            _add(edge_repo, source, target)
    assert edge_repo.list("ashfall") == [edge]
    # The same ids in another campaign are another pair.
    _add(edge_repo, VESPERA, other, "other")


def test_another_campaign_cannot_read_change_or_remove(edge_repo: EdgeRepo) -> None:
    edge = _add(edge_repo, VESPERA, MALREC)
    assert edge_repo.get("other", edge.id) is None
    assert edge_repo.remove("other", edge.id) is None
    with pytest.raises(NotFound):
        edge_repo.update(dataclasses.replace(edge, campaign_id="other"))
    edge_repo.remove_end("other", VESPERA)
    assert edge_repo.list("other") == []
    assert edge_repo.list("ashfall") == [edge]


def test_removing_an_end_takes_only_its_edges(edge_repo: EdgeRepo) -> None:
    _add(edge_repo, VESPERA, MALREC)
    _add(edge_repo, COURT, VESPERA)
    kept = _add(edge_repo, MALREC, COURT)
    # A faction with the same number is not the character.
    edge_repo.remove_end("ashfall", VESPERA)
    assert edge_repo.list("ashfall") == [kept]
    assert edge_repo.remove("ashfall", kept.id) == kept
    assert edge_repo.list("ashfall") == []


def test_spots_are_set_per_campaign_and_go_with_the_record(
    edge_repo: EdgeRepo,
) -> None:
    edge_repo.arrange("ashfall", {VESPERA: Spot(1.5, -2), COURT: Spot(3, 4)})
    edge_repo.arrange("other", {VESPERA: Spot(9, 9)})
    edge_repo.arrange("ashfall", {VESPERA: Spot(5, 6)})
    edge_repo.arrange("ashfall", {})
    assert edge_repo.spots("ashfall") == {VESPERA: Spot(5, 6), COURT: Spot(3, 4)}
    # A faction with the same number is not the character.
    edge_repo.remove_end("ashfall", VESPERA)
    assert edge_repo.spots("ashfall") == {COURT: Spot(3, 4)}
    assert edge_repo.spots("other") == {VESPERA: Spot(9, 9)}
