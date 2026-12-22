"""Dice for the combat engine: a seeded roller and `NdM+K` expressions.

Every roll goes through one `Roller`, so the same seed always gives the same fight
(#259: "the same seed and inputs always produce the same event log")."""

import random
import re
from dataclasses import dataclass

from app.domain.shared import ValidationFailed

_EXPR = re.compile(r"^\s*(?:(\d+)\s*[dD]\s*(\d+))?\s*(?:([+-])?\s*(\d+))?\s*$")


@dataclass(frozen=True)
class Dice:
    """`count`d`sides` + `bonus`. `0d0+5` is a flat 5."""

    count: int = 0
    sides: int = 0
    bonus: int = 0

    @classmethod
    def parse(cls, text: str) -> "Dice":
        m = _EXPR.match(text or "")
        if (
            not m
            or not (m.group(1) or m.group(4))
            or (m.group(1) and m.group(4) and not m.group(3))
        ):
            raise ValidationFailed(
                f"Not a dice expression: {text!r}. Use a form like 2d8+4."
            )
        count = int(m.group(1) or 0)
        sides = int(m.group(2) or 0)
        bonus = int(m.group(4) or 0) * (-1 if m.group(3) == "-" else 1)
        # 1d0 would ask for a roll of 1 to 0; a flat number has no dice at all.
        if count > 40 or sides > 100 or (count and sides < 1):
            raise ValidationFailed(f"Dice expression too large: {text!r}.")
        return cls(count, sides, bonus)

    @property
    def average(self) -> float:
        return self.count * (self.sides + 1) / 2 + self.bonus

    def __str__(self) -> str:
        dice = f"{self.count}d{self.sides}" if self.count else ""
        if not self.bonus:
            return dice or "0"
        sign = "+" if self.bonus > 0 else "-"
        return f"{dice}{sign}{abs(self.bonus)}" if dice else str(self.bonus)


class Roller:
    """The only source of chance in a fight."""

    def __init__(self, seed: int) -> None:
        self._rng = random.Random(seed)

    def die(self, sides: int) -> int:
        return self._rng.randint(1, sides)

    def d20(self) -> int:
        return self.die(20)

    def roll(self, dice: Dice, crit: bool = False) -> int:
        """Rolls `dice`; a critical hit doubles the dice, never the bonus (5e 2024)."""
        count = dice.count * (2 if crit else 1)
        return max(0, sum(self.die(dice.sides) for _ in range(count)) + dice.bonus)


def fight_seed(base: int, index: int) -> int:
    """The seed of fight `index` in a forecast that starts from `base`. Stable across
    Python versions: plain integer arithmetic, no hash()."""
    return (base * 1_000_003 + index * 7_919) % (2**61 - 1)
