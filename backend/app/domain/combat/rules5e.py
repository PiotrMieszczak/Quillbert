"""The slim D&D packs (#259): weapon and natural attacks, AC, HP, saves, crits,
death saves, multiattack, and the SRD 5.2.1 combat spells below. Anything else a
combatant lists is reported under Not modelled.

Spell figures are from the SRD 5.2.1; the 2014 pack takes the ones that differ from the
SRD 5.1 (both CC BY 4.0, Wizards of the Coast)."""

from dataclasses import dataclass
from enum import StrEnum

from app.domain.combat.dice import Dice

PACK_ID = "dnd5e-2024-slim"
PACK_ID_2014 = "dnd5e-2014-slim"

# Always true of this pack, shown with every forecast.
ALWAYS_NOT_MODELLED = (
    "positioning and terrain",
    "opportunity attacks",
    "concentration spells",
    "reactions (Shield, Counterspell)",
)
# Stated beside the result so a number never hides a guess.
ASSUMPTIONS = ("Area spells hit up to 3 creatures on the other side.",)

AREA_TARGETS = 3


class Kind(StrEnum):
    ATTACK = "attack"  # spell attack roll per ray or bolt
    SAVE = "save"  # targets roll a save
    AUTO = "auto"  # hits without a roll (Magic Missile)
    HEAL = "heal"


@dataclass(frozen=True)
class Spell:
    name: str
    level: int  # 0 = cantrip
    kind: Kind
    dice: Dice
    save: str | None = None
    half_on_save: bool = False
    area: bool = False
    rays: int = 1  # attacks or darts per casting
    bonus_action: bool = False
    add_mod: bool = False  # adds the caster's spellcasting modifier (heals)

    def dice_at(self, caster_level: int) -> Dice:
        """Cantrips grow at levels 5, 11 and 17."""
        if self.level:
            return self.dice
        tier = 1 + (caster_level >= 5) + (caster_level >= 11) + (caster_level >= 17)
        return Dice(self.dice.count * tier, self.dice.sides, self.dice.bonus)


def _d(text: str) -> Dice:
    return Dice.parse(text)


SPELLS: dict[str, Spell] = {
    s.name.lower(): s
    for s in (
        Spell("Fire Bolt", 0, Kind.ATTACK, _d("1d10")),
        Spell("Sacred Flame", 0, Kind.SAVE, _d("1d8"), save="DEX"),
        Spell("Eldritch Blast", 0, Kind.ATTACK, _d("1d10")),
        Spell("Magic Missile", 1, Kind.AUTO, _d("1d4+1"), rays=3),
        Spell("Guiding Bolt", 1, Kind.ATTACK, _d("4d6")),
        Spell(
            "Burning Hands",
            1,
            Kind.SAVE,
            _d("3d6"),
            save="DEX",
            half_on_save=True,
            area=True,
        ),
        Spell("Cure Wounds", 1, Kind.HEAL, _d("2d8"), add_mod=True),
        Spell("Healing Word", 1, Kind.HEAL, _d("2d4"), add_mod=True, bonus_action=True),
        Spell("Scorching Ray", 2, Kind.ATTACK, _d("2d6"), rays=3),
        Spell(
            "Shatter", 2, Kind.SAVE, _d("3d8"), save="CON", half_on_save=True, area=True
        ),
        Spell(
            "Fireball",
            3,
            Kind.SAVE,
            _d("8d6"),
            save="DEX",
            half_on_save=True,
            area=True,
        ),
    )
}

# The 2014 rules fight the same way here; only the two healing spells roll less.
SPELLS_2014: dict[str, Spell] = SPELLS | {
    s.name.lower(): s
    for s in (
        Spell("Cure Wounds", 1, Kind.HEAL, _d("1d8"), add_mod=True),
        Spell("Healing Word", 1, Kind.HEAL, _d("1d4"), add_mod=True, bonus_action=True),
    )
}


def eldritch_beams(level: int) -> int:
    return 1 + (level >= 5) + (level >= 11) + (level >= 17)


def known(name: str) -> Spell | None:
    return SPELLS.get(name.strip().lower())
