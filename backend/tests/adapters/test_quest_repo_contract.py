import dataclasses

import pytest
from app.domain.quests import Quest, QuestStatus
from app.domain.shared import NotFound
from app.ports.repositories import QuestRepo


def _add(repo: QuestRepo, campaign_id: str = "ashfall", **fields) -> Quest:
    quest = Quest(
        id=repo.next_quest_id(),
        campaign_id=campaign_id,
        **{"title": "The Ledger of Ash"} | fields,
    )
    repo.add(quest)
    return quest


def test_a_quest_round_trips_every_field(quest_repo: QuestRepo) -> None:
    parent = _add(quest_repo)
    quest = _add(
        quest_repo,
        title="Bribe the archivist",
        status=QuestStatus.IN_PROGRESS,
        parent_quest_id=parent.id,
        summary="Get the key copies.",
        description="The archivist keeps copies of every temple key.",
        reward="A copy of the vestry key",
        notes="The archivist is the thief.",
        steps_done=1,
        steps_total=3,
    )
    assert quest_repo.get("ashfall", quest.id) == quest


def test_another_campaign_cannot_read_change_or_remove(quest_repo: QuestRepo) -> None:
    quest = _add(quest_repo)
    assert quest_repo.get("other", quest.id) is None
    assert quest_repo.remove("other", quest.id) is None
    with pytest.raises(NotFound):
        quest_repo.update(dataclasses.replace(quest, campaign_id="other"))
    assert quest_repo.get("ashfall", quest.id) == quest


def test_list_is_in_creation_order_and_filters_by_status(quest_repo: QuestRepo) -> None:
    first = _add(quest_repo, title="Zeta", status=QuestStatus.IN_PROGRESS)
    second = _add(quest_repo, title="Alpha")
    _add(quest_repo, "other", title="Theirs")
    assert [q.id for q in quest_repo.list("ashfall")] == [first.id, second.id]
    assert quest_repo.list("ashfall", QuestStatus.IN_PROGRESS) == [first]
    assert quest_repo.list("ashfall", QuestStatus.FAILED) == []


def test_removing_a_parent_moves_its_subquests_up(quest_repo: QuestRepo) -> None:
    top = _add(quest_repo, title="Top")
    middle = _add(quest_repo, title="Middle", parent_quest_id=top.id)
    leaf = _add(quest_repo, title="Leaf", parent_quest_id=middle.id)
    assert quest_repo.remove("ashfall", middle.id) == middle
    assert quest_repo.get("ashfall", leaf.id).parent_quest_id == top.id
    quest_repo.remove("ashfall", top.id)
    assert quest_repo.get("ashfall", leaf.id).parent_quest_id is None


def test_update_persists(quest_repo: QuestRepo) -> None:
    quest = _add(quest_repo, steps_total=4)
    changed = dataclasses.replace(
        quest, status=QuestStatus.COMPLETED, steps_done=4, summary=None
    )
    quest_repo.update(changed)
    assert quest_repo.get("ashfall", quest.id) == changed
