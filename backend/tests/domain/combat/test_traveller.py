"""The Traveller pack against fights worked out by hand: the dice are scripted, so each
number below can be followed with the rules open (#284)."""

import re

import pytest
from app.domain.combat import Dice, Outcome, Setup, Side, run
from app.domain.combat.engine import simulate as simulate_5e
from app.domain.combat.packs import DND_2014, DND_2024, TRAVELLER_2E
from app.domain.combat.samples import spike_setup
from app.domain.combat.traveller import (
    Fighter,
    Weapon,
    _Fight,
    damage_dice,
    modifier,
    simulate,
)
from app.domain.shared import ValidationFailed


class Script:
    """Rolls the given dice in order; running out fails the test."""

    def __init__(self, *dice: int) -> None:
        self.dice = list(dice)

    def die(self, sides: int) -> int:
        return self.dice.pop(0)

    def roll(self, dice: Dice, crit: bool = False) -> int:
        return max(0, sum(self.die(dice.sides) for _ in range(dice.count)) + dice.bonus)


def fighter(name: str, side: Side, stats: tuple[int, int, int], **more) -> Fighter:
    strength, dexterity, endurance = stats
    more.setdefault("is_pc", side == Side.PARTY)
    return Fighter(name.lower(), name, side, strength, dexterity, endurance, **more)


def fight(lena: Fighter, raider: Fighter, *dice: int):
    f = _Fight(Setup([lena, raider]), seed=1)
    f.r = Script(*dice)
    result = f.run()
    assert not f.r.dice, "dice left over"
    return result, f.s


AUTOPISTOL = Weapon("Autopistol", 1, damage_dice("3D-3"))


@pytest.mark.parametrize(
    ("score", "dm"),
    [(0, -3), (1, -2), (2, -2), (3, -1), (5, -1), (6, 0), (8, 0), (9, 1), (12, 2)]
    + [(15, 3), (18, 3)],
)
def test_characteristic_dms(score: int, dm: int) -> None:
    assert modifier(score) == dm


def test_damage_is_read_as_traveller_writes_it() -> None:
    assert damage_dice("3D-3") == Dice(3, 6, -3)
    assert damage_dice(" 2d6 + 2 ") == Dice(2, 6, 2)
    assert damage_dice("D3") == Dice(1, 3, 0)
    assert damage_dice("5") == Dice(bonus=5)
    for bad in ("", "0D", "1DD", "2D 3", "2d8", "lots"):
        with pytest.raises(ValidationFailed):
            damage_dice(bad)


def test_by_hand_a_shot_through_armour_spills_past_endurance() -> None:
    # Lena, DEX 10 (+1): initiative 4+4+1-8 = 1. Raider, DEX 7: 3+4-8 = -1.
    lena = fighter("Lena", Side.PARTY, (7, 10, 8), weapons=[AUTOPISTOL])
    raider = fighter("Raider", Side.FOES, (6, 7, 5), protection=2)
    result, state = fight(
        lena,
        raider,
        *(4, 4, 3, 4),
        # Lena: 5+3 +2 = 10, Effect 2. 3D-3 of 5,4,4 = 10; 10+2-2 = 10 damage.
        # END 5 to 0, the other 5 off DEX (7, the higher) to 2.
        *(5, 3, 5, 4, 4),
        # Raider, untrained and bare-handed: 5+5 -3 +0 (STR) = 7. A miss.
        *(5, 5),
        # Lena: 6+4 +2 = 12, Effect 4. 3D-3 of 1,1,1 = 0; 0+4-2 = 2.
        # END is gone, STR 6 is now the higher: 6 to 4.
        *(6, 4, 1, 1, 1),
        # Raider: STR 4 (-1) and DEX 2 (-2), so 5+5 -3 -1 = 6. A miss.
        *(5, 5),
        # Lena: 4+4 +2 = 10, Effect 2. 6,2,2 -3 = 7; 7+2-2 = 7. STR 4 to 0, DEX 2 to 0.
        *(4, 4, 6, 2, 2),
    )
    assert result.order == [("lena", 1), ("raider", -1)]
    assert (result.outcome, result.rounds) == (Outcome.CLEAN, 3)
    hit = result.events[1]
    assert (
        hit.text == "Lena hits Raider with Autopistol for 10 (END 5 to 0, DEX 7 to 2)."
    )
    assert hit.dice == (
        "2D 8 + 2 = 10 vs 8 · Effect 2 · 3D-3 10 + 2 - 2 Protection = 10"
    )
    assert result.events[3].text.endswith("(STR 6 to 4).")
    assert state["raider"].dead
    assert result.events[-1].text == "Raider dies."


def test_by_hand_a_melee_hit_adds_strength_and_a_great_hit_beats_any_armour() -> None:
    # Bruiser, STR 12 (+2), DEX 6; Blade 1. Initiative 6+6+0-8 = 4 against 1+1-8 = -6.
    blade = Weapon("Blade", 1, damage_dice("2D"), melee=True)
    lena = fighter("Lena", Side.PARTY, (12, 6, 7), weapons=[blade])
    raider = fighter("Raider", Side.FOES, (7, 7, 1), protection=20)
    f = _Fight(Setup([lena, raider]), seed=1)
    order = Script(6, 6, 1, 1)
    f.r = order
    assert f.initiative() == [("lena", 4), ("raider", -6)]
    # 6+5 +1 +2 = 14, Effect 6. 2D of 1,2 = 3; 3 + 6 + 2 STR - 20 is below 1, so 1.
    f.r = Script(6, 5, 1, 2)
    f.turn(f.s["lena"])
    assert f.events[-1].text == "Lena hits Raider with Blade for 1 (END 1 to 0)."
    assert f.events[-1].dice.endswith("2D 3 + 6 + 2 STR - 20 Protection = 1")
    # 3+3 +3 = 9, Effect 1: under 6, so the armour takes all of it.
    f.r = Script(3, 3, 1, 2)
    f.turn(f.s["lena"])
    assert f.events[-1].text == "Lena hits Raider with Blade, but the armour holds."
    assert f.s["raider"].hp == 14


def test_by_hand_a_pc_falls_unconscious_and_the_party_loses() -> None:
    # Both start at DM 0 on initiative: 1+1-8 = -6 for Tomas, 3+3-8 = -2 for the raider.
    rifle = Weapon("Rifle", 2, damage_dice("3D"))
    tomas = fighter("Tomas", Side.PARTY, (6, 8, 7))
    raider = fighter("Raider", Side.FOES, (7, 7, 7), weapons=[rifle])
    result, state = fight(
        tomas,
        raider,
        *(1, 1, 3, 3),
        # Raider: 4+4 +2 = 10, Effect 2. 3D of 5,5,4 = 14; 16 damage: END 7 to 0, DEX 8
        # to 0, and the last 1 off STR: 6 to 5. DEX is 0, so Tomas is out but alive.
        *(4, 4, 5, 5, 4),
    )
    assert result.events[1].text == (
        "Raider hits Tomas with Rifle for 16 (END 7 to 0, DEX 8 to 0, STR 6 to 5)."
    )
    assert result.events[2].text == "Tomas falls unconscious."
    assert (state["tomas"].status, state["tomas"].hp) == ("down", 5)
    assert result.outcome == Outcome.TPK
    assert result.first_death_round is None
    assert result.pc_damage == 16


def test_a_forecast_names_its_pack_and_repeats() -> None:
    party = [
        fighter("Lena", Side.PARTY, (7, 10, 8), weapons=[AUTOPISTOL], protection=3)
    ]
    foes = [fighter("Raider", Side.FOES, (7, 7, 7), weapons=[AUTOPISTOL])]
    setup = Setup(party + foes)
    first = run(setup, 42, fights=200, pack=TRAVELLER_2E)
    assert first == run(setup, 42, fights=200, pack=TRAVELLER_2E)
    assert first.pack == "traveller-2e-slim"
    assert sum(c.n for c in first.counts.values()) == 200
    assert "cover and aiming" in first.not_modelled
    assert simulate(setup, 9).events == simulate(setup, 9).events


def test_the_better_armed_side_wins_more_often() -> None:
    def wins(weapon: Weapon) -> int:
        party = [fighter("Lena", Side.PARTY, (7, 7, 7), weapons=[weapon])]
        foes = [fighter("Raider", Side.FOES, (7, 7, 7), weapons=[AUTOPISTOL])]
        return run(Setup(party + foes), 5, fights=400, pack=TRAVELLER_2E).wins

    assert wins(Weapon("Rifle", 3, damage_dice("3D"))) > wins(AUTOPISTOL) + 40


def test_d_and_d_2014_heals_less_and_2024_is_unchanged() -> None:
    setup = spike_setup()
    assert DND_2024.simulate(setup, 3).events == simulate_5e(setup, 3).events
    f = run(setup, 42, fights=50, pack=DND_2014)
    assert f.pack == "dnd5e-2014-slim"
    healed = [
        event.dice
        for seed in range(60)
        for event in DND_2014.simulate(setup, seed).events
        if "Healing Word" in event.text
    ]
    assert healed
    assert all(re.match(r"\dd4\+4 =", dice) for dice in healed)
