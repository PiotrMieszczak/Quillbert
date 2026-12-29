"""1,000 fights from one base seed, summed into odds (#259). The forecast is not stored:
the encounter keeps its seed and the engine version, and the numbers are recomputed
identically (ADR-0038)."""

import math
from collections.abc import Callable
from dataclasses import dataclass

from app.domain.combat.dice import fight_seed
from app.domain.combat.loop import ENGINE_VERSION, Fight, Outcome
from app.domain.combat.model import Setup
from app.domain.combat.packs import DND_2024, Pack

FIGHTS = 1000
_SEVERITY = {
    Outcome.CLEAN: 0,
    Outcome.DROP: 1,
    Outcome.DEATH: 2,
    Outcome.STALLED: 3,
    Outcome.TPK: 4,
}


@dataclass(frozen=True)
class Count:
    n: int
    low: float  # 95% Wilson interval, as a share of all fights
    high: float


@dataclass(frozen=True)
class Kept:
    label: str  # Typical | Worst | Best | First death
    index: int
    seed: int
    outcome: Outcome
    rounds: int


@dataclass(frozen=True)
class Forecast:
    base_seed: int
    fights: int
    engine_version: str
    pack: str
    counts: dict[Outcome, Count]
    wins: int
    deaths: int  # fights in which at least one PC died, TPKs included
    outcomes: list[Outcome]  # one per fight, in fight order (the dots)
    median_rounds: float
    rounds_low: int
    rounds_high: int
    kept: list[Kept]
    not_modelled: list[str]
    assumptions: list[str]
    left_out: list[str]  # party members fought without some of their spells
    spent: dict[str, float]  # average uses per fight


def wilson(k: int, n: int, z: float = 1.96) -> tuple[float, float]:
    if n == 0:
        return (0.0, 0.0)
    p = k / n
    centre = (p + z * z / (2 * n)) / (1 + z * z / n)
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / (1 + z * z / n)
    return (max(0.0, centre - half), min(1.0, centre + half))


def run(
    setup: Setup,
    base_seed: int,
    fights: int = FIGHTS,
    stop: Callable[[], bool] | None = None,
    pack: Pack = DND_2024,
) -> Forecast:
    """`stop` is asked every 50 fights; when it says yes, the forecast ends early and
    counts only the fights it ran (ADR-0039's cap)."""
    setup.validate()
    results: list[Fight] = []
    for i in range(fights):
        if stop is not None and i and i % 50 == 0 and stop():
            break
        results.append(pack.simulate(setup, fight_seed(base_seed, i), record=False))
    return summarise(setup, base_seed, results, pack)


def summarise(
    setup: Setup, base_seed: int, results: list[Fight], pack: Pack = DND_2024
) -> Forecast:
    n = len(results)
    counts = {}
    for o in Outcome:
        k = sum(1 for f in results if f.outcome == o)
        lo, hi = wilson(k, n)
        counts[o] = Count(k, lo, hi)
    rounds = sorted(f.rounds for f in results)
    median = (rounds[(n - 1) // 2] + rounds[n // 2]) / 2
    wins = sum(counts[o].n for o in (Outcome.CLEAN, Outcome.DROP, Outcome.DEATH))
    deaths = sum(1 for f in results if f.first_death_round is not None)
    spent: dict[str, float] = {}
    for f in results:
        for k, v in f.used.items():
            spent[k] = spent.get(k, 0) + v
    return Forecast(
        base_seed=base_seed,
        fights=n,
        engine_version=ENGINE_VERSION,
        pack=pack.id,
        counts=counts,
        wins=wins,
        deaths=deaths,
        outcomes=[f.outcome for f in results],
        median_rounds=median,
        rounds_low=rounds[int(n * 0.1)],
        rounds_high=rounds[min(n - 1, int(n * 0.9))],
        kept=_kept(results),
        not_modelled=pack.not_modelled(setup),
        assumptions=list(pack.assumptions),
        left_out=pack.left_out(setup),
        spent={k: round(v / n, 2) for k, v in sorted(spent.items())},
    )


def _kept(results: list[Fight]) -> list[Kept]:
    if not results:
        return []
    idx = range(len(results))
    by_outcome: dict[Outcome, int] = {}
    for f in results:
        by_outcome[f.outcome] = by_outcome.get(f.outcome, 0) + 1
    mode = max(by_outcome, key=lambda o: (by_outcome[o], -_SEVERITY[o]))
    rounds = sorted(f.rounds for f in results if f.outcome == mode)
    median = rounds[len(rounds) // 2]
    typical = min(
        (i for i in idx if results[i].outcome == mode),
        key=lambda i: (abs(results[i].rounds - median), i),
    )
    worst = max(
        idx, key=lambda i: (_SEVERITY[results[i].outcome], results[i].pc_damage, -i)
    )
    best = min(
        idx,
        key=lambda i: (
            _SEVERITY[results[i].outcome],
            results[i].pc_damage,
            results[i].rounds,
            i,
        ),
    )
    picks = [("Typical", typical), ("Worst", worst), ("Best", best)]
    dead = [i for i in idx if results[i].first_death_round is not None]
    if dead:
        picks.append(
            ("First death", min(dead, key=lambda i: (results[i].first_death_round, i)))
        )
    return [
        Kept(label, i, results[i].seed, results[i].outcome, results[i].rounds)
        for label, i in picks
    ]
