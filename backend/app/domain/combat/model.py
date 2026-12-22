"""What the engine fights with. Mirrors docs/data-model.md `encounter.combatants`
(ADR-0038): a snapshot of each side, taken when the GM builds the encounter."""

from dataclasses import dataclass, field
from enum import StrEnum

from app.domain.combat.dice import Dice
from app.domain.shared import ValidationFailed

MAX_COMBATANTS = 24
ABILITIES = ("STR", "DEX", "CON", "INT", "WIS", "CHA")


class Side(StrEnum):
    PARTY = "party"
    FOES = "foes"


class Posture(StrEnum):
    """How the party spends what it cannot get back (#199)."""

    STEADY = "steady"
    CONSERVE = "conserve"
    BLAZE = "blaze"


@dataclass(frozen=True)
class Attack:
    name: str
    to_hit: int
    damage: Dice


@dataclass
class Combatant:
    """One creature in the fight. A PC (`is_pc`) makes death saves at 0 HP; anyone else
    dies. `features` are abilities the GM listed that the pack does not model: they are
    reported under Not modelled, never silently dropped."""

    key: str
    name: str
    side: Side
    ac: int
    hp: int
    attacks: list[Attack] = field(default_factory=list)
    multiattack: int = 1
    initiative: int = 0
    saves: dict[str, int] = field(default_factory=dict)
    spell_attack: int = 0
    spell_dc: int = 10
    spell_mod: int = 0
    level: int = 1
    spells: list[str] = field(default_factory=list)
    slots: dict[int, int] = field(default_factory=dict)
    is_pc: bool = False
    features: list[str] = field(default_factory=list)

    def validate(self) -> None:
        if not self.name.strip():
            raise ValidationFailed("A combatant needs a name.")
        if not 1 <= self.hp <= 2000:
            raise ValidationFailed(f"{self.name}: HP must be between 1 and 2000.")
        if not 0 <= self.ac <= 40:
            raise ValidationFailed(f"{self.name}: AC must be between 0 and 40.")
        if not 1 <= self.multiattack <= 6:
            raise ValidationFailed(f"{self.name}: multiattack must be between 1 and 6.")
        for ability in self.saves:
            if ability not in ABILITIES:
                raise ValidationFailed(f"{self.name}: unknown save {ability!r}.")


@dataclass
class Setup:
    """Both sides and the party's posture: everything a fight depends on besides the
    seed."""

    combatants: list[Combatant]
    posture: Posture = Posture.STEADY

    def validate(self) -> None:
        if len(self.combatants) > MAX_COMBATANTS:
            raise ValidationFailed(f"At most {MAX_COMBATANTS} combatants.")
        keys = [c.key for c in self.combatants]
        if len(set(keys)) != len(keys):
            raise ValidationFailed("Combatant keys must be unique.")
        for side in Side:
            if not any(c.side == side for c in self.combatants):
                raise ValidationFailed(
                    f"The {side.value} side needs at least one combatant."
                )
        for c in self.combatants:
            c.validate()
