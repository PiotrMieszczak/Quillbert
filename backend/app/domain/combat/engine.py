"""One fight, round by round. Deterministic: the seed and the setup decide every roll
and every choice (ADR-0038). No model call ever reaches this module (BND-001's spirit:
the numbers are computed, not written)."""

from dataclasses import dataclass, field
from enum import StrEnum

from app.domain.combat import rules5e
from app.domain.combat.dice import Dice, Roller
from app.domain.combat.model import Combatant, Posture, Setup, Side
from app.domain.combat.rules5e import Kind, Spell

ENGINE_VERSION = "0.1"
MAX_ROUNDS = 20
TOP_OPTIONS = 3


class Outcome(StrEnum):
    CLEAN = "clean"  # party wins, no PC dropped
    DROP = "drop"  # party wins, someone dropped, everyone lives
    DEATH = "death"  # party wins, a PC died
    TPK = "tpk"  # every PC is down or dead
    STALLED = "stalled"  # neither side won by the round cap


@dataclass(frozen=True)
class Option:
    label: str
    score: float


@dataclass(frozen=True)
class Event:
    round: int
    actor: str
    text: str
    dice: str = ""
    options: tuple[Option, ...] = ()
    kind: str = "action"  # action | down | death | fled | save | stable | heal
    # Every combatant's HP and status right after this event, for the replay's spine.
    state: tuple[tuple[str, int, str], ...] = ()


@dataclass
class _State:
    c: Combatant
    hp: int
    slots: dict[int, int]
    fails: int = 0
    successes: int = 0
    stable: bool = False
    dead: bool = False
    fled: bool = False
    dropped: bool = False
    died_round: int | None = None

    @property
    def standing(self) -> bool:
        return self.hp > 0 and not self.dead and not self.fled

    @property
    def down(self) -> bool:
        return self.hp == 0 and not self.dead and not self.fled

    @property
    def status(self) -> str:
        if self.dead:
            return "dead"
        if self.fled:
            return "fled"
        if self.down:
            return "stable" if self.stable else "down"
        return "ok"


@dataclass
class Fight:
    seed: int
    outcome: Outcome
    rounds: int
    events: list[Event]
    final: dict[str, dict]
    pc_damage: int
    first_death_round: int | None
    used: dict[str, int] = field(default_factory=dict)
    # Initiative order: (combatant key, initiative total).
    order: list[tuple[str, int]] = field(default_factory=list)


def _save_bonus(c: Combatant, ability: str | None) -> int:
    return c.saves.get(ability or "", 0)


def _spell_dice(s: Spell, caster: Combatant) -> Dice:
    if s.name == "Eldritch Blast":
        return s.dice
    return s.dice_at(caster.level)


def _rays(s: Spell, caster: Combatant) -> int:
    return (
        rules5e.eldritch_beams(caster.level) if s.name == "Eldritch Blast" else s.rays
    )


def _p_hit(to_hit: int, ac: int) -> float:
    need = ac - to_hit
    return min(0.95, max(0.05, (21 - need) / 20))


def _p_fail(save: int, dc: int) -> float:
    return min(0.95, max(0.05, (dc - save - 1) / 20))


def _vs(roll: int, bonus: int, ac: int) -> str:
    return f"d20 {roll} + {bonus} = {roll + bonus} vs AC {ac}"


def _saved(
    who: str, ability: str | None, total: int, dc: int, ok: bool, dmg: int
) -> str:
    result = "saved" if ok else "failed"
    return f"{who}{ability} {total} vs DC {dc} · {result} · {dmg}".strip()


class _Fight:
    def __init__(self, setup: Setup, seed: int) -> None:
        self.setup = setup
        self.seed = seed
        self.r = Roller(seed)
        self.s = {c.key: _State(c, c.hp, dict(c.slots)) for c in setup.combatants}
        self.events: list[Event] = []
        self.round = 0
        self.pc_damage = 0
        self.used: dict[str, int] = {}
        # Drops and deaths caused by an action are logged after the action itself.
        self._after: list[Event] | None = None
        self.order: list[tuple[str, int]] = []

    # --- the sides ------------------------------------------------------------
    def side(self, side: Side) -> list[_State]:
        return [st for st in self.s.values() if st.c.side == side]

    def enemies(self, st: _State) -> list[_State]:
        other = Side.FOES if st.c.side == Side.PARTY else Side.PARTY
        return [e for e in self.side(other) if e.standing]

    def allies(self, st: _State) -> list[_State]:
        return [a for a in self.side(st.c.side) if not a.dead and not a.fled]

    def party_out(self) -> bool:
        return not any(st.standing for st in self.side(Side.PARTY))

    def foes_out(self) -> bool:
        return not any(st.standing for st in self.side(Side.FOES))

    def log(
        self, actor: str, text: str, dice: str = "", options=(), kind="action"
    ) -> None:
        state = tuple((k, st.hp, st.status) for k, st in self.s.items())
        event = Event(self.round, actor, text, dice, tuple(options), kind, state)
        if self._after is not None and kind in ("down", "death"):
            self._after.append(event)
        else:
            self.events.append(event)

    # --- the run --------------------------------------------------------------
    def run(self) -> Fight:
        order = []
        for c in self.setup.combatants:
            roll = self.r.d20()
            order.append((roll + c.initiative, c.initiative, c.key, roll))
        order.sort(key=lambda t: (-t[0], -t[1], t[2]))
        self.order = [(k, total) for total, _, k, _ in order]
        self.round = 0
        self.log(
            "",
            "Initiative: "
            + ", ".join(f"{self.s[k].c.name} {total}" for total, _, k, _ in order),
            kind="save",
        )
        while self.round < MAX_ROUNDS and not self.party_out() and not self.foes_out():
            self.round += 1
            for _, _, key, _ in order:
                st = self.s[key]
                if self.party_out() or self.foes_out():
                    break
                if st.dead or st.fled:
                    continue
                if st.down:
                    if st.c.is_pc and not st.stable:
                        self.death_save(st)
                    continue
                self.turn(st)
        return self.result()

    def result(self) -> Fight:
        pcs = self.side(Side.PARTY)
        if self.foes_out():
            if any(p.dead for p in pcs):
                outcome = Outcome.DEATH
            elif any(p.dropped for p in pcs):
                outcome = Outcome.DROP
            else:
                outcome = Outcome.CLEAN
        elif self.party_out():
            outcome = Outcome.TPK
        else:
            outcome = Outcome.STALLED
        deaths = [p.died_round for p in pcs if p.died_round is not None]
        final = {
            k: {
                "hp": st.hp,
                "max": st.c.hp,
                "dead": st.dead,
                "fled": st.fled,
                "down": st.down,
                "slots": st.slots,
            }
            for k, st in self.s.items()
        }
        return Fight(
            self.seed,
            outcome,
            self.round,
            self.events,
            final,
            self.pc_damage,
            min(deaths) if deaths else None,
            self.used,
            self.order,
        )

    # --- a creature's turn ----------------------------------------------------
    def turn(self, st: _State) -> None:
        if self.morale(st):
            return
        bonus = self.bonus_heal(st)
        options = self.options(st, slots_spent=bonus)
        if not options:
            return
        options.sort(key=lambda o: (-o[0], o[1]))
        best = options[0]
        shown = [
            Option(label, round(score, 1)) for score, label, _ in options[:TOP_OPTIONS]
        ]
        self.act(best[2], shown)

    def act(self, fn, shown) -> None:
        self._after = []
        try:
            fn(shown)
        finally:
            after, self._after = self._after, None
            self.events.extend(after)

    def morale(self, st: _State) -> bool:
        """A foe that is not a PC flees when badly hurt and half its side is out."""
        if st.c.side != Side.FOES or st.c.is_pc:
            return False
        side = self.side(Side.FOES)
        out = sum(1 for f in side if not f.standing)
        if st.hp > st.c.hp / 4 or out * 2 < len(side):
            return False
        roll = self.r.d20()
        total = roll + st.c.saves.get("WIS", 0)
        if total >= 10:
            return False
        st.fled = True
        self.log(
            st.c.name,
            f"{st.c.name} breaks and flees.",
            f"Morale: d20 {roll} + WIS = {total} vs 10",
            kind="fled",
        )
        return True

    # --- choosing ---------------------------------------------------------------
    def resource_cost(self, st: _State, level: int) -> float:
        if level == 0 or st.c.side == Side.FOES:
            return 0.0
        posture = self.setup.posture
        if posture == Posture.BLAZE:
            return 0.0
        emergency = any(a.down for a in self.allies(st)) or st.hp <= st.c.hp / 2
        if posture == Posture.CONSERVE and not emergency:
            return 1e6
        return 4.0 * level

    def has_slot(self, st: _State, level: int) -> int | None:
        """The lowest slot that can cast a spell of `level`, or None."""
        if level == 0:
            return 0
        for lvl in sorted(st.slots):
            if lvl >= level and st.slots[lvl] > 0:
                return lvl
        return None

    def target_value(self, target: _State, expected: float) -> float:
        dealt = min(expected, target.hp)
        kill = 0.6 * target.hp if expected >= target.hp else 0.0
        threat = (
            sum(a.damage.average * _p_hit(a.to_hit, 15) for a in target.c.attacks[:1])
            * target.c.multiattack
        )
        return dealt + kill + 0.25 * threat

    def options(self, st: _State, slots_spent: bool) -> list:
        out = []
        enemies = self.enemies(st)
        for target in enemies:
            for a in st.c.attacks:
                each = _p_hit(a.to_hit, target.c.ac) * a.damage.average
                expected = each * st.c.multiattack
                label = f"{a.name} → {target.c.name}"
                out.append(
                    (
                        self.target_value(target, expected),
                        label,
                        self._attack_fn(st, a, target),
                    )
                )
        for name in st.c.spells:
            spell = rules5e.known(name)
            if spell is None or spell.bonus_action:
                continue
            if spell.level and slots_spent:
                continue  # one slot per turn (2024)
            slot = self.has_slot(st, spell.level)
            if slot is None:
                continue
            cost = self.resource_cost(st, spell.level)
            if cost >= 1e6:
                continue
            if spell.kind == Kind.HEAL:
                for ally in self.allies(st):
                    value = self.heal_value(st, spell, ally)
                    if value > 0:
                        out.append(
                            (
                                value - cost,
                                f"{spell.name} → {ally.c.name}",
                                self._heal_fn(st, spell, slot, ally),
                            )
                        )
                continue
            if spell.area:
                targets = sorted(enemies, key=lambda e: (-e.hp, e.c.key))[
                    : rules5e.AREA_TARGETS
                ]
                if not targets:
                    continue
                value = sum(self.spell_expected(st, spell, t) for t in targets)
                label = f"{spell.name} → {len(targets)} creatures"
                out.append(
                    (value - cost, label, self._spell_fn(st, spell, slot, targets))
                )
            else:
                for target in enemies:
                    value = self.target_value(
                        target, self.spell_expected(st, spell, target)
                    )
                    out.append(
                        (
                            value - cost,
                            f"{spell.name} → {target.c.name}",
                            self._spell_fn(st, spell, slot, [target]),
                        )
                    )
        return out

    def spell_expected(self, st: _State, spell: Spell, target: _State) -> float:
        dice = _spell_dice(spell, st.c)
        rays = _rays(spell, st.c)
        if spell.kind == Kind.AUTO:
            per = dice.average
        elif spell.kind == Kind.ATTACK:
            per = _p_hit(st.c.spell_attack, target.c.ac) * dice.average
        else:
            p = _p_fail(_save_bonus(target.c, spell.save), st.c.spell_dc)
            per = dice.average * (p + (1 - p) * (0.5 if spell.half_on_save else 0))
        return min(per * rays, target.hp) if not spell.area else min(per, target.hp)

    def heal_value(self, st: _State, spell: Spell, ally: _State) -> float:
        heal = spell.dice.average + (st.c.spell_mod if spell.add_mod else 0)
        missing = ally.c.hp - ally.hp
        if ally.down and ally.c.is_pc:
            return 40.0 + heal
        if ally.hp <= ally.c.hp / 4 and missing > 0:
            return min(heal, missing) * 0.9
        return 0.0

    def bonus_heal(self, st: _State) -> bool:
        """Healing Word on a downed ally, as a bonus action, before the action."""
        for name in st.c.spells:
            spell = rules5e.known(name)
            if spell is None or not spell.bonus_action or spell.kind != Kind.HEAL:
                continue
            slot = self.has_slot(st, spell.level)
            if slot is None or self.resource_cost(st, spell.level) >= 1e6:
                continue
            downed = [a for a in self.allies(st) if a.down and a.c.is_pc]
            if not downed:
                continue
            target = sorted(downed, key=lambda a: (a.fails * -1, a.c.key))[0]
            self.act(
                self._heal_fn(st, spell, slot, target),
                [
                    Option(
                        f"{spell.name} → {target.c.name}",
                        round(self.heal_value(st, spell, target), 1),
                    )
                ],
            )
            return True
        return False

    # --- doing ------------------------------------------------------------------
    def _attack_fn(self, st: _State, a, target: _State):
        def act(shown):
            parts, total = [], 0
            for i in range(st.c.multiattack):
                if not target.standing:
                    break
                roll = self.r.d20()
                crit = roll == 20
                hit = crit or (roll != 1 and roll + a.to_hit >= target.c.ac)
                if hit:
                    dmg = self.r.roll(a.damage, crit)
                    total += dmg
                    parts.append(
                        f"{_vs(roll, a.to_hit, target.c.ac)}"
                        f" · {'crit' if crit else 'hit'} · {a.damage} = {dmg}"
                    )
                    self.damage(target, dmg, crit, st)
                else:
                    parts.append(f"{_vs(roll, a.to_hit, target.c.ac)} · miss")
            verb = (
                f"hits {target.c.name} for {total}"
                if total
                else f"misses {target.c.name}"
            )
            self.log(
                st.c.name,
                f"{st.c.name} uses {a.name} and {verb}.",
                " | ".join(parts),
                shown,
            )

        return act

    def _spell_fn(self, st: _State, spell: Spell, slot: int, targets: list[_State]):
        def act(shown):
            self.spend(st, spell, slot)
            dice = _spell_dice(spell, st.c)
            parts, names = [], []
            if spell.area:
                rolled = self.r.roll(dice)
                parts.append(f"{dice} = {rolled}")
                for t in targets:
                    save = self.r.d20() + _save_bonus(t.c, spell.save)
                    ok = save >= st.c.spell_dc
                    dmg = (rolled // 2 if spell.half_on_save else 0) if ok else rolled
                    parts.append(
                        _saved(f"{t.c.name} ", spell.save, save, st.c.spell_dc, ok, dmg)
                    )
                    names.append(t.c.name)
                    self.damage(t, dmg, False, st)
            else:
                t = targets[0]
                names.append(t.c.name)
                for _ in range(_rays(spell, st.c)):
                    if not t.standing:
                        break
                    if spell.kind == Kind.AUTO:
                        dmg = self.r.roll(dice)
                        parts.append(f"{dice} = {dmg}")
                        self.damage(t, dmg, False, st)
                    elif spell.kind == Kind.ATTACK:
                        roll = self.r.d20()
                        crit = roll == 20
                        hit = crit or (roll != 1 and roll + st.c.spell_attack >= t.c.ac)
                        if hit:
                            dmg = self.r.roll(dice, crit)
                            parts.append(
                                f"{_vs(roll, st.c.spell_attack, t.c.ac)} · hit"
                                f" · {dice} = {dmg}"
                            )
                            self.damage(t, dmg, crit, st)
                        else:
                            parts.append(
                                f"{_vs(roll, st.c.spell_attack, t.c.ac)} · miss"
                            )
                    else:
                        save = self.r.d20() + _save_bonus(t.c, spell.save)
                        ok = save >= st.c.spell_dc
                        dmg = self.r.roll(dice)
                        dmg = (dmg // 2 if spell.half_on_save else 0) if ok else dmg
                        parts.append(
                            _saved("", spell.save, save, st.c.spell_dc, ok, dmg)
                        )
                        self.damage(t, dmg, False, st)
            where = f" at level {slot}" if slot else ""
            self.log(
                st.c.name,
                f"{st.c.name} casts {spell.name}{where} on {', '.join(names)}.",
                " | ".join(parts),
                shown,
            )

        return act

    def _heal_fn(self, st: _State, spell: Spell, slot: int, ally: _State):
        def act(shown):
            self.spend(st, spell, slot)
            rolled = self.r.roll(spell.dice) + (st.c.spell_mod if spell.add_mod else 0)
            was_down = ally.down
            ally.hp = min(ally.c.hp, ally.hp + rolled)
            ally.fails = ally.successes = 0
            ally.stable = False
            text = f"{st.c.name} casts {spell.name} on {ally.c.name}" + (
                ", who gets back up." if was_down else "."
            )
            self.log(
                st.c.name,
                text,
                f"{spell.dice}+{st.c.spell_mod} = {rolled}"
                f" · {ally.c.name} {ally.hp} / {ally.c.hp}",
                shown,
                kind="heal",
            )

        return act

    def spend(self, st: _State, spell: Spell, slot: int) -> None:
        if slot:
            st.slots[slot] -= 1
        key = f"{st.c.name}: {spell.name}"
        self.used[key] = self.used.get(key, 0) + 1

    def damage(self, t: _State, dmg: int, crit: bool, source: _State) -> None:
        if t.c.side == Side.PARTY:
            self.pc_damage += min(dmg, t.hp) if t.hp else 0
        if t.hp == 0 and t.c.is_pc and not t.dead:
            t.fails += 2 if crit else 1
            t.stable = False
            if t.fails >= 3:
                self.kill(t)
            return
        t.hp = max(0, t.hp - dmg)
        if t.hp == 0:
            if t.c.is_pc:
                t.dropped = True
                self.log(t.c.name, f"{t.c.name} drops.", kind="down")
            else:
                self.kill(t)

    def kill(self, t: _State) -> None:
        t.dead = True
        t.hp = 0
        if t.c.is_pc:
            t.died_round = self.round
        self.log(t.c.name, f"{t.c.name} dies.", kind="death")

    def death_save(self, st: _State) -> None:
        roll = self.r.d20()
        if roll == 20:
            st.hp = 1
            st.fails = st.successes = 0
            self.log(
                st.c.name,
                f"{st.c.name} rolls a 20 and gets back up.",
                f"Death save d20 {roll}",
                kind="save",
            )
            return
        if roll >= 10:
            st.successes += 1
        else:
            st.fails += 2 if roll == 1 else 1
        self.log(
            st.c.name,
            f"{st.c.name} makes a death save.",
            f"d20 {roll} · {st.fails} failed, {st.successes} passed",
            kind="save",
        )
        if st.fails >= 3:
            self.kill(st)
        elif st.successes >= 3:
            st.stable = True
            self.log(st.c.name, f"{st.c.name} is stable.", kind="stable")


def simulate(setup: Setup, seed: int) -> Fight:
    """One fight. The same setup and seed always give the same `Fight`."""
    return _Fight(setup, seed).run()


def not_modelled(setup: Setup) -> list[str]:
    """What this pack ignores, for the forecast's Not modelled list (#259)."""
    items: list[str] = []
    for c in setup.combatants:
        for f in c.features:
            items.append(f"{c.name}: {f}")
        for name in c.spells:
            if rules5e.known(name) is None:
                items.append(f"{c.name}: {name}")
    seen: set[str] = set()
    unique = [i for i in items if not (i in seen or seen.add(i))]
    return unique + list(rules5e.ALWAYS_NOT_MODELLED)
