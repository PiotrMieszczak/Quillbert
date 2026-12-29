"""Crucible use cases (#259, ADR-0038, ADR-0039). Encounters are saved by the GM;
forecasts and replays are computed on request and never stored or indexed."""

import random
import threading
import time
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

from app.domain.combat import (
    ENGINE_VERSION,
    Encounter,
    Fight,
    Forecast,
    Pack,
    Posture,
    clean_encounter,
    fight_seed,
    run,
    setup_from,
)
from app.domain.shared import NotFound, RateLimited, ValidationFailed
from app.ports.repositories import EncounterRepo

EDITABLE = {"name", "posture", "combatants"}
# ADR-0039: a forecast that runs past this stops and counts the fights it ran.
TIME_CAP_S = 5.0
MAX_SEED = 2**31 - 1


def new_seed() -> int:
    return random.SystemRandom().randint(1, MAX_SEED)


# ADR-0039 decision 2: one forecast at a time per GM, so a second tab or a chat tool
# cannot hold a second worker thread. Per process; the app runs as one.
_running: set[str] = set()
_guard = threading.Lock()


@contextmanager
def _one_at_a_time(owner_id: str) -> Iterator[None]:
    with _guard:
        if owner_id in _running:
            raise RateLimited("A forecast is already running. Try again when it ends.")
        _running.add(owner_id)
    try:
        yield
    finally:
        with _guard:
            _running.discard(owner_id)


def _forecast(
    combatants: list[dict[str, Any]],
    posture: Posture,
    seed: int,
    owner_id: str,
    pack: Pack,
) -> Forecast:
    setup = setup_from(combatants, posture, pack)
    pack.check(setup)
    with _one_at_a_time(owner_id):
        deadline = time.monotonic() + TIME_CAP_S
        return run(setup, seed, stop=lambda: time.monotonic() > deadline, pack=pack)


def _replay(
    combatants: list[dict[str, Any]],
    posture: Posture,
    seed: int,
    index: int,
    pack: Pack,
) -> Fight:
    setup = setup_from(combatants, posture, pack)
    pack.check(setup)
    return pack.simulate(setup, fight_seed(seed, index))


class CreateEncounter:
    def __init__(self, repo: EncounterRepo) -> None:
        self._repo = repo

    def execute(
        self,
        *,
        campaign_id: str,
        pack: Pack,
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
            ),
            pack,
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
        self,
        *,
        campaign_id: str,
        encounter_id: int,
        changes: dict[str, Any],
        pack: Pack,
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
        self._repo.update(clean_encounter(encounter, pack))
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
        self, *, campaign_id: str, encounter_id: int, owner_id: str, pack: Pack
    ) -> tuple[Encounter, Forecast]:
        encounter = GetEncounter(self._repo).execute(
            campaign_id=campaign_id, encounter_id=encounter_id
        )
        return encounter, _forecast(
            encounter.combatants, encounter.posture, encounter.base_seed, owner_id, pack
        )


class ReplayEncounterFight:
    def __init__(self, repo: EncounterRepo) -> None:
        self._repo = repo

    def execute(
        self, *, campaign_id: str, encounter_id: int, index: int, pack: Pack
    ) -> Fight:
        encounter = GetEncounter(self._repo).execute(
            campaign_id=campaign_id, encounter_id=encounter_id
        )
        return _replay(
            encounter.combatants, encounter.posture, encounter.base_seed, index, pack
        )


class ForecastDraft:
    """An unsaved encounter, as Quillbert or the GM has it on screen. Nothing is
    stored (BND-007)."""

    def execute(
        self,
        *,
        combatants: list[dict[str, Any]],
        posture: Posture,
        seed: int,
        owner_id: str,
        pack: Pack,
    ) -> Forecast:
        return _forecast(combatants, posture, seed, owner_id, pack)


class ReplayDraftFight:
    def execute(
        self,
        *,
        combatants: list[dict[str, Any]],
        posture: Posture,
        seed: int,
        index: int,
        pack: Pack,
    ) -> Fight:
        return _replay(combatants, posture, seed, index, pack)
