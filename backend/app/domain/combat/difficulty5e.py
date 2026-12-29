"""How big a fight is by the SRD 5.2.1 (ADR-0049): the XP budget per character, what a
Challenge Rating is worth, and what SRD creatures of that rating look like. From the
System Reference Document 5.2.1, Wizards of the Coast, CC BY 4.0. It sizes a fight; the
odds come only from the engine."""

import re
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any

CREDIT = "SRD 5.2.1, Wizards of the Coast, CC BY 4.0"

# Low, Moderate and High XP for one character of each level (Gameplay Toolbox, "Combat
# Encounter Difficulty").
BUDGET: dict[int, tuple[int, int, int]] = {
    1: (50, 75, 100),
    2: (100, 150, 200),
    3: (150, 225, 400),
    4: (250, 375, 500),
    5: (500, 750, 1_100),
    6: (600, 1_000, 1_400),
    7: (750, 1_300, 1_700),
    8: (1_000, 1_700, 2_100),
    9: (1_300, 2_000, 2_600),
    10: (1_600, 2_300, 3_100),
    11: (1_900, 2_900, 4_100),
    12: (2_200, 3_700, 4_700),
    13: (2_600, 4_200, 5_400),
    14: (2_900, 4_900, 6_200),
    15: (3_300, 5_400, 7_800),
    16: (3_800, 6_100, 9_800),
    17: (4_500, 7_200, 11_700),
    18: (5_000, 8_700, 14_200),
    19: (5_500, 10_700, 17_200),
    20: (6_400, 13_200, 22_000),
}


@dataclass(frozen=True)
class Creature:
    """One Challenge Rating. The ranges are the lowest and highest among the 330 SRD
    creatures of that rating and the ones next to it; damage, a turn's worth if every
    attack hits, is a third to twice their median. `typical` is the median AC, HP and
    damage, None where the SRD has no creature of the rating."""

    xp: int
    ac: tuple[int, int]
    hp: tuple[int, int]
    damage: tuple[int, int]
    typical: tuple[int, int, int] | None = None


CREATURES: dict[str, Creature] = {
    "0": Creature(10, (5, 16), (1, 17), (1, 8), (12, 3, 4)),
    "1/8": Creature(25, (5, 17), (1, 22), (1, 10), (12, 9, 5)),
    "1/4": Creature(50, (5, 18), (5, 33), (2, 12), (12, 13, 6)),
    "1/2": Creature(100, (5, 18), (9, 45), (2, 14), (12, 21, 7)),
    "1": Creature(200, (6, 19), (11, 85), (3, 22), (13, 26, 11)),
    "2": Creature(450, (6, 19), (21, 90), (4, 28), (13, 45, 14)),
    "3": Creature(700, (6, 19), (27, 120), (6, 36), (15, 65, 18)),
    "4": Creature(1_100, (7, 20), (45, 147), (8, 52), (15, 76, 26)),
    "5": Creature(1_800, (7, 20), (45, 152), (10, 64), (15, 104, 32)),
    "6": Creature(2_300, (9, 20), (67, 168), (12, 72), (15, 123, 36)),
    "7": Creature(2_900, (12, 19), (81, 184), (14, 88), (17, 126, 44)),
    "8": Creature(3_900, (12, 18), (85, 200), (15, 93), (16, 136, 46)),
    "9": Creature(5_000, (13, 18), (85, 229), (17, 102), (16, 162, 51)),
    "10": Creature(5_900, (14, 18), (123, 248), (17, 102), (18, 178, 51)),
    "11": Creature(7_200, (15, 18), (136, 248), (16, 101), (17, 199, 50)),
    "12": Creature(8_400, (15, 18), (168, 248), (20, 120), (18, 174, 60)),
    "13": Creature(10_000, (16, 19), (170, 230), (22, 135), (18, 198, 68)),
    "14": Creature(11_500, (16, 19), (172, 247), (21, 126), (18, 195, 63)),
    "15": Creature(13_000, (16, 20), (184, 262), (21, 129), (18, 210, 64)),
    "16": Creature(15_000, (16, 20), (187, 356), (21, 126), (19, 220, 63)),
    "17": Creature(18_000, (16, 20), (199, 356), (22, 135), (19, 250, 68)),
    "18": Creature(20_000, (17, 20), (199, 356), (21, 126)),
    "19": Creature(22_000, (17, 21), (199, 356), (25, 150), (19, 287, 75)),
    "20": Creature(25_000, (19, 22), (287, 367), (26, 156), (20, 333, 78)),
    "21": Creature(33_000, (20, 22), (297, 444), (26, 159), (21, 341, 80)),
    "22": Creature(41_000, (18, 22), (297, 481), (27, 162), (22, 423, 81)),
    "23": Creature(50_000, (18, 22), (402, 546), (28, 168), (22, 481, 84)),
    "24": Creature(62_000, (18, 25), (468, 697), (28, 171), (22, 526, 86)),
    "25": Creature(75_000, (22, 25), (507, 697), (29, 174)),
    "26": Creature(90_000, (22, 25), (507, 697), (29, 174)),
    "27": Creature(105_000, (22, 25), (507, 697), (29, 174)),
    "28": Creature(120_000, (22, 25), (507, 697), (29, 174)),
    "29": Creature(135_000, (22, 25), (507, 697), (29, 174)),
    "30": Creature(155_000, (22, 25), (507, 697), (29, 174), (25, 697, 87)),
}


@dataclass(frozen=True)
class Difficulty:
    """What the page needs to size a fight."""

    budget: dict[int, tuple[int, int, int]]
    creatures: dict[str, Creature]
    credit: str


SRD_2024 = Difficulty(BUDGET, CREATURES, CREDIT)

_HIT_DICE = re.compile(r"(\d+)\s*[dk]\s*\d+", re.IGNORECASE)


def level_of(level: int | None, stats: dict[str, Any]) -> int | None:
    """A character's level, or one Hit Die a level ("17d10+68"); None when the sheet
    gives neither, so it is asked for and never guessed."""
    if level:
        return level
    combat = stats.get("combat")
    dice = combat.get("hit_dice") if isinstance(combat, dict) else None
    total = sum(map(int, _HIT_DICE.findall(dice))) if isinstance(dice, str) else 0
    return total if 1 <= total <= 30 else None


def _per_level(level: int) -> tuple[int, int, int]:
    return BUDGET[min(max(level, 1), 20)]


def _fits(over: int, most: int, count: int, below: int, lead: int = 0) -> str | None:
    """The highest CR, by place in the table and under `below`, at which `count` foes
    beside a `lead` worth that much XP land over `over` and at most `most`."""
    ratings = list(CREATURES.items())
    for cr, creature in reversed(ratings[: max(below, 0)]):
        if (total := lead + count * creature.xp) <= most:
            return cr if total > over else None
    return None


def group_lines(levels: Sequence[int]) -> list[str]:
    """Foes that fit each difficulty for these characters, already added up, since a
    model often gets the sum wrong. Only a lone foe may outrank the party, and there are
    at most two foes per character."""
    ratings = list(CREATURES)
    cap = ratings.index(str(min(max(levels), 30))) + 1
    crowd = min(2 * len(levels), 6)
    lines = []
    over = 0
    for at, name in enumerate(("low", "moderate", "high")):
        most = sum(_per_level(level)[at] for level in levels)
        groups = []
        for count in range(1, crowd + 1):
            cr = _fits(over, most, count, len(ratings) if count == 1 else cap)
            if cr:
                groups.append(f"{count} of CR {cr}")
        leaders = 0
        for lead in range(cap - 1, 0, -1):
            xp = CREATURES[ratings[lead]].xp
            pairs = [
                f"{count} of CR {cr}"
                for count in range(1, min(crowd, 5))
                if (cr := _fits(over, most, count, lead, xp))
            ]
            if pairs:
                groups.append(f"1 of CR {ratings[lead]} with {' or '.join(pairs)}")
                leaders += 1
            if leaders == 3:
                break
        if groups:
            lines.append(f"Foes that fit {name}, all of them: {'; '.join(groups)}")
        over = most
    return lines


def budget_lines(party: Sequence[tuple[str, int | None]]) -> list[str]:
    """The budget as data for the prompt: the party's own totals, then both tables."""
    known = [(name, level) for name, level in party if level]
    lines = []
    if known:
        low, moderate, high = (
            sum(_per_level(level)[at] for _, level in known) for at in range(3)
        )
        who = ", ".join(f"{name} (level {level})" for name, level in known)
        lines.append(
            f"All the player characters, {who}: low up to {low:,} XP, moderate over"
            f" {low:,} up to {moderate:,}, high over {moderate:,} up to {high:,}"
        )
    unknown = [name for name, level in party if not level]
    if known and not unknown:
        lines.extend(group_lines([level for _, level in known]))
    if unknown:
        lines.append(f"No level on the sheet, ask for it: {', '.join(unknown)}")
    lines.append(
        "XP for one character by level, low/moderate/high: "
        + "; ".join(f"{n}: {a}/{b}/{c}" for n, (a, b, c) in BUDGET.items())
    )
    lines.append(
        "One foe by CR, XP (typical AC, HP, damage a turn): "
        + "; ".join(
            f"{cr}: {c.xp}" + (" ({}, {}, {})".format(*c.typical) if c.typical else "")
            for cr, c in CREATURES.items()
        )
    )
    return lines


NO_BUDGET = (
    "This game system has no encounter budget here. If asked for a fight of some"
    " difficulty, say so, build it from the game master's own rule or your best"
    " judgement, and point to Crucible's forecast for how hard it is."
)
