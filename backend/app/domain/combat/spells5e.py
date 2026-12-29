"""The spells the D&D packs cast, each edition's figures from its own SRD (5.2.1 for
2024, 5.1 for 2014, both CC BY 4.0, Wizards of the Coast), and the names a sheet may
give them.

Only damage and healing are held here. What else a spell does (slows, blinds, pushes)
is listed once under Not modelled."""

import re
import unicodedata
from dataclasses import dataclass, replace
from enum import StrEnum
from functools import cached_property, lru_cache

from app.domain.combat.dice import Dice


class Kind(StrEnum):
    ATTACK = "attack"  # spell attack roll per ray or bolt
    SAVE = "save"  # targets roll a save
    AUTO = "auto"  # hits without a roll (Magic Missile)
    HEAL = "heal"


class Lasting(StrEnum):
    """How a spell that goes on after its casting keeps working."""

    AURA = "aura"  # hurts those near the caster on their own turns
    ACTION = "action"  # again for an action, with no slot
    BONUS = "bonus"  # again for a bonus action, with no slot


# How many creatures an area catches (ASSUMPTIONS): the engine has no map.
AREA = 3
SMALL = 2  # a 5-foot radius, or a line


@dataclass(frozen=True)
class Spell:
    name: str
    level: int  # 0 = cantrip
    kind: Kind
    dice: Dice
    save: str | None = None
    half_on_save: bool = False
    targets: int = 1
    rays: int = 1  # attacks or darts per casting
    bonus_action: bool = False
    add_mod: bool = False  # adds the caster's spellcasting modifier
    # What each `slot_step` slot levels above the spell's own add.
    per_slot: Dice = Dice()
    rays_per_slot: int = 0
    targets_per_slot: int = 0
    slot_step: int = 1
    concentration: bool = False
    lasting: Lasting | None = None
    rounds: int = 10  # how long a lasting spell goes on
    drains: bool = False  # the caster regains half the damage
    slays: int = 0  # kills outright at this many HP or fewer
    destroys: bool = False  # at 0 HP a character is dead, with no death saves
    spares: bool = False  # never takes the last hit point
    pooled: bool = False  # `dice` is shared out among the healed
    full: bool = False  # heals every hit point

    @cached_property
    def grows(self) -> bool:
        """A higher slot does more."""
        return bool(
            self.per_slot != Dice() or self.rays_per_slot or self.targets_per_slot
        )

    @cached_property
    def special(self) -> bool:
        """Its damage does not just follow its dice."""
        return bool(self.slays or self.spares)

    def steps(self, slot: int) -> int:
        return max(0, slot - self.level) // self.slot_step if self.level else 0

    def dice_at(self, caster_level: int, slot: int = 0) -> Dice:
        """A cantrip grows at levels 5, 11 and 17; any other spell with its slot."""
        if self.level:
            return self.dice.plus(self.per_slot, self.steps(slot))
        if self.name == "Eldritch Blast":
            return self.dice  # more beams instead
        return self.dice.plus(self.dice, cantrip_tier(caster_level) - 1)

    def rays_at(self, caster_level: int, slot: int = 0) -> int:
        if self.name == "Eldritch Blast":
            return cantrip_tier(caster_level)
        return self.rays + self.rays_per_slot * self.steps(slot)

    def targets_at(self, slot: int = 0) -> int:
        return self.targets + self.targets_per_slot * self.steps(slot)


def cantrip_tier(level: int) -> int:
    return 1 + (level >= 5) + (level >= 11) + (level >= 17)


def _attack(name: str, level: int, dice: str, up: str = "0", **more) -> Spell:
    return Spell(
        name, level, Kind.ATTACK, Dice.parse(dice), per_slot=Dice.parse(up), **more
    )


def _save(name: str, level: int, dice: str, save: str, up: str = "0", **more) -> Spell:
    """Half on a save, as nearly every levelled spell does; a cantrip does nothing."""
    more = {"half_on_save": level > 0} | more
    return Spell(
        name, level, Kind.SAVE, Dice.parse(dice), save, per_slot=Dice.parse(up), **more
    )


def _heal(name: str, level: int, dice: str, up: str = "0", **more) -> Spell:
    return Spell(
        name, level, Kind.HEAL, Dice.parse(dice), per_slot=Dice.parse(up), **more
    )


def _table(*spells: Spell) -> dict[str, Spell]:
    return {s.name.lower(): s for s in spells}


# Kept by concentration, for a minute unless the spell says longer.
_HELD = {"concentration": True}
_LONG = 100

SPELLS = _table(
    _save("Acid Splash", 0, "1d6", "DEX", targets=SMALL),
    _attack("Chill Touch", 0, "1d10"),
    _attack("Eldritch Blast", 0, "1d10"),
    _attack("Fire Bolt", 0, "1d10"),
    _attack("Poison Spray", 0, "1d12"),
    _attack("Produce Flame", 0, "1d8"),
    _attack("Ray of Frost", 0, "1d8"),
    _save("Sacred Flame", 0, "1d8", "DEX"),
    _attack("Shocking Grasp", 0, "1d8"),
    _attack("Starry Wisp", 0, "1d8"),
    _save("Vicious Mockery", 0, "1d6", "WIS"),
    _save("Burning Hands", 1, "3d6", "DEX", "1d6", targets=AREA),
    _attack("Chromatic Orb", 1, "3d8", "1d8"),
    _heal("Cure Wounds", 1, "2d8", "2d8", add_mod=True),
    _save("Dissonant Whispers", 1, "3d6", "WIS", "1d6"),
    _attack("Guiding Bolt", 1, "4d6", "1d6"),
    _heal("Healing Word", 1, "2d4", "2d4", add_mod=True, bonus_action=True),
    _save("Inflict Wounds", 1, "2d10", "CON", "1d10"),
    Spell("Magic Missile", 1, Kind.AUTO, Dice.parse("1d4+1"), rays=3, rays_per_slot=1),
    _attack("Ray of Sickness", 1, "2d8", "1d8"),
    _save("Thunderwave", 1, "2d8", "CON", "1d8", targets=AREA),
    _save("Flaming Sphere", 2, "2d6", "DEX", "1d6", lasting=Lasting.BONUS, **_HELD),
    _save("Mind Spike", 2, "3d8", "WIS", "1d8", **_HELD),
    _save(
        "Moonbeam",
        2,
        "2d10",
        "CON",
        "1d10",
        targets=SMALL,
        lasting=Lasting.ACTION,
        **_HELD,
    ),
    _attack("Scorching Ray", 2, "2d6", rays=3, rays_per_slot=1),
    _save("Shatter", 2, "3d8", "CON", "1d8", targets=AREA),
    _attack(
        "Spiritual Weapon",
        2,
        "1d8",
        "1d8",
        add_mod=True,
        bonus_action=True,
        lasting=Lasting.BONUS,
        **_HELD,
    ),
    _save(
        "Call Lightning",
        3,
        "3d10",
        "DEX",
        "1d10",
        targets=SMALL,
        lasting=Lasting.ACTION,
        rounds=_LONG,
        **_HELD,
    ),
    _save("Fireball", 3, "8d6", "DEX", "1d6", targets=AREA),
    _save("Lightning Bolt", 3, "8d6", "DEX", "1d6", targets=SMALL),
    _heal(
        "Mass Healing Word",
        3,
        "2d4",
        "1d4",
        add_mod=True,
        bonus_action=True,
        targets=6,
    ),
    _save(
        "Spirit Guardians",
        3,
        "3d8",
        "WIS",
        "1d8",
        targets=AREA,
        lasting=Lasting.AURA,
        rounds=_LONG,
        **_HELD,
    ),
    _attack(
        "Vampiric Touch",
        3,
        "3d6",
        "1d6",
        drains=True,
        lasting=Lasting.ACTION,
        **_HELD,
    ),
    _save("Blight", 4, "8d8", "CON", "1d8"),
    _save("Ice Storm", 4, "2d10+4d6", "DEX", "1d10", targets=AREA),
    # A cloud that stays put hits once: whoever it caught walks out (ASSUMPTIONS).
    _save("Cloudkill", 5, "5d8", "CON", "1d8", targets=AREA, **_HELD),
    _save("Cone of Cold", 5, "8d8", "CON", "1d8", targets=AREA),
    # 5d6 fire and 5d6 radiant, and each grows.
    _save("Flame Strike", 5, "10d6", "DEX", "2d6", targets=AREA),
    _save("Insect Plague", 5, "4d10", "CON", "1d10", targets=AREA, **_HELD),
    _heal("Mass Cure Wounds", 5, "5d8", "1d8", add_mod=True, targets=6),
    _save("Chain Lightning", 6, "10d8", "DEX", targets=4, targets_per_slot=1),
    _save("Circle of Death", 6, "8d8", "CON", "2d8", targets=AREA),
    _save(
        "Disintegrate",
        6,
        "10d6+40",
        "DEX",
        "3d6",
        half_on_save=False,
        destroys=True,
    ),
    _save("Freezing Sphere", 6, "10d6", "CON", "1d6", targets=AREA),
    _save("Harm", 6, "14d6", "CON"),
    _heal("Heal", 6, "70", "10"),
    _save("Sunbeam", 6, "6d8", "CON", targets=SMALL, lasting=Lasting.ACTION, **_HELD),
    # Set off in the turn it is cast, so the bead never grows.
    _save("Delayed Blast Fireball", 7, "12d6", "DEX", "1d6", targets=AREA, **_HELD),
    _save("Finger of Death", 7, "7d8+30", "CON"),
    _save("Fire Storm", 7, "7d10", "DEX", targets=AREA),
    _save("Incendiary Cloud", 8, "10d8", "DEX", targets=AREA, **_HELD),
    _save("Sunburst", 8, "12d6", "CON", targets=AREA),
    _heal("Mass Heal", 9, "700", targets=24, pooled=True),
    # 20d6 fire and 20d6 bludgeoning.
    _save("Meteor Swarm", 9, "40d6", "DEX", targets=AREA),
    _heal("Power Word Heal", 9, "0", full=True),
    Spell("Power Word Kill", 9, Kind.AUTO, Dice.parse("12d12"), slays=100),
)

# Spells the SRD 5.1 does not have, so the 2014 pack has no figures for them.
_ONLY_2024 = {
    "starry wisp",
    "chromatic orb",
    "dissonant whispers",
    "ray of sickness",
    "mind spike",
    "power word heal",
}
SPELLS_2014 = {k: s for k, s in SPELLS.items() if k not in _ONLY_2024} | _table(
    _attack("Chill Touch", 0, "1d8"),
    _save("Poison Spray", 0, "1d12", "CON"),
    _save("Vicious Mockery", 0, "1d4", "WIS"),
    _heal("Cure Wounds", 1, "1d8", "1d8", add_mod=True),
    _heal("Healing Word", 1, "1d4", "1d4", add_mod=True, bonus_action=True),
    _attack("Inflict Wounds", 1, "3d10", "1d10"),
    # Needs no concentration, and grows with every second slot level.
    replace(SPELLS["spiritual weapon"], concentration=False, slot_step=2),
    replace(SPELLS["mass healing word"], dice=Dice.parse("1d4")),
    _save("Ice Storm", 4, "2d8+4d6", "DEX", "1d8", targets=AREA),
    # One of the two 4d6 grows.
    _save("Flame Strike", 5, "8d6", "DEX", "1d6", targets=AREA),
    replace(SPELLS["mass cure wounds"], dice=Dice.parse("3d8")),
    _save("Circle of Death", 6, "8d6", "CON", "2d6", targets=AREA),
    replace(SPELLS["harm"], spares=True),
    # Above 100 HP it does nothing.
    replace(SPELLS["power word kill"], dice=Dice()),
)


# What a Polish table calls each spell: the published names, and other common ones.
NAMES = {
    "Acid Splash": ("Rozprysk kwasu", "Kwasowy rozprysk", "Bryzg kwasu"),
    "Chill Touch": ("Lodowaty dotyk", "Mroźny dotyk", "Dotyk chłodu"),
    "Eldritch Blast": (
        "Nadprzyrodzony wybuch",
        "Mistyczny podmuch",
        "Tajemny wybuch",
        "Upiorny podmuch",
    ),
    "Fire Bolt": ("Ognisty pocisk",),
    "Poison Spray": ("Trujący rozprysk", "Rozpylenie trucizny", "Bryzg trucizny"),
    "Produce Flame": ("Wytworzenie płomienia", "Stworzenie płomienia"),
    "Ray of Frost": ("Promień mrozu", "Promień zimna"),
    "Sacred Flame": ("Święty płomień",),
    "Shocking Grasp": ("Porażający dotyk", "Porażający uścisk", "Porażający chwyt"),
    "Starry Wisp": ("Gwiezdny ognik", "Gwiezdny płomyk"),
    "Vicious Mockery": (
        "Złośliwe szyderstwo",
        "Jadowite szyderstwo",
        "Zjadliwa drwina",
    ),
    "Burning Hands": ("Płonące dłonie", "Płonące ręce"),
    "Chromatic Orb": ("Chromatyczna kula", "Barwna kula", "Kolorowa kula"),
    "Cure Wounds": ("Leczenie ran",),
    "Dissonant Whispers": ("Dysonansowe szepty", "Niepokojące szepty"),
    "Guiding Bolt": ("Naprowadzający pocisk", "Przewodni pocisk", "Kierujący pocisk"),
    "Healing Word": ("Uzdrawiające słowo", "Leczące słowo", "Słowo leczenia"),
    "Inflict Wounds": ("Zadanie ran", "Zadawanie ran"),
    "Magic Missile": ("Magiczny pocisk", "Magiczne pociski"),
    "Ray of Sickness": ("Promień choroby", "Promień mdłości"),
    "Thunderwave": ("Fala grzmotu", "Grzmiąca fala", "Fala gromu"),
    "Flaming Sphere": ("Płonąca kula", "Płonąca sfera", "Ognista sfera"),
    "Mind Spike": ("Kolec umysłu", "Kolec myśli"),
    "Moonbeam": ("Księżycowy promień", "Promień księżyca"),
    "Scorching Ray": ("Wypalający promień", "Palący promień", "Ognisty promień"),
    "Shatter": ("Łomot", "Roztrzaskanie"),
    "Spiritual Weapon": ("Duchowa broń", "Broń duchowa"),
    "Call Lightning": (
        "Wezwanie błyskawic",
        "Wezwanie błyskawicy",
        "Przywołanie błyskawic",
        "Przyzwanie błyskawic",
    ),
    "Fireball": ("Kula ognia", "Ognista kula"),
    "Lightning Bolt": ("Błyskawica", "Piorun"),
    "Mass Healing Word": (
        "Masowe uzdrawiające słowo",
        "Masowe leczące słowo",
        "Masowe słowo leczenia",
    ),
    "Spirit Guardians": ("Strażnicy duchowi", "Duchy strażnicze"),
    "Vampiric Touch": ("Wampiryczny dotyk", "Wampirzy dotyk"),
    "Blight": ("Uschnięcie", "Usychanie", "Uwiąd"),
    "Ice Storm": ("Burza lodowa", "Burza lodu"),
    "Cloudkill": ("Zabójcza chmura", "Śmiercionośna chmura", "Chmura śmierci"),
    "Cone of Cold": ("Stożek zimna", "Stożek mrozu"),
    "Flame Strike": ("Uderzenie płomieni", "Płomienne uderzenie", "Kolumna ognia"),
    "Insect Plague": ("Plaga owadów", "Plaga insektów"),
    "Mass Cure Wounds": ("Masowe leczenie ran",),
    "Chain Lightning": ("Łańcuch błyskawic", "Łańcuchowa błyskawica"),
    "Circle of Death": ("Krąg śmierci",),
    "Disintegrate": ("Dezintegracja",),
    "Freezing Sphere": (
        "Otiluke's Freezing Sphere",
        "Lodowa sfera",
        "Zamrażająca sfera",
        "Mroźna sfera",
        "Lodowa sfera Otiluke'a",
    ),
    "Harm": ("Krzywda", "Skrzywdzenie"),
    "Heal": ("Uzdrowienie",),
    "Sunbeam": ("Promień słońca", "Słoneczny promień"),
    "Delayed Blast Fireball": ("Opóźniona kula ognia", "Opóźniona ognista kula"),
    "Finger of Death": ("Palec śmierci",),
    "Fire Storm": ("Burza ognia", "Burza ogniowa", "Ognista burza"),
    "Incendiary Cloud": ("Zapalająca chmura", "Płonąca chmura", "Ognista chmura"),
    "Sunburst": ("Rozbłysk słońca", "Rozbłysk słoneczny", "Wybuch słońca"),
    "Mass Heal": ("Pełne uzdrowienie", "Masowe uzdrowienie"),
    "Meteor Swarm": ("Rój meteorów", "Deszcz meteorów"),
    "Power Word Heal": ("Słowo mocy: uzdrowienie", "Słowo mocy: uzdrów"),
    "Power Word Kill": ("Słowo mocy: śmierć", "Słowo mocy: zabij"),
}


def _words(name: str) -> str:
    """A name with case, accents, brackets and word order out of the way: a sheet may
    write "Święty płomień" or "Płomień Święty (sztuczka)"."""
    bare = re.sub(r"\(.*?\)", " ", name.casefold()).replace("ł", "l")
    plain = unicodedata.normalize("NFKD", bare).encode("ascii", "ignore").decode()
    return " ".join(sorted(re.findall(r"[a-z0-9]+", plain)))


_KEYS = {
    _words(written): spell.lower()
    for spell, others in NAMES.items()
    for written in (spell, *others)
}


@lru_cache(maxsize=4096)
def spell_key(name: str) -> str:
    """The key of a spell in a pack's table, from its English or Polish name. A name no
    pack knows gives a key no spell has."""
    words = _words(name)
    return _KEYS.get(words, f"?{words}")
