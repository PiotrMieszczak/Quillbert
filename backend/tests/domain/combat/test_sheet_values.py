"""A fight on the values a Polish sheet gives (#294), and the encounter that showed they
were misread."""

import pytest
from app.domain.combat import Dice, Posture, Roller, run, setup_from
from app.domain.combat.engine import fighter
from app.domain.combat.packs import DND_2024
from app.domain.combat.spells5e import NAMES, SPELLS, spell_key
from app.domain.shared import ValidationFailed

SLOTS = {str(level): n for level, n in enumerate([4, 3, 3, 3, 2, 1, 1, 1, 1], 1)}


def _saves(*values: int) -> dict[str, int]:
    return dict(zip(("STR", "DEX", "CON", "INT", "WIS", "CHA"), values, strict=True))


def _attack(name: str, to_hit: int, damage: str) -> dict:
    return {"name": name, "to_hit": to_hit, "damage": damage}


PARTY = [
    {
        "name": "Borys",
        "ac": 20,
        "hp": 180,
        "level": 17,
        "initiative": 2,
        "saves": _saves(11, 2, 4, 0, 1, 0),
        "multiattack": 3,
        "attacks": [
            _attack("Wielki miecz", 11, "2d6+5"),
            _attack("Ciężka kusza", 8, "1d10+2"),
        ],
    },
    {
        "name": "Mira",
        "ac": 15,
        "hp": 104,
        "level": 17,
        "initiative": 2,
        "saves": _saves(-1, 2, 3, 11, 2, 0),
        "attacks": [
            _attack("Promień mrozu", 11, "4d8"),
            _attack("Sztylet", 8, "1d4+2"),
        ],
        "spells": ["Kula ognia", "Dezintegracja", "Życzenie", "Promień mrozu"],
        "slots": SLOTS,
        "spell_attack": 11,
        "spell_dc": 19,
        "spell_mod": 5,
    },
    {
        "name": "Odran",
        "ac": 18,
        "hp": 139,
        "level": 17,
        "saves": _saves(2, 0, 4, 0, 11, 1),
        "attacks": [
            _attack("Młot bojowy", 8, "1d8+2"),
            _attack("Płomień Święty", 19, "4d8"),
        ],
        "spells": [
            "Leczenie ran",
            "Uzdrawiające słowo",
            "Strażnicy duchowi",
            "Uzdrowienie",
            "Pełne uzdrowienie",
            "Wskrzeszenie",
        ],
        "slots": SLOTS,
        "spell_attack": 11,
        "spell_dc": 19,
        "spell_mod": 5,
    },
]
FOES = [
    {"name": "Smok", "ac": 19, "hp": 300, "multiattack": 3}
    | {"attacks": [_attack("Pazury", 13, "2d10+7")]},
    {"name": "Rycerz", "count": 2, "ac": 18, "hp": 150, "multiattack": 2}
    | {"attacks": [_attack("Miecz", 10, "2d8+5")]},
]


def _setup():
    party = [c | {"side": "party", "is_pc": True} for c in PARTY]
    return setup_from(party + [f | {"side": "foes"} for f in FOES], Posture.STEADY)


def test_the_reported_party_wins_most_fights() -> None:
    forecast = run(_setup(), base_seed=2038018587)
    assert forecast.wins > 700
    assert forecast.left_out == ["Mira", "Odran"]
    assert "Mira: Życzenie" in forecast.not_modelled
    # Rolled from the attack list, so it is not left out.
    assert "Mira: Promień mrozu" not in forecast.not_modelled


def test_a_save_spell_in_the_attack_list_is_cast_not_rolled_to_hit() -> None:
    odran = fighter(PARTY[2] | {"side": "party"})
    assert [a.name for a in odran.attacks] == ["Młot bojowy"]
    assert odran.spells[-1] == "Płomień Święty"
    # Without spellcasting there is no DC to save against, so it stays as written.
    acolyte = {"name": "A", "side": "foes", "ac": 10, "hp": 9}
    kept = fighter(acolyte | {"attacks": [_attack("Sacred Flame", 4, "1d8")]})
    assert [a.name for a in kept.attacks] == ["Sacred Flame"]


def test_every_spell_has_a_polish_name() -> None:
    assert {spell_key(name) for name in NAMES} == set(SPELLS)
    for spell, polish in NAMES.items():
        assert {spell_key(name) for name in polish} == {spell.lower()}


@pytest.mark.parametrize(
    "written", ["Płomień Święty", "swiety plomien", " ŚWIĘTY PŁOMIEŃ (sztuczka) "]
)
def test_a_spell_is_known_however_it_is_written(written: str) -> None:
    assert spell_key(written) == "sacred flame"
    assert spell_key("Życzenie") not in SPELLS


@pytest.mark.parametrize(
    ("text", "read", "average"),
    [
        ("2k6+5", "2d6+5", 12),
        ("3d6+4d6", "7d6", 24.5),
        ("1d8+5+2d6", "1d8+2d6+5", 16.5),
        ("10-1d4", None, 0),
        ("2d6 5", None, 0),
        ("", None, 0),
        ("30d6+30d8", None, 0),
    ],
)
def test_dice_of_more_than_one_kind(text: str, read: str | None, average: float):
    if read is None:
        with pytest.raises(ValidationFailed):
            Dice.parse(text)
        return
    dice = Dice.parse(text)
    assert (str(dice), dice.average) == (read, average)
    assert Dice.parse(str(dice)) == dice


def test_a_crit_doubles_every_kind_of_dice() -> None:
    dice = Dice.parse("1d4+1d6+10")
    rolls = {Roller(seed).roll(dice, crit=True) for seed in range(3000)}
    assert (min(rolls), max(rolls)) == (14, 30)


def test_the_2014_pack_and_the_check_read_polish_names_too() -> None:
    DND_2024.check(_setup())
    healer = PARTY[2] | {"attacks": [], "spells": ["Uzdrawiające słowo"]}
    only = [healer | {"side": "party", "is_pc": True}, FOES[0] | {"side": "foes"}]
    with pytest.raises(ValidationFailed, match="Odran has nothing to fight with"):
        DND_2024.check(setup_from(only, Posture.STEADY))
