"""A D&D fight on the 5e rules: attacks, spells, concentration, death saves and morale
on top of the shared loop (ADR-0041). No model call ever reaches this module (BND-001's
spirit: the numbers are computed, not written)."""

from collections.abc import Callable
from dataclasses import dataclass, field
from functools import lru_cache, partial
from typing import Any

from app.domain.combat import rules5e
from app.domain.combat.dice import Dice
from app.domain.combat.loop import TOP_OPTIONS, Fight, FightLoop, Option, State
from app.domain.combat.model import Combatant, Posture, Setup, Side, combatant_from
from app.domain.combat.rules5e import E2024, Edition
from app.domain.combat.spells5e import Kind, Lasting, Spell, spell_key
from app.domain.shared import ValidationFailed

_FREE = [(0, 0.0)]  # what a cantrip costs
# How many more rounds a spell that goes on is weighed by: most fights are short.
_ROUNDS = {Lasting.AURA: 3.0, Lasting.BONUS: 3.0, Lasting.ACTION: 1.5}


@dataclass(frozen=True)
class Cast:
    """A spell in one slot, by one caster."""

    spell: Spell
    slot: int  # 0 = cantrip
    dice: Dice
    average: float
    power: float  # the average of every ray together
    rays: int
    targets: int

    @property
    def label(self) -> str:
        above = self.slot > self.spell.level
        return f"{self.spell.name} at level {self.slot}" if above else self.spell.name


@dataclass
class Held:
    """A spell that goes on after its casting."""

    cast: Cast
    until: int  # the round it ends in
    on: set[str] = field(default_factory=set)  # who stands in an aura


@dataclass
class _State(State):
    casts: tuple[dict[int, Cast], ...] = ()  # each spell, by slot
    held: list[Held] = field(default_factory=list)
    threat: float = 0.0

    @property
    def focus(self) -> Held | None:
        """The one spell this creature concentrates on."""
        return next((h for h in self.held if h.cast.spell.concentration), None)

    def holding(self, spell: Spell) -> Held | None:
        return next((h for h in self.held if h.cast.spell is spell), None)


@lru_cache(maxsize=256)
def _casts(
    names: tuple[str, ...], level: int, mod: int, edition: Edition
) -> tuple[dict[int, Cast], ...]:
    """Every spell of `names` the edition knows, in every slot that can carry it."""

    def cast(spell: Spell, slot: int) -> Cast:
        dice = spell.dice_at(level, slot)
        if spell.add_mod:
            dice = dice.plus(Dice(bonus=mod))
        rays, targets = spell.rays_at(level, slot), spell.targets_at(slot)
        return Cast(spell, slot, dice, dice.average, dice.average * rays, rays, targets)

    known = [edition.spells.get(key) for key in dict.fromkeys(map(spell_key, names))]
    return tuple(
        {slot: cast(s, slot) for slot in (range(s.level, 10) if s.level else (0,))}
        for s in known
        if s
    )


def _spell(casts: dict[int, Cast]) -> Spell:
    for cast in casts.values():
        return cast.spell


def _p_hit(to_hit: int, ac: int) -> float:
    need = ac - to_hit
    return min(0.95, max(0.05, (21 - need) / 20))


def _p_fail(save: int, dc: int) -> float:
    return min(1.0, max(0.0, (dc - save - 1) / 20))


def _vs(roll: int, bonus: int, ac: int) -> str:
    return f"d20 {roll} + {bonus} = {roll + bonus} vs AC {ac}"


def _saved(
    who: str, ability: str | None, total: int, dc: int, ok: bool, dmg: int
) -> str:
    result = "saved" if ok else "failed"
    return f"{who}{ability} {total} vs DC {dc} · {result} · {dmg}".strip()


def _names(targets: list[_State]) -> str:
    return ", ".join(t.c.name for t in targets)


class _Fight(FightLoop):
    def __init__(
        self, setup: Setup, seed: int, edition: Edition, record: bool = True
    ) -> None:
        self.edition = edition
        self.shares: dict[tuple[str, str, str], float] = {}
        super().__init__(setup, seed, record)

    def state_of(self, c: Combatant) -> _State:
        casts = _casts(tuple(c.spells), c.level, c.spell_mod, self.edition)
        hits = [a.damage.average * _p_hit(a.to_hit, 15) for a in c.attacks[:1]]
        spells = [
            0.6 * cast.power
            for by_slot in casts
            for cast in list(by_slot.values())[:1]
            if cast.spell.kind != Kind.HEAL and _castable(c, cast.spell)
        ]
        threat = max([h * c.multiattack for h in hits] + spells, default=0.0)
        return _State(c, c.hp, dict(c.slots), casts=casts, threat=threat)

    def initiative(self) -> list[tuple[str, int]]:
        order = []
        for c in self.setup.combatants:
            roll = self.r.d20()
            order.append((roll + c.initiative, c.initiative, c.key, roll))
        order.sort(key=lambda t: (-t[0], -t[1], t[2]))
        return [(key, total) for total, _, key, _ in order]

    def down_turn(self, st: _State) -> None:
        if st.c.is_pc and not st.stable:
            self.death_save(st)

    # --- a creature's turn ----------------------------------------------------
    def turn(self, st: _State) -> None:
        if self.edition.aura_at_start:
            self.auras(st)
            if st.standing:
                self.own_turn(st)
            return
        self.own_turn(st)
        if st.standing:
            self.auras(st)

    def own_turn(self, st: _State) -> None:
        if self.morale(st):
            return
        self.keep_up(st)
        slot_spent = self.bonus(st)
        options = self.options(st, slot_spent)
        if options:
            self.best(st, options)

    def keep_up(self, st: _State) -> None:
        """Ends what has run out, and brings an aura to the nearest foes again."""
        for held in list(st.held):
            if self.round >= held.until:
                self.end(st, held)
            elif held.cast.spell.lasting == Lasting.AURA:
                held.on = self.near(st, held.cast)

    def near(self, st: _State, cast: Cast) -> set[str]:
        return {t.c.key for t in self.toughest(st)[: cast.targets]}

    def toughest(self, st: _State) -> list[_State]:
        return sorted(self.enemies(st), key=lambda e: (-e.hp, e.c.key))

    def auras(self, st: _State) -> None:
        for caster in self.enemies(st):
            for held in list(caster.held):
                if st.c.key not in held.on or not st.standing:
                    continue

                def hurt(shown, caster=caster, held=held):
                    parts, total = self.strike(caster, held.cast, [st])
                    self.log(
                        caster.c.name,
                        f"{held.cast.spell.name} hurts {st.c.name} for {total}.",
                        " | ".join(parts),
                        shown,
                    )

                self.act(hurt, [])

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
        st.held.clear()
        self.log(
            st.c.name,
            f"{st.c.name} breaks and flees.",
            f"Morale: d20 {roll} + WIS = {total} vs 10",
            kind="fled",
        )
        return True

    # --- choosing ---------------------------------------------------------------
    def purse(self, st: _State) -> list[tuple[int, float]]:
        """The slots `st` may spend now, lowest first, with what each is worth keeping.
        None is quite free, so a slot that adds nothing stays unspent."""
        each = 4.0
        posture = self.setup.posture
        if st.c.side == Side.FOES or posture == Posture.BLAZE:
            each = 0.01
        elif posture == Posture.CONSERVE:
            hurt = st.hp <= st.c.hp / 2 or any(a.down for a in self.allies(st))
            if not hurt:
                return []
        return [(slot, each * slot) for slot in sorted(st.slots) if st.slots[slot]]

    @staticmethod
    def gain(target: _State, expected: float) -> float:
        """Damage, and more for a target it puts out: that ends its own damage too, so
        nobody is left alone for being nearly down."""
        hp = target.hp
        return expected if expected < hp else 1.6 * hp + target.threat

    def target_value(self, target: _State, expected: float) -> float:
        return self.gain(target, expected) + 0.25 * target.threat

    def landing(self, st: _State, spell: Spell, target: _State) -> float:
        """The share of a spell's average damage that `target` takes. It never changes
        during a fight, so it is worked out once."""
        key = (st.c.key, spell.name, target.c.key)
        share = self.shares.get(key)
        if share is None:
            share = self.shares[key] = self._landing(st.c, spell, target.c)
        return share

    @staticmethod
    def _landing(caster: Combatant, spell: Spell, target: Combatant) -> float:
        if spell.kind == Kind.AUTO:
            return 1.0
        if spell.kind == Kind.ATTACK:
            return _p_hit(caster.spell_attack, target.ac)
        p = _p_fail(target.saves.get(spell.save or "", 0), caster.spell_dc)
        return p + (1 - p) * (0.5 if spell.half_on_save else 0)

    def value(
        self, cast: Cast, targets: list[_State], land: list[float], rounds: float
    ) -> float:
        """What `rounds` of a casting are worth; 0 when it would do nothing."""
        spell = cast.spell
        total = 0.0
        for t, share in zip(targets, land, strict=True):
            expected = cast.power * share * rounds
            if t.hp <= spell.slays:
                expected = t.hp
            elif spell.spares:
                expected = min(expected, t.hp - 1)
            total += self.gain(t, expected)
        return total + 0.25 * max([t.threat for t in targets]) if total > 0 else 0.0

    def worth(self, st: _State, held: Held | None) -> float:
        """What giving up `held` for another concentration spell would lose."""
        if held is None:
            return 0.0
        targets = self.toughest(st)[: held.cast.targets]
        if not targets:
            return 0.0
        land = [self.landing(st, held.cast.spell, t) for t in targets]
        rounds = 0.5 if held.cast.spell.lasting == Lasting.ACTION else 2.0
        return self.value(held.cast, targets, land, rounds)

    def aimed(self, st: _State, by_slot: dict[int, Cast], foes: list[_State], purse):
        """(score, cast, targets) in the best slot for a damage spell: against each
        target it could take, or against as many as an area catches."""
        spell = _spell(by_slot)
        slots = [p for p in purse if p[0] >= spell.level] if spell.level else _FREE
        if not slots or not foes:
            return []
        loses = self.worth(st, st.focus) if spell.concentration else 0.0
        rounds = _ROUNDS[spell.lasting] if spell.lasting else 1.0
        # A slot that adds nothing is never worth more than the lowest one.
        if not spell.grows:
            slots = slots[:1]
        if spell.targets > 1:
            found = [self.widest(st, by_slot, foes, slots, rounds)]
        else:
            found = [self.narrow(st, by_slot, t, slots, rounds) for t in foes]
        return [(best[0] - loses, *best[1:]) for best in found if best]

    def widest(self, st: _State, by_slot: dict[int, Cast], foes, slots, rounds: float):
        """An area on the toughest it can hold, in its best slot."""
        caught = foes[: by_slot[slots[-1][0]].targets]
        land = [self.landing(st, _spell(by_slot), t) for t in caught]
        best = None
        for slot, cost in slots:
            cast = by_slot[slot]
            n = cast.targets
            worth = self.value(cast, caught[:n], land[:n], rounds)
            if worth > 0 and (best is None or worth - cost > best[0]):
                best = (worth - cost, cast, caught[:n])
        return best

    def narrow(self, st: _State, by_slot: dict[int, Cast], t: _State, slots, rounds):
        """A spell on `t`, in the lowest slot that puts it out or the best there is."""
        share = self.landing(st, _spell(by_slot), t)
        if not share:
            return None
        # The engine's busiest loop: every spell, target and slot on every turn.
        need = t.hp / (share * rounds)
        best = None
        for slot, cost in slots:
            cast = by_slot[slot]
            if cast.power >= need or cast.spell.special:
                worth = self.value(cast, [t], [share], rounds)
                if worth > 0 and (best is None or worth - cost > best[0]):
                    best = (worth - cost, cast, [t])
                break
            score = cast.power * share * rounds + 0.25 * t.threat - cost
            if best is None or score > best[0]:
                best = (score, cast, [t])
        return best

    @staticmethod
    def shown(cast: Cast, targets: list[_State]) -> str:
        if cast.spell.targets > 1:
            n = len(targets)
            return f"{cast.label} → {n} creature{'s' if n > 1 else ''}"
        return f"{cast.label} → {_names(targets)}"

    def options(self, st: _State, slot_spent: bool) -> list:
        """The few best things to do with the action, as (score, label, action)."""
        found = self.found(st, slot_spent)
        # Ties are settled by label, so all of the last place comes along.
        scores = sorted((score for score, _, _ in found), reverse=True)
        least = scores[:TOP_OPTIONS][-1] if scores else 0.0
        return [(score, *make()) for score, _, make in found if score >= least]

    def found(self, st: _State, slot_spent: bool) -> list:
        """Everything the action could do, as (score, whether it takes a slot, what
        makes its label and action): most of it is never shown."""
        found: list[tuple[float, bool, Callable[[], tuple]]] = []
        foes, purse = self.toughest(st), [] if slot_spent else self.purse(st)
        for target in foes:
            for a in st.c.attacks:
                each = _p_hit(a.to_hit, target.c.ac) * a.damage.average
                expected = each * st.c.multiattack
                score = self.target_value(target, expected)
                if expected >= target.hp:
                    # Costs nothing, so finishing someone is worth no less than the
                    # same blows on someone fresh.
                    score += max(0.0, min(expected, target.c.hp) - 1.6 * target.hp)
                found.append((score, False, partial(self._attack, st, a, target)))
        for by_slot in st.casts:
            spell = _spell(by_slot)
            if spell.bonus_action:
                continue
            if held := st.holding(spell):
                if spell.lasting == Lasting.ACTION:
                    found += self.again(st, held, foes)
            elif spell.kind == Kind.HEAL:
                if healing := self.healing(st, by_slot, purse):
                    score, cast, allies = healing
                    found.append((score, True, partial(self._heal, st, cast, allies)))
            else:
                found += [
                    (score, cast.slot > 0, partial(self._cast, st, cast, targets))
                    for score, cast, targets in self.aimed(st, by_slot, foes, purse)
                ]
        return found

    def _attack(self, st: _State, a, target: _State):
        return f"{a.name} → {target.c.name}", self._attack_fn(st, a, target)

    def _cast(self, st: _State, cast: Cast, targets: list[_State]):
        return self.shown(cast, targets), self._spell_fn(st, cast, targets)

    def _again(self, st: _State, cast: Cast, targets: list[_State]):
        return self.shown(cast, targets), self._again_fn(st, cast, targets)

    def _heal(self, st: _State, cast: Cast, allies: list[_State]):
        return f"{cast.label} → {_names(allies)}", self._heal_fn(st, cast, allies)

    def again(self, st: _State, held: Held, foes: list[_State]) -> list:
        """A spell that is already going, once more and with no slot."""
        cast = held.cast
        out = []
        for targets in (
            [foes[: cast.targets]] if cast.targets > 1 else [[t] for t in foes]
        ):
            land = [self.landing(st, cast.spell, t) for t in targets]
            score = self.value(cast, targets, land, 1.0)
            out.append((score, False, partial(self._again, st, cast, targets)))
        return out

    # --- healing ----------------------------------------------------------------
    def healing(self, st: _State, by_slot: dict[int, Cast], purse):
        """The best slot for a healing spell and who it goes to, or None when nobody is
        hurt enough. A higher slot is never free here: getting up is what counts."""
        spell = _spell(by_slot)
        slots = [p for p in purse if p[0] >= spell.level]
        if not slots:
            return None
        hurt = [a for a in self.allies(st) if a.hp < a.c.hp and (a.hp or a.c.is_pc)]
        if not hurt:
            return None
        hurt.sort(key=lambda a: (a.hp > 0, -a.fails, a.hp / a.c.hp, a.c.key))
        best = None
        for slot, cost in slots:
            cast = by_slot[slot]
            allies = hurt[: cast.targets]
            whole = spell.full or spell.pooled
            score = sum(
                self.heal_value(a, a.c.hp if whole else cast.average, spell.targets > 1)
                for a in allies
            )
            if score <= 0:
                return None
            score -= max(cost, 3.0 * (slot - slots[0][0]))
            if best is None or score > best[0]:
                best = (score, cast, allies)
        return best

    @staticmethod
    def heal_value(ally: _State, amount: float, wide: bool) -> float:
        healed = min(amount, ally.c.hp - ally.hp)
        if ally.down:
            return 40.0 + 0.5 * healed
        if ally.hp <= ally.c.hp / 4:
            return 0.9 * healed
        return 0.3 * healed if wide else 0.0

    # --- the bonus action ---------------------------------------------------------
    def bonus(self, st: _State) -> bool:
        """The bonus action, before the action. True when it spent a slot."""
        spells = [by_slot for by_slot in st.casts if _spell(by_slot).bonus_action]
        purse = self.purse(st) if spells else []
        if purse and any(a.down for a in self.allies(st)):
            heals = [
                found
                for by_slot in spells
                if _spell(by_slot).kind == Kind.HEAL
                and (found := self.healing(st, by_slot, purse))
            ]
            if heals:
                score, cast, allies = max(heals, key=lambda h: h[0])
                label, act = self._heal(st, cast, allies)
                self.act(act, [Option(label, round(score, 1))])
                return True
        foes = self.toughest(st)
        for held in st.held:
            if held.cast.spell.lasting == Lasting.BONUS and foes:
                again = self.again(st, held, foes)
                self.best(st, [(score, *make()) for score, _, make in again])
                return False
        aimed = [
            option
            for by_slot in spells
            if _spell(by_slot).kind != Kind.HEAL
            for option in self.aimed(st, by_slot, foes, purse)
        ]
        if not aimed:
            return False
        score, cast, targets = max(aimed, key=lambda o: o[0])
        # The slot it takes rules out a levelled spell as the action.
        found = self.found(st, False)
        after = max((o[0] for o in found if not o[1]), default=0.0)
        instead = max((o[0] for o in found), default=0.0)
        if score <= 0 or score + after <= instead:
            return False
        label, act = self._cast(st, cast, targets)
        self.act(act, [Option(label, round(score, 1))])
        return True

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
                    self.damage(target, dmg, crit, parts)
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

    def strike(
        self, st: _State, cast: Cast, targets: list[_State]
    ) -> tuple[list[str], int]:
        """The damage of one casting, or one round of it: the dice, and the total."""
        spell, dice = cast.spell, cast.dice
        if spell.kind == Kind.SAVE:
            return self.strike_saves(st, cast, targets)
        t, parts, total = targets[0], [], 0
        if t.hp <= spell.slays:
            total = t.hp
            parts.append(f"{t.hp} HP, {spell.slays} or fewer · dies")
            self.damage(t, t.hp, False, parts, outright=True)
            return parts, total
        for _ in range(cast.rays):
            if not t.standing:
                break
            crit = False
            check = ""
            if spell.kind == Kind.ATTACK:
                roll = self.r.d20()
                crit = roll == 20
                check = _vs(roll, st.c.spell_attack, t.c.ac)
                if not crit and (roll == 1 or roll + st.c.spell_attack < t.c.ac):
                    parts.append(f"{check} · miss")
                    continue
                check += f" · {'crit' if crit else 'hit'} · "
            dmg = self.r.roll(dice, crit)
            total += dmg
            parts.append(f"{check}{dice} = {dmg}")
            self.damage(t, dmg, crit, parts, outright=spell.destroys)
            if spell.drains and dmg // 2:
                st.hp = min(st.c.hp, st.hp + dmg // 2)
                parts.append(f"{st.c.name} regains {dmg // 2}")
        return parts, total

    def strike_saves(
        self, st: _State, cast: Cast, targets: list[_State]
    ) -> tuple[list[str], int]:
        """One roll of the damage, and a save from everyone it catches."""
        spell, dc = cast.spell, st.c.spell_dc
        rolled = self.r.roll(cast.dice)
        parts, total = [f"{cast.dice} = {rolled}"], 0
        for t in targets:
            save = self.r.d20() + t.c.saves.get(spell.save or "", 0)
            ok = save >= dc
            dmg = (rolled // 2 if spell.half_on_save else 0) if ok else rolled
            if spell.spares:
                dmg = min(dmg, t.hp - 1)
            total += dmg
            who = f"{t.c.name} " if len(targets) > 1 else ""
            parts.append(_saved(who, spell.save, save, dc, ok, dmg))
            self.damage(t, dmg, False, parts, outright=spell.destroys)
        return parts, total

    def _spell_fn(
        self, st: _State, cast: Cast, targets: list[_State]
    ) -> Callable[[Any], None]:
        def act(shown):
            spell = cast.spell
            self.spend(st, cast)
            if spell.concentration and st.focus:
                self.end(st, st.focus)
            if spell.lasting:
                held = Held(cast, self.round + spell.rounds)
                st.held.append(held)
            where = f" at level {cast.slot}" if cast.slot else ""
            if spell.lasting == Lasting.AURA:
                held.on = self.near(st, cast)
                text, parts = f"{st.c.name} casts {spell.name}{where}.", []
            else:
                on = _names(targets)
                parts, _ = self.strike(st, cast, targets)
                text = f"{st.c.name} casts {spell.name}{where} on {on}."
            self.log(st.c.name, text, " | ".join(parts), shown)

        return act

    def _again_fn(
        self, st: _State, cast: Cast, targets: list[_State]
    ) -> Callable[[Any], None]:
        def act(shown):
            parts, _ = self.strike(st, cast, targets)
            self.log(
                st.c.name,
                f"{st.c.name} uses {cast.spell.name} again on {_names(targets)}.",
                " | ".join(parts),
                shown,
            )

        return act

    def _heal_fn(
        self, st: _State, cast: Cast, allies: list[_State]
    ) -> Callable[[Any], None]:
        def act(shown):
            spell = cast.spell
            self.spend(st, cast)
            rolled = self.r.roll(cast.dice)
            parts = [] if spell.full else [f"{cast.dice} = {rolled}"]
            up = [a.c.name for a in allies if a.down]
            for ally in allies:
                missing = ally.c.hp - ally.hp
                healed = missing if spell.full else min(missing, rolled)
                if spell.pooled:
                    rolled -= healed
                if not healed:
                    continue
                ally.hp += healed
                ally.fails = ally.successes = 0
                ally.stable = False
                parts.append(f"{ally.c.name} {ally.hp} / {ally.c.hp}")
            where = f" at level {cast.slot}"
            text = f"{st.c.name} casts {spell.name}{where} on {_names(allies)}"
            if up:
                gets = "gets" if len(up) == 1 else "get"
                who = "who" if len(allies) == 1 else ", ".join(up)
                text += f", {who} {gets} back up"
            self.log(st.c.name, f"{text}.", " · ".join(parts), shown, kind="heal")

        return act

    def spend(self, st: _State, cast: Cast) -> None:
        if cast.slot:
            st.slots[cast.slot] -= 1
        key = f"{st.c.name}: {cast.spell.name}"
        self.used[key] = self.used.get(key, 0) + 1

    def end(self, st: _State, held: Held, dice: str = "") -> None:
        st.held.remove(held)
        text = f"{st.c.name}’s {held.cast.spell.name} ends."
        self.log(st.c.name, text, dice, kind="ended")

    def damage(
        self, t: _State, dmg: int, crit: bool, parts: list[str], outright: bool = False
    ) -> None:
        """`outright`: at 0 HP a character is dead, not dying. `parts` takes the save a
        hit asks of someone who concentrates."""
        if t.c.side == Side.PARTY:
            self.pc_damage += min(dmg, t.hp) if t.hp else 0
        if t.hp == 0 and t.c.is_pc and not t.dead:
            t.fails += 2 if crit else 1
            t.stable = False
            if t.fails >= 3:
                self.kill(t)
            return
        t.hp = max(0, t.hp - dmg)
        if t.hp:
            if dmg and t.focus:
                self.concentrate(t, dmg, parts)
        elif t.c.is_pc and not outright:
            t.dropped = True
            self.log(t.c.name, f"{t.c.name} drops.", kind="down")
            if t.focus:
                self.end(t, t.focus)
        else:
            self.kill(t)

    def concentrate(self, t: _State, dmg: int, parts: list[str]) -> None:
        dc = max(10, dmg // 2)
        if self.edition.concentration_cap:
            dc = min(dc, self.edition.concentration_cap)
        total = self.r.d20() + t.c.saves.get("CON", 0)
        check = f"CON {total} vs DC {dc}"
        if total >= dc:
            parts.append(f"{t.c.name} keeps {t.focus.cast.spell.name}: {check}")
        else:
            self.end(t, t.focus, check)

    def kill(self, t: _State) -> None:
        t.dead = True
        t.hp = 0
        t.held.clear()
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


def simulate(
    setup: Setup, seed: int, record: bool = True, edition: Edition = E2024
) -> Fight:
    """One fight. The same setup and seed always give the same `Fight`."""
    return _Fight(setup, seed, edition, record).run()


def fighter(raw: dict[str, Any], edition: Edition = E2024) -> Combatant:
    """One stored combatant. A caster's attack list may hold a spell whose target saves
    (Sacred Flame, its DC written as a bonus): that one is cast, not rolled to hit."""
    c = combatant_from(raw)
    if not c.spells:
        return c
    saved = [
        a.name
        for a in c.attacks
        if (s := edition.spells.get(spell_key(a.name))) and s.kind == Kind.SAVE
    ]
    if saved:
        c.attacks = [a for a in c.attacks if a.name not in saved]
        has = {spell_key(name) for name in c.spells}
        c.spells = c.spells + [n for n in saved if spell_key(n) not in has]
    return c


def _castable(c: Combatant, spell: Spell) -> bool:
    return not spell.level or any(n and lv >= spell.level for lv, n in c.slots.items())


def check(setup: Setup, edition: Edition = E2024) -> None:
    """Refuses a fighter who would stand through the whole fight doing nothing."""
    for c in setup.combatants:
        known = [edition.spells.get(spell_key(name)) for name in c.spells]
        if c.attacks or any(
            s and not (s.bonus_action and s.kind == Kind.HEAL) and _castable(c, s)
            for s in known
        ):
            continue
        raise ValidationFailed(
            f"{c.name} has nothing to fight with: no attack, and no spell Crucible "
            "knows with a slot to cast it."
        )


def _unplayed(c: Combatant, edition: Edition) -> list[str]:
    """The spells `c` lists that never come up in a fight."""
    rolled = {spell_key(a.name) for a in c.attacks}
    out = []
    for name in c.spells:
        key = spell_key(name)
        spell = edition.spells.get(key)
        if key in rolled:
            continue  # in the attack list too, and fought with from there
        if spell is None:
            out.append(name)
        elif not _castable(c, spell):
            out.append(f"{name} (no slot for it)")
    return out


def not_modelled(setup: Setup, edition: Edition = E2024) -> list[str]:
    """What this pack ignores, for the forecast's Not modelled list (#259)."""
    left = [f"{c.name}: {s}" for c in setup.combatants for s in _unplayed(c, edition)]
    left += [f"{c.name}: {f}" for c in setup.combatants for f in c.features]
    return list(dict.fromkeys(left)) + list(rules5e.ALWAYS_NOT_MODELLED)


def left_out(setup: Setup, edition: Edition = E2024) -> list[str]:
    """Party members who fight without some of their spells."""
    return [
        c.name
        for c in setup.combatants
        if c.side == Side.PARTY and _unplayed(c, edition)
    ]
