import threading

import pytest
from app.application.crucible import use_cases
from app.application.crucible.use_cases import ForecastDraft
from app.domain.combat import Posture
from app.domain.combat.packs import DND_2024
from app.domain.shared import RateLimited

PARTY = {
    "key": "bram",
    "name": "Bram",
    "side": "party",
    "ac": 18,
    "hp": 44,
    "is_pc": True,
    "attacks": [{"name": "Sword", "to_hit": 7, "damage": "1d8+4"}],
}
FOE = {
    "key": "goblin",
    "name": "Goblin",
    "side": "foes",
    "ac": 15,
    "hp": 10,
    "attacks": [{"name": "Scimitar", "to_hit": 4, "damage": "1d6+2"}],
}


def test_one_forecast_at_a_time_per_gm(monkeypatch: pytest.MonkeyPatch) -> None:
    started, release = threading.Event(), threading.Event()
    real_run = use_cases.run

    def slow_run(*args, **kwargs):
        started.set()
        release.wait(5)
        return real_run(*args, **kwargs)

    monkeypatch.setattr(use_cases, "run", slow_run)
    draft = {
        "combatants": [PARTY, FOE],
        "posture": Posture.STEADY,
        "seed": 7,
        "pack": DND_2024,
    }
    first = threading.Thread(
        target=lambda: ForecastDraft().execute(**draft, owner_id="gm")
    )
    first.start()
    assert started.wait(5)
    with pytest.raises(RateLimited):
        ForecastDraft().execute(**draft, owner_id="gm")
    release.set()
    first.join()
    # Another GM is never held up, and the first GM can run again once it ends.
    monkeypatch.setattr(use_cases, "run", real_run)
    assert ForecastDraft().execute(**draft, owner_id="other").fights == 1000
    assert ForecastDraft().execute(**draft, owner_id="gm").fights == 1000
