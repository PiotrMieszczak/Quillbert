import dataclasses

from app.domain.combat import Encounter, Posture
from app.ports.repositories import EncounterRepo

GOBLIN = {
    "key": "goblin",
    "name": "Goblin",
    "side": "foes",
    "count": 4,
    "ac": 15,
    "hp": 10,
    "attacks": [{"name": "Scimitar", "to_hit": 4, "damage": "1d6+2"}],
    "source": "idea",
}


def _add(repo: EncounterRepo, campaign_id: str = "ashfall", **fields) -> Encounter:
    encounter = Encounter(
        id=repo.next_encounter_id(),
        campaign_id=campaign_id,
        **{
            "name": "Goblin ambush",
            "posture": Posture.CONSERVE,
            "base_seed": 2**31 - 1,
            "engine_version": "0.1",
            "combatants": [GOBLIN],
        }
        | fields,
    )
    repo.add(encounter)
    return encounter


def test_an_encounter_round_trips_its_snapshot(encounter_repo: EncounterRepo) -> None:
    encounter = _add(encounter_repo)
    assert encounter_repo.get("ashfall", encounter.id) == encounter


def test_update_lists_it_first_and_another_campaign_cannot_reach_it(
    encounter_repo: EncounterRepo,
) -> None:
    first = _add(encounter_repo, name="First")
    second = _add(encounter_repo, name="Second")
    encounter_repo.update(dataclasses.replace(first, posture=Posture.BLAZE))
    assert [e.name for e in encounter_repo.list("ashfall")] == ["First", "Second"]
    assert encounter_repo.get("ashfall", first.id).posture is Posture.BLAZE
    assert encounter_repo.get("other", second.id) is None
    assert encounter_repo.remove("other", second.id) is False
    assert encounter_repo.remove("ashfall", second.id) is True
    assert encounter_repo.list("ashfall") == [
        dataclasses.replace(first, posture=Posture.BLAZE)
    ]
