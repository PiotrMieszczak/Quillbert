"""Spells against turns worked out by hand (#295): the dice are scripted, so each number
below can be followed with the SRD open. 5.2.1 for 2024, 5.1 for 2014."""

import pytest
from app.domain.combat import Dice, Posture, Roller, Setup, Side, run
from app.domain.combat.engine import _Fight, not_modelled, simulate
from app.domain.combat.model import Attack, Combatant
from app.domain.combat.packs import DND_2014, DND_2024
from app.domain.combat.rules5e import E2014, E2024
from app.domain.combat.spells5e import SPELLS, SPELLS_2014


class Script(Roller):
    """Rolls the given dice in order; running out fails the test."""

    def __init__(self, *dice: int) -> None:
        self.dice = list(dice)

    def die(self, sides: int) -> int:
        value = self.dice.pop(0)
        assert 1 <= value <= sides
        return value


def caster(name: str, side: Side, spells: list[str], slots=None, **more) -> Combatant:
    values = {"ac": 15, "hp": 100, "level": 17, "is_pc": side == Side.PARTY}
    values |= {"spell_attack": 11, "spell_dc": 19, "spell_mod": 5}
    values |= {"spells": spells, "slots": slots or {}}
    return Combatant(name, name, side, **(values | more))


def foe(name: str, hp: int = 200, **more) -> Combatant:
    return Combatant(name, name, Side.FOES, ac=15, hp=hp, **more)


def stage(*combatants: Combatant, edition=E2024, dice=()) -> _Fight:
    fight = _Fight(Setup(list(combatants)), 1, edition)
    fight.round = 1
    fight.r = Script(*dice)
    return fight


@pytest.mark.parametrize(
    ("table", "name", "slot", "dice"),
    [
        (SPELLS, "fireball", 9, "14d6"),
        (SPELLS, "healing word", 3, "6d4"),
        (SPELLS_2014, "healing word", 3, "3d4"),
        (SPELLS, "disintegrate", 8, "16d6+40"),
        (SPELLS, "flame strike", 6, "12d6"),
        (SPELLS_2014, "flame strike", 6, "9d6"),
        (SPELLS, "ice storm", 5, "3d10+4d6"),
        (SPELLS_2014, "ice storm", 5, "3d8+4d6"),
        (SPELLS, "circle of death", 8, "12d8"),
        (SPELLS_2014, "circle of death", 8, "12d6"),
        (SPELLS, "spiritual weapon", 5, "4d8"),
        (SPELLS_2014, "spiritual weapon", 5, "2d8"),
        (SPELLS, "heal", 8, "90"),
        (SPELLS, "finger of death", 9, "7d8+30"),
        (SPELLS, "fire bolt", 0, "4d10"),
        (SPELLS, "eldritch blast", 0, "1d10"),
    ],
)
def test_a_slot_adds_what_the_spell_says(table, name, slot, dice) -> None:
    assert str(table[name].dice_at(17, slot)) == dice


def test_a_slot_can_add_darts_rays_and_targets() -> None:
    assert SPELLS["magic missile"].rays_at(17, 9) == 11
    assert SPELLS["scorching ray"].rays_at(17, 4) == 5
    assert SPELLS["eldritch blast"].rays_at(17) == 4
    assert SPELLS["chain lightning"].targets_at(8) == 6


def test_by_hand_fireball_from_a_level_9_slot() -> None:
    mira = caster("Mira", Side.PARTY, ["Kula ognia"], {9: 1})
    ogres = [foe(f"Ogre {n}", saves={"DEX": 2}) for n in (1, 2, 3)]
    # 14d6 of 4 = 56. Saves against DC 19: 17+2 passes and takes half, 16+2 does not.
    fight = stage(mira, *ogres, dice=[4] * 14 + [17, 16, 1])
    fight.turn(fight.s["Mira"])
    assert [fight.s[o.key].hp for o in ogres] == [172, 144, 144]
    assert fight.s["Mira"].slots == {9: 0}
    assert "Fireball at level 9" in fight.events[0].text
    assert fight.events[0].dice.startswith("14d6 = 56")


def test_by_hand_disintegrate_leaves_no_one_to_save() -> None:
    lich = caster("Lich", Side.FOES, ["Disintegrate"], {6: 1})
    borys = Combatant("Borys", "Borys", Side.PARTY, ac=18, hp=70, is_pc=True)
    # 10d6 of 3 + 40 = 70, and a failed save: exactly 0 HP, so dead, not dying.
    fight = stage(lich, borys, dice=[3] * 10 + [2])
    fight.turn(fight.s["Lich"])
    assert fight.s["Borys"].dead
    # A save takes nothing at all.
    fight = stage(lich, borys, dice=[3] * 10 + [19])
    fight.turn(fight.s["Lich"])
    assert fight.s["Borys"].hp == 70


@pytest.mark.parametrize(("edition", "at_start"), [(E2024, False), (E2014, True)])
def test_by_hand_spirit_guardians_hurt_on_the_foes_turn(edition, at_start) -> None:
    odran = caster("Odran", Side.PARTY, ["Strażnicy duchowi"], {5: 1}, ac=18)
    ogre = foe("Ogre", attacks=[Attack("Club", 5, Dice.parse("1d4"))])
    # A level 5 slot: 3d8 + 2d8. Five 6s = 30, halved by a save of 19 + 0.
    guardians, club = [6] * 5 + [19], [1]
    turns = guardians + club if at_start else club + guardians
    fight = stage(odran, ogre, edition=edition, dice=turns)
    fight.turn(fight.s["Odran"])
    assert fight.s["Ogre"].hp == 200  # nothing on the turn it is cast
    fight.turn(fight.s["Ogre"])
    assert fight.s["Ogre"].hp == 185
    assert not fight.r.dice
    hurt = next(e for e in fight.events if "hurts" in e.text)
    assert hurt.text == "Spirit Guardians hurts Ogre for 15."
    assert hurt.dice == "5d8 = 30 | WIS 19 vs DC 19 · saved · 15"


def test_by_hand_vampiric_touch_drains_and_goes_on_without_a_slot() -> None:
    mira = caster("Mira", Side.PARTY, ["Vampiric Touch"], {4: 1})
    # A level 4 slot: 4d6. 10 + 11 = 21 hits; four 5s = 20, and half comes back.
    fight = stage(mira, foe("Ogre"), dice=[10, 5, 5, 5, 5, 20] + [6] * 8)
    me = fight.s["Mira"]
    me.hp = 50
    fight.turn(me)
    assert (fight.s["Ogre"].hp, me.hp, me.slots) == (180, 60, {4: 0})
    # Again on the next turn, a critical hit: 8d6 = 48.
    fight.turn(me)
    assert (fight.s["Ogre"].hp, me.hp) == (132, 84)
    assert "uses Vampiric Touch again" in fight.events[-1].text
    assert fight.used == {"Mira: Vampiric Touch": 1}


def test_by_hand_a_spiritual_weapon_strikes_beside_the_action() -> None:
    spells = ["Spiritual Weapon", "Sacred Flame"]
    odran = caster("Odran", Side.PARTY, spells, {2: 1})
    # Weapon: 10+11 hits for 1d8+5 = 9. Sacred Flame: 4d8 = 16, save 1 fails.
    turn = [10, 4, 4, 4, 4, 4, 1]
    fight = stage(odran, foe("Ogre"), dice=turn * 2)
    fight.turn(fight.s["Odran"])
    assert fight.s["Ogre"].hp == 200 - 9 - 16
    fight.turn(fight.s["Odran"])
    assert fight.s["Ogre"].hp == 200 - 2 * (9 + 16)
    assert not fight.r.dice


def test_by_hand_mass_heal_is_shared_out() -> None:
    odran = caster("Odran", Side.PARTY, ["Mass Heal"], {9: 1})
    pcs = [caster(f"P{n}", Side.PARTY, [], hp=400) for n in (1, 2, 3)]
    fight = stage(odran, *pcs, foe("Ogre"))
    fight.s["P1"].hp, fight.s["P2"].hp, fight.s["P3"].hp = 0, 50, 100
    fight.turn(fight.s["Odran"])
    # 700: 400 for the one who is down, then 300 of the 350 the next one lacks.
    assert [fight.s[p.key].hp for p in pcs] == [400, 350, 100]


def test_power_word_kill_knows_its_limit() -> None:
    lich = caster("Lich", Side.FOES, ["Power Word Kill"], {9: 1})
    hero = Combatant("Hero", "Hero", Side.PARTY, ac=18, hp=100, is_pc=True)
    fight = stage(lich, hero)
    fight.turn(fight.s["Lich"])
    assert fight.s["Hero"].dead
    hero.hp = 101
    fight = stage(lich, hero, dice=[5] * 12)
    fight.turn(fight.s["Lich"])
    assert fight.s["Hero"].hp == 41
    # In 2014 it does nothing to them, so it is not cast.
    fight = stage(lich, hero, edition=E2014)
    fight.turn(fight.s["Lich"])
    assert fight.s["Lich"].slots == {9: 1}


def test_harm_in_2014_never_takes_the_last_hit_point() -> None:
    odran = caster("Odran", Side.PARTY, ["Harm"], {6: 1})
    fight = stage(odran, foe("Ogre", hp=30), edition=E2014, dice=[6] * 14 + [1])
    fight.turn(fight.s["Odran"])
    assert fight.s["Ogre"].hp == 1


@pytest.mark.parametrize(
    ("damage", "roll", "edition", "kept"),
    [
        (12, 7, E2024, True),  # DC 10: 7 + 3
        (12, 6, E2024, False),
        (44, 19, E2024, True),  # DC 22, half the damage
        (44, 18, E2024, False),
        (90, 20, E2014, False),  # DC 45 in 2014, 30 at most in 2024
        (90, 20, E2024, False),
    ],
)
def test_a_hit_asks_for_a_concentration_save(damage, roll, edition, kept) -> None:
    saves = {"CON": 3}
    odran = caster("Odran", Side.PARTY, ["Spirit Guardians"], {3: 1}, saves=saves)
    fight = stage(odran, foe("Ogre"), edition=edition, dice=[roll])
    me = fight.s["Odran"]
    fight.turn(me)
    parts: list[str] = []
    fight.damage(me, damage, False, parts)
    assert bool(me.focus) is kept
    assert bool(parts) is kept
    assert (fight.events[-1].text == "Odran’s Spirit Guardians ends.") is not kept


def test_the_cap_on_the_save_is_30_in_2024_only() -> None:
    for edition, kept in ((E2024, True), (E2014, False)):
        saves = {"CON": 12}
        odran = caster("O", Side.PARTY, ["Spirit Guardians"], {3: 1}, saves=saves)
        fight = stage(odran, foe("Ogre"), edition=edition, dice=[18])
        fight.turn(fight.s["O"])
        fight.damage(fight.s["O"], 80, False, [])
        assert bool(fight.s["O"].focus) is kept


def test_going_down_ends_concentration() -> None:
    odran = caster("Odran", Side.PARTY, ["Spirit Guardians"], {3: 1})
    fight = stage(odran, foe("Ogre"))
    fight.turn(fight.s["Odran"])
    fight.damage(fight.s["Odran"], 100, False, [])
    assert fight.s["Odran"].down and not fight.s["Odran"].held


def test_nobody_holds_two_concentration_spells(monkeypatch) -> None:
    names = [s.name for s in SPELLS.values() if s.concentration] + ["Sacred Flame"]
    slots = {level: 2 for level in range(1, 10)}
    seen = 0

    def watch(self, *args, **kwargs):
        nonlocal seen
        for st in self.s.values():
            focus = [h for h in st.held if h.cast.spell.concentration]
            assert len(focus) <= 1
            seen += len(focus)

    monkeypatch.setattr(_Fight, "log", watch)
    party = [caster(f"P{n}", Side.PARTY, names, slots, hp=300) for n in range(3)]
    axe = [Attack("Axe", 11, Dice.parse("3d10+7"))]
    foes = [foe(f"Giant {n}", 400, attacks=axe) for n in range(4)]
    foes.append(caster("Lich", Side.FOES, names, slots, hp=300))
    for edition in (E2024, E2014):
        for seed in range(30):
            simulate(Setup(party + foes, Posture.BLAZE), seed, edition=edition)
    assert seen > 100


def test_foes_cast_their_best_and_do_not_save_slots() -> None:
    lich = caster("Lich", Side.FOES, ["Fire Bolt", "Fireball"], {3: 1, 5: 1}, hp=300)
    heroes = [caster(f"P{n}", Side.PARTY, ["Fire Bolt"], hp=90) for n in (1, 2, 3)]
    fight = simulate(Setup([lich, *heroes], Posture.CONSERVE), 4)
    cast = [e.text for e in fight.events if e.actor == "Lich"]
    assert "Fireball at level 5" in cast[0]
    assert run(Setup([lich, *heroes]), 4, fights=50).spent["Lich: Fireball"] > 1


def test_a_2014_table_has_only_the_spells_of_its_own_srd() -> None:
    mira = caster("Mira", Side.PARTY, ["Chromatic Orb", "Fire Bolt"], {1: 4})
    setup = Setup([mira, foe("Ogre")])
    assert "Mira: Chromatic Orb" in not_modelled(setup, E2014)
    assert "Mira: Chromatic Orb" not in not_modelled(setup, E2024)
    assert DND_2014.left_out(setup) == ["Mira"]
    assert DND_2024.left_out(setup) == []


def test_weaker_healing_never_wins_more_fights() -> None:
    """Foes used to leave alone anyone nearly down, so a smaller heal won more."""
    borys = Combatant("B", "Borys", Side.PARTY, ac=20, hp=180, is_pc=True)
    borys.attacks, borys.multiattack = [Attack("Sword", 11, Dice.parse("2d6+5"))], 3
    fire = caster("M", Side.PARTY, ["Fireball", "Fire Bolt"], {3: 3, 5: 2, 9: 1})
    heal = caster("O", Side.PARTY, ["Healing Word", "Sacred Flame"], {1: 4, 2: 3, 3: 3})
    claws = [Attack("Claws", 12, Dice.parse("2d10+7"))]
    foes = [foe(f"Drake {n}", 200, attacks=claws, multiattack=2) for n in (1, 2, 3)]
    setup = Setup([borys, fire, heal, *foes])
    wins = [run(setup, 7, fights=400, pack=p).wins for p in (DND_2014, DND_2024)]
    assert 40 < wins[0] <= wins[1] + 12
