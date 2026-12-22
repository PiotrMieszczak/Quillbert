"""Crucible use cases (#259, ADR-0038, ADR-0039). Encounters are saved by the GM;
forecasts and replays are computed on request and never stored or indexed."""

import random
import time
from typing import Any

from app.domain.combat import (
    ENGINE_VERSION,
    Encounter,
    Fight,
    Forecast,
    Posture,
    clean_encounter,
    fight_seed,
    run,
    setup_from,
    simulate,
)
from app.domain.shared import NotFound, ValidationFailed
from app.ports.repositories import EncounterRepo

EDITABLE = {"name", "posture", "combatants"}
# ADR-0039: a forecast that runs past this stops and counts the fights it ran.
TIME_CAP_S = 5.0
MAX_SEED = 2**31 - 1


def new_seed() -> int:
    return random.SystemRandom().randint(1, MAX_SEED)


def _forecast(
    combatants: list[dict[str, Any]], posture: Posture, seed: int
) -> Forecast:
    setup = setup_from(combatants, posture)
    deadline = time.monotonic() + TIME_CAP_S
    return run(setup, seed, stop=lambda: time.monotonic() > deadline)


def _replay(
    combatants: list[dict[str, Any]], posture: Posture, seed: int, index: int | None
) -> Fight:
    setup = setup_from(combatants, posture)
    return simulate(setup, fight_seed(seed, index) if index is not None else seed)


class CreateEncounter:
    def __init__(self, repo: EncounterRepo) -> None:
        self._repo = repo

    def execute(
        self,
        *,
        campaign_id: str,
        name: str,
        posture: Posture = Posture.STEADY,
        combatants: list[dict[str, Any]] | None = None,
        base_seed: int | None = None,
    ) -> Encounter:
        encounter = clean_encounter(
            Encounter(
                id=0,
                campaign_id=campaign_id,
                name=name,
                posture=posture,
                base_seed=base_seed or new_seed(),
                combatants=list(combatants or []),
            )
        )
        encounter.id = self._repo.next_encounter_id()
        self._repo.add(encounter)
        return encounter


class ListEncounters:
    def __init__(self, repo: EncounterRepo) -> None:
        self._repo = repo

    def execute(self, *, campaign_id: str) -> list[Encounter]:
        return self._repo.list(campaign_id)


class GetEncounter:
    def __init__(self, repo: EncounterRepo) -> None:
        self._repo = repo

    def execute(self, *, campaign_id: str, encounter_id: int) -> Encounter:
        encounter = self._repo.get(campaign_id, encounter_id)
        if encounter is None:
            raise NotFound("encounter not found")
        return encounter


class UpdateEncounter:
    """Changes only what is given. A changed side or posture keeps the base seed, so
    the GM compares like with like; the engine version moves to the current one."""

    def __init__(self, repo: EncounterRepo) -> None:
        self._repo = repo

    def execute(
        self, *, campaign_id: str, encounter_id: int, changes: dict[str, Any]
    ) -> Encounter:
        unknown = changes.keys() - EDITABLE
        if unknown:
            raise ValidationFailed(f"cannot change {', '.join(sorted(unknown))}")
        if any(changes.get(k) is None for k in changes):
            raise ValidationFailed("name, posture and combatants cannot be cleared")
        encounter = GetEncounter(self._repo).execute(
            campaign_id=campaign_id, encounter_id=encounter_id
        )
        for key, value in changes.items():
            setattr(encounter, key, value)
        encounter.engine_version = ENGINE_VERSION
        self._repo.update(clean_encounter(encounter))
        return encounter


class DeleteEncounter:
    def __init__(self, repo: EncounterRepo) -> None:
        self._repo = repo

    def execute(self, *, campaign_id: str, encounter_id: int) -> None:
        if not self._repo.remove(campaign_id, encounter_id):
            raise NotFound("encounter not found")


class ForecastEncounter:
    """Recomputes a saved encounter's forecast from its seed (ADR-0038 decision 4)."""

    def __init__(self, repo: EncounterRepo) -> None:
        self._repo = repo

    def execute(
        self, *, campaign_id: str, encounter_id: int
    ) -> tuple[Encounter, Forecast]:
        encounter = GetEncounter(self._repo).execute(
            campaign_id=campaign_id, encounter_id=encounter_id
        )
        return encounter, _forecast(
            encounter.combatants, encounter.posture, encounter.base_seed
        )


class ReplayEncounterFight:
    def __init__(self, repo: EncounterRepo) -> None:
        self._repo = repo

    def execute(self, *, campaign_id: str, encounter_id: int, index: int) -> Fight:
        encounter = GetEncounter(self._repo).execute(
            campaign_id=campaign_id, encounter_id=encounter_id
        )
        return _replay(
            encounter.combatants, encounter.posture, encounter.base_seed, index
        )


class ForecastDraft:
    """An unsaved encounter, as Quillbert or the GM has it on screen. Nothing is
    stored (BND-007)."""

    def execute(
        self, *, combatants: list[dict[str, Any]], posture: Posture, seed: int
    ) -> Forecast:
        return _forecast(combatants, posture, seed)


class ReplayDraftFight:
    def execute(
        self,
        *,
        combatants: list[dict[str, Any]],
        posture: Posture,
        seed: int,
        index: int,
    ) -> Fight:
        return _replay(combatants, posture, seed, index)
