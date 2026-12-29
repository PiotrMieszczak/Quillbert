from dataclasses import replace

import pytest
from app.domain.combat import (
    Dice,
    Outcome,
    Posture,
    Roller,
    Setup,
    Side,
    fight_seed,
    run,
    simulate,
)
from app.domain.combat.engine import not_modelled
from app.domain.combat.model import Attack, Combatant
from app.domain.combat.samples import goblin, party, spike_setup
from app.domain.shared import ValidationFailed


def test_dice_parse_and_average():
    d = Dice.parse("2d8+4")
    assert (d.count, d.sides, d.bonus) == (2, 8, 4)
    assert d.average == 13
    assert str(Dice.parse("1d6-1")) == "1d6-1"
    assert Dice.parse("5").average == 5
    with pytest.raises(ValidationFailed):
        Dice.parse("two dice")


def test_crit_doubles_dice_not_bonus():
    lo = min(Roller(s).roll(Dice.parse("1d4+10"), crit=True) for s in range(200))
    assert lo == 12  # two dice, each at least 1, plus 10 once


def test_same_seed_same_fight():
    a = simulate(spike_setup(), 417)
    b = simulate(spike_setup(), 417)
    assert a.events == b.events
    assert a.outcome == b.outcome


def test_different_seeds_differ():
    logs = {tuple(e.text for e in simulate(spike_setup(), s).events) for s in range(20)}
    assert len(logs) > 10


def test_fight_seed_is_stable():
    assert fight_seed(7, 0) == 7 * 1_000_003
    assert fight_seed(7, 3) != fight_seed(7, 4)


def test_forecast_counts_add_up_and_repeat():
    f = run(spike_setup(), base_seed=42, fights=200)
    assert sum(c.n for c in f.counts.values()) == 200
    assert len(f.outcomes) == 200
    assert f.wins == sum(
        f.counts[o].n for o in (Outcome.CLEAN, Outcome.DROP, Outcome.DEATH)
    )
    for c in f.counts.values():
        assert 0 <= c.low <= c.n / 200 <= c.high <= 1
    again = run(spike_setup(), base_seed=42, fights=200)
    assert again.outcomes == f.outcomes
    assert [k.seed for k in again.kept] == [k.seed for k in f.kept]


def test_kept_fight_replays_identically():
    f = run(spike_setup(), base_seed=9, fights=100)
    worst = next(k for k in f.kept if k.label == "Worst")
    assert simulate(spike_setup(), worst.seed).outcome == worst.outcome


def test_party_beats_the_spike_encounter_most_of_the_time():
    f = run(spike_setup(), base_seed=1, fights=300)
    assert f.wins > 240


def test_conserve_spends_fewer_slots_than_blaze():
    conserve = run(spike_setup(Posture.CONSERVE), base_seed=3, fights=200)
    blaze = run(spike_setup(Posture.BLAZE), base_seed=3, fights=200)
    fireballs = lambda f: f.spent.get("Ilse: Fireball", 0)  # noqa: E731
    assert fireballs(blaze) > fireballs(conserve)


def test_pc_at_zero_makes_death_saves_and_monsters_die():
    weak = replace(party()[2], hp=1, ac=0)
    brute = Combatant(
        "ogre",
        "Ogre",
        Side.FOES,
        ac=30,
        hp=200,
        attacks=[Attack("Club", 20, Dice.parse("1d4"))],
    )
    fight = simulate(Setup([weak, brute]), 5)
    kinds = [e.kind for e in fight.events]
    assert "down" in kinds
    assert fight.outcome == Outcome.TPK
    # A monster at 0 HP dies at once.
    gob = goblin(1)
    killer = replace(party()[0], attacks=[Attack("Axe", 30, Dice.parse("20"))])
    fight = simulate(Setup([killer, gob]), 1)
    assert fight.outcome == Outcome.CLEAN
    assert any(e.kind == "death" and e.actor == "Goblin 1" for e in fight.events)


def test_each_turn_shows_up_to_three_scored_options():
    fight = simulate(spike_setup(), 11)
    actions = [e for e in fight.events if e.kind == "action" and e.options]
    assert actions
    assert all(1 <= len(e.options) <= 3 for e in actions)
    assert all(e.options[0].score >= e.options[-1].score for e in actions)


def test_not_modelled_lists_features_and_unknown_spells():
    items = not_modelled(spike_setup())
    assert "Grik: Redirect Attack" in items
    assert "Ilse: Shield" in items
    assert "Maren: Spiritual Weapon" not in items
    assert "opportunity attacks" in items


def test_setup_validation():
    with pytest.raises(ValidationFailed):
        Setup(party()).validate()  # no foes
    bad = replace(goblin(1), hp=0)
    with pytest.raises(ValidationFailed):
        Setup(party() + [bad]).validate()


def test_a_die_needs_sides_but_a_flat_number_needs_none() -> None:
    with pytest.raises(ValidationFailed):
        Dice.parse("1d0")
    assert Dice.parse("5").average == 5
