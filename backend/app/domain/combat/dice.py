"""Dice for the combat engine: a seeded roller and `NdM+K` expressions.

Every roll goes through one `Roller`, so the same seed always gives the same fight
(#259: "the same seed and inputs always produce the same event log")."""

import random
import re
from dataclasses import dataclass

from app.domain.shared import ValidationFailed

# One part of an expression: dice (a Polish sheet writes 2k6) or a flat number.
_PART = re.compile(r"\s*([+-])?\s*(?:(\d+)\s*[dDkK]\s*(\d+)|(\d+))\s*")


@dataclass(frozen=True)
class Dice:
    """`count`d`sides` + `bonus`. `0d0+5` is a flat 5. `more` holds further dice, as in
    a sword's 2d6 and the 1d8 of fire on it."""

    count: int = 0
    sides: int = 0
    bonus: int = 0
    more: tuple[tuple[int, int], ...] = ()

    @classmethod
    def parse(cls, text: str) -> "Dice":
        text = text or ""
        bad = ValidationFailed(
            f"Not a dice expression: {text!r}. Use a form like 2d8+4."
        )
        dice: dict[int, int] = {}  # sides -> how many, in the order written
        bonus, at = 0, 0
        while at < len(text) or not at:
            m = _PART.match(text, at)
            # Only the first part may go without a sign, and dice are never taken away.
            if not m or (at and not m[1]) or (m[2] and m[1] == "-"):
                raise bad
            at = m.end()
            if m[4]:
                bonus += int(m[4]) * (-1 if m[1] == "-" else 1)
            else:
                count, sides = int(m[2]), int(m[3])
                # 1d0 would ask for a roll of 1 to 0; a flat number has no dice at all.
                if sides > 100 or (count and sides < 1):
                    raise ValidationFailed(f"Dice expression too large: {text!r}.")
                dice[sides] = dice.get(sides, 0) + count
        if sum(dice.values()) > 40:
            raise ValidationFailed(f"Dice expression too large: {text!r}.")
        (sides, count), *more = dice.items() or ((0, 0),)
        return cls(count, sides, bonus, tuple((n, d) for d, n in more))

    @property
    def average(self) -> float:
        dice = ((self.count, self.sides), *self.more)
        return sum(n * (sides + 1) / 2 for n, sides in dice) + self.bonus

    def plus(self, other: "Dice", times: int = 1) -> "Dice":
        """These dice and `times` of `other`, dice of one size counted together."""
        if times < 1:
            return self
        dice = {self.sides: self.count}
        for n, sides in self.more:
            dice[sides] = dice.get(sides, 0) + n
        for n, sides in ((other.count, other.sides), *other.more):
            dice[sides] = dice.get(sides, 0) + n * times
        dice = {sides: n for sides, n in dice.items() if n}
        (sides, count), *more = dice.items() or ((0, 0),)
        return Dice(
            count,
            sides,
            self.bonus + other.bonus * times,
            tuple((n, d) for d, n in more),
        )

    def __str__(self) -> str:
        parts = ((self.count, self.sides), *self.more)
        dice = "+".join(f"{n}d{sides}" for n, sides in parts if n)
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
        total = dice.bonus
        for count, sides in ((dice.count, dice.sides), *dice.more):
            total += sum(self.die(sides) for _ in range(count * (2 if crit else 1)))
        return max(0, total)


def fight_seed(base: int, index: int) -> int:
    """The seed of fight `index` in a forecast that starts from `base`. Stable across
    Python versions: plain integer arithmetic, no hash()."""
    return (base * 1_000_003 + index * 7_919) % (2**61 - 1)
