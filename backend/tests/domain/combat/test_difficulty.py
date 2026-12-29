"""The SRD 5.2.1 encounter budget (ADR-0049), against the document's own figures."""

import pytest
from app.domain.combat.difficulty5e import BUDGET, CREATURES, budget_lines, level_of

# Gameplay Toolbox, "XP Budget per Character", as printed.
SRD = """
1 50 75 100 | 2 100 150 200 | 3 150 225 400 | 4 250 375 500 | 5 500 750 1,100
6 600 1,000 1,400 | 7 750 1,300 1,700 | 8 1,000 1,700 2,100 | 9 1,300 2,000 2,600
10 1,600 2,300 3,100 | 11 1,900 2,900 4,100 | 12 2,200 3,700 4,700
13 2,600 4,200 5,400 | 14 2,900 4,900 6,200 | 15 3,300 5,400 7,800
16 3,800 6,100 9,800 | 17 4,500 7,200 11,700 | 18 5,000 8,700 14,200
19 5,500 10,700 17,200 | 20 6,400 13,200 22,000
"""


def test_the_budget_is_the_srds_for_levels_1_to_20() -> None:
    rows = [row.split() for row in SRD.replace(",", "").replace("|", "\n").split("\n")]
    printed = {int(r[0]): tuple(map(int, r[1:])) for r in rows if r}
    assert printed == BUDGET
    assert list(BUDGET) == list(range(1, 21))


@pytest.mark.parametrize(
    ("foes", "xp"),
    [
        # The SRD's own examples, from two giant wasps to dragons with giants.
        ({"1/2": 2}, 200),
        ({"1/8": 6}, 150),
        ({"2": 2, "1/8": 9}, 1125),
        ({"3": 1, "1/2": 1, "1/4": 6}, 1100),
        ({"17": 2, "9": 2}, 46000),
    ],
)
def test_the_srd_examples_add_up(foes: dict[str, int], xp: int) -> None:
    assert sum(CREATURES[cr].xp * n for cr, n in foes.items()) == xp


def test_every_rating_has_xp_and_ranges_that_hold_its_typical_creature() -> None:
    assert len(CREATURES) == 34
    worth = [c.xp for c in CREATURES.values()]
    assert worth == sorted(worth) and worth[-1] == 155_000
    for cr, c in CREATURES.items():
        for low, high in (c.ac, c.hp, c.damage):
            assert low < high, cr
        for value, (low, high) in zip(
            c.typical or (), (c.ac, c.hp, c.damage), strict=False
        ):
            assert low <= value <= high, cr


def test_a_party_of_three_at_level_17() -> None:
    lines = budget_lines([("A", 17), ("B", 17), ("C", 17), ("D", None)])
    assert "low up to 13,500 XP, moderate over 13,500 up to 21,600" in lines[0]
    assert "high over 21,600 up to 35,100" in lines[0]
    assert lines[1] == "No level on the sheet, ask for it: D"


@pytest.mark.parametrize(
    ("level", "stats", "expected"),
    [
        (5, {"combat": {"hit_dice": "3d8"}}, 5),
        (None, {"combat": {"hit_dice": "10k10 + 7d8"}}, 17),
        (None, {"combat": {"hit_dice": 17}}, None),
        (None, {"combat": []}, None),
        (None, {}, None),
    ],
)
def test_a_level_is_read_or_missing_never_guessed(level, stats, expected) -> None:
    assert level_of(level, stats) == expected
