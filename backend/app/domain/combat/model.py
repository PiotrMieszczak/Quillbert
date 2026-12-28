"""What the engine fights with. Mirrors docs/data-model.md `encounter.combatants`
(ADR-0038): a snapshot of each side, taken when the GM builds the encounter."""

from dataclasses import dataclass, field
from enum import StrEnum
from typing import Any

from app.domain.combat.dice import Dice
from app.domain.combat.stored import text, texts, whole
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


def combatant_from(raw: dict[str, Any]) -> Combatant:
    """One stored D&D combatant. Unknown keys are ignored; bad values are refused."""
    if not isinstance(raw, dict):
        raise ValidationFailed("a combatant must be an object")
    name = text(raw, "name", "combatant")
    who = name or "combatant"
    side = raw.get("side")
    if side not in (Side.PARTY.value, Side.FOES.value):
        raise ValidationFailed(f"{who}: side must be party or foes")
    for key, label in (("ac", "AC"), ("hp", "HP")):
        if raw.get(key) is None:
            raise ValidationFailed(f"{who} has no {label}.")
    attacks = []
    for a in raw.get("attacks") or []:
        if not isinstance(a, dict):
            raise ValidationFailed(f"{who}: an attack must be an object")
        attacks.append(
            Attack(
                text(a, "name", who) or "Attack",
                whole(a, "to_hit", 0, -5, 30, who),
                Dice.parse(text(a, "damage", who)),
            )
        )
    if len(attacks) > 6:
        raise ValidationFailed(f"{who}: at most 6 attacks")
    saves_raw = raw.get("saves") or {}
    if not isinstance(saves_raw, dict) or not set(saves_raw) <= set(ABILITIES):
        raise ValidationFailed(f"{who}: saves are keyed STR, DEX, CON, INT, WIS, CHA")
    saves = {k: whole(saves_raw, k, 0, -5, 30, who) for k in saves_raw}
    slots_raw = raw.get("slots") or {}
    if not isinstance(slots_raw, dict):
        raise ValidationFailed(f"{who}: slots must map a level to a count")
    slots = {}
    for level, count in slots_raw.items():
        if str(level) not in {str(i) for i in range(1, 10)}:
            raise ValidationFailed(f"{who}: slot levels are 1 to 9")
        slots[int(level)] = whole({"n": count}, "n", 0, 0, 9, who)
    combatant = Combatant(
        key=text(raw, "key", who, 60) or name,
        name=name,
        side=Side(side),
        ac=whole(raw, "ac", 10, 0, 40, who),
        hp=whole(raw, "hp", 1, 1, 2000, who),
        attacks=attacks,
        multiattack=whole(raw, "multiattack", 1, 1, 6, who),
        initiative=whole(raw, "initiative", 0, -5, 20, who),
        saves=saves,
        spell_attack=whole(raw, "spell_attack", 0, -5, 30, who),
        spell_dc=whole(raw, "spell_dc", 10, 0, 40, who),
        spell_mod=whole(raw, "spell_mod", 0, -5, 15, who),
        level=whole(raw, "level", 1, 0, 30, who),
        spells=texts(raw, "spells", who),
        slots=slots,
        is_pc=bool(raw.get("is_pc", False)),
        features=texts(raw, "features", who),
    )
    combatant.validate()
    return combatant


@dataclass
class Setup:
    """Both sides and the party's posture: everything a fight depends on besides the
    seed."""

    combatants: list[Any]  # each is the rules pack's own fighter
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
