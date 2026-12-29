"""The slim Traveller 2e pack (#284): 2D attack checks, Effect, Protection, and damage
taken off END, then STR or DEX. Mechanics only, in our own words; the rulebook's text
and tables are not reproduced. Whatever is left out is reported under Not modelled."""

import re
from dataclasses import dataclass, field
from functools import lru_cache
from typing import Any

from app.domain.combat.dice import Dice
from app.domain.combat.loop import Fight, FightLoop, State
from app.domain.combat.model import Setup, Side
from app.domain.combat.stored import text, texts, whole
from app.domain.shared import ValidationFailed

PACK_ID = "traveller-2e-slim"
ALWAYS_NOT_MODELLED = (
    "range bands and movement",
    "cover and aiming",
    "dodging, parrying and grappling",
    "weapon traits and ammunition",
    "first aid, morale and surrender",
)
ASSUMPTIONS = (
    "Every fighter is in reach of its weapon from the first round.",
    "Nobody attacks a fighter who is already unconscious.",
)

TARGET = 8  # an attack or initiative check succeeds on 8 or more
UNTRAINED = -3
MAX_WEAPONS = 6
CHARACTERISTICS = (("strength", "STR"), ("dexterity", "DEX"), ("endurance", "END"))
_DAMAGE = re.compile(r"^\s*(?:(\d{0,2})\s*[dD]([36]?))?\s*(?:([+-])?\s*(\d{1,3}))?\s*$")


def damage_dice(written: str) -> Dice:
    """`3D-3`, as Traveller writes it: d6 unless it says D3. `5` is a flat 5."""
    m = _DAMAGE.match(written or "")
    dice = bool(m and m.group(2) is not None)
    if (
        not m
        or not (dice or m.group(4))
        or (dice and m.group(4) and not m.group(3))
        or m.group(1) in ("0", "00")
    ):
        raise ValidationFailed(
            f"Not a damage value: {written!r}. Use a form like 3D-3."
        )
    bonus = int(m.group(4) or 0) * (-1 if m.group(3) == "-" else 1)
    if not dice:
        return Dice(bonus=bonus)
    return Dice(int(m.group(1) or 1), int(m.group(2) or 6), bonus)


def modifier(score: int) -> int:
    """The DM of a characteristic: 0 at 6 to 8, one step per three points."""
    return -3 if score <= 0 else min(3, score // 3 - 2)


@dataclass(frozen=True)
class Weapon:
    name: str
    skill: int  # the wielder's level in the weapon's skill; UNTRAINED without it
    damage: Dice
    melee: bool = False


@dataclass
class Fighter:
    key: str
    name: str
    side: Side
    strength: int
    dexterity: int
    endurance: int
    intellect: int | None = None  # only for initiative, when it beats DEX
    protection: int = 0
    unarmed: int = UNTRAINED
    weapons: list[Weapon] = field(default_factory=list)
    is_pc: bool = False
    features: list[str] = field(default_factory=list)

    @property
    def hp(self) -> int:
        """What the replay's bar runs down: the characteristics damage comes off."""
        return self.strength + self.dexterity + self.endurance

    def validate(self) -> None:
        if not self.name.strip():
            raise ValidationFailed("A combatant needs a name.")


def fighter_from(raw: dict[str, Any]) -> Fighter:
    """One stored combatant's `traveller` block. Bad or missing values are refused."""
    if not isinstance(raw, dict):
        raise ValidationFailed("a combatant must be an object")
    name = text(raw, "name", "combatant")
    who = name or "combatant"
    side = raw.get("side")
    if side not in (Side.PARTY.value, Side.FOES.value):
        raise ValidationFailed(f"{who}: side must be party or foes")
    block = raw.get("traveller")
    block = block if isinstance(block, dict) else {}
    lacks = [label for key, label in CHARACTERISTICS if block.get(key) is None]
    if lacks:
        raise ValidationFailed(f"{who} has no {', '.join(lacks)}.")
    weapons = []
    for w in block.get("weapons") or []:
        if not isinstance(w, dict):
            raise ValidationFailed(f"{who}: a weapon must be an object")
        weapon = text(w, "name", who) or "Weapon"
        damage = text(w, "damage", who, 40)
        if not damage:
            raise ValidationFailed(f"{who}: {weapon} has no damage.")
        skill = whole(w, "skill", UNTRAINED, UNTRAINED, 10, who)
        weapons.append(
            Weapon(weapon, skill, damage_dice(damage), bool(w.get("melee", False)))
        )
    if len(weapons) > MAX_WEAPONS:
        raise ValidationFailed(f"{who}: at most {MAX_WEAPONS} weapons")
    intellect = block.get("intellect")
    fighter = Fighter(
        key=text(raw, "key", who, 60) or name,
        name=name,
        side=Side(side),
        strength=whole(block, "strength", 0, 1, 50, who),
        dexterity=whole(block, "dexterity", 0, 1, 50, who),
        endurance=whole(block, "endurance", 0, 0, 50, who),
        intellect=None
        if intellect is None
        else whole(block, "intellect", 0, 0, 50, who),
        protection=whole(block, "protection", 0, 0, 50, who),
        unarmed=whole(block, "unarmed", UNTRAINED, UNTRAINED, 10, who),
        weapons=weapons,
        is_pc=bool(raw.get("is_pc", False)),
        features=texts(raw, "features", who),
    )
    fighter.validate()
    return fighter


@dataclass
class _Wounds(State):
    """`now` holds what is left of STR, DEX and END; `hp` is their sum."""

    now: dict[str, int] = field(default_factory=dict)

    @property
    def standing(self) -> bool:
        awake = self.now["STR"] > 0 and self.now["DEX"] > 0
        return awake and not self.dead and not self.fled

    @property
    def down(self) -> bool:
        return not self.standing and not self.dead and not self.fled


@lru_cache(maxsize=4096)
def _expected(dm: int, damage: Dice, extra: int, protection: int, left: int) -> float:
    """Average damage of one attack over every 2D roll, counting no more than `left`,
    with a bonus for the share of rolls that take the target out of the fight."""
    score = 0.0
    for roll in range(2, 13):
        effect = roll + dm - TARGET
        if effect < 0:
            continue
        chance = (6 - abs(7 - roll)) / 36
        dealt = max(
            1.0 if effect >= 6 else 0.0, damage.average + effect + extra - protection
        )
        score += chance * (min(dealt, left) + (5 if dealt >= left else 0))
    return score


def _signed(n: int) -> str:
    return f"+ {n}" if n >= 0 else f"- {-n}"


def _written(dice: Dice) -> str:
    sides = "3" if dice.sides == 3 else ""
    bonus = f"{dice.bonus:+d}" if dice.bonus else ""
    return f"{dice.count}D{sides}{bonus}" if dice.count else str(dice.bonus)


class _Fight(FightLoop):
    def state_of(self, c: Fighter) -> _Wounds:
        now = {"STR": c.strength, "DEX": c.dexterity, "END": c.endurance}
        return _Wounds(c, c.hp, now=now)

    def two_dice(self) -> int:
        return self.r.die(6) + self.r.die(6)

    def initiative(self) -> list[tuple[str, int]]:
        """The Effect of a DEX or INT check, whichever is better; it holds all fight and
        the higher DEX goes first on a tie."""
        order = []
        for c in self.setup.combatants:
            dm = max(modifier(c.dexterity), modifier(c.intellect or 0))
            order.append((self.two_dice() + dm - TARGET, c.dexterity, c.key))
        order.sort(key=lambda t: (-t[0], -t[1], t[2]))
        return [(key, effect) for effect, _, key in order]

    def turn(self, st: _Wounds) -> None:
        strength, dexterity = modifier(st.now["STR"]), modifier(st.now["DEX"])
        options = []
        for w in (*st.c.weapons, Weapon("bare hands", st.c.unarmed, Dice(1, 6), True)):
            dm = w.skill + (max(strength, dexterity) if w.melee else dexterity)
            extra = strength if w.melee else 0
            for t in self.enemies(st):
                left = t.now["END"] + max(t.now["STR"], t.now["DEX"])
                score = _expected(dm, w.damage, extra, t.c.protection, left)

                def attack(shown, w=w, t=t, dm=dm, extra=extra) -> None:
                    self.attack(st, w, t, dm, extra, shown)

                options.append((score, f"{w.name} on {t.c.name}", attack))
        self.best(st, options)

    def attack(self, st, w: Weapon, t: _Wounds, dm: int, extra: int, shown) -> None:
        self.used[w.name] = self.used.get(w.name, 0) + 1
        roll = self.two_dice()
        effect = roll + dm - TARGET
        check = f"2D {roll} {_signed(dm)} = {roll + dm} vs {TARGET}"
        who, whom = st.c.name, t.c.name
        if effect < 0:
            self.log(who, f"{who} misses {whom} with {w.name}.", check, shown)
            return
        rolled = self.r.roll(w.damage)
        dealt = max(1 if effect >= 6 else 0, rolled + effect + extra - t.c.protection)
        dice = f"{check} · Effect {effect} · {_written(w.damage)} {rolled} + {effect}"
        if extra:
            dice += f" {_signed(extra)} STR"
        if t.c.protection:
            dice += f" - {t.c.protection} Protection"
        dice += f" = {dealt}"
        if not dealt:
            said = f"{who} hits {whom} with {w.name}, but the armour holds."
            self.log(who, said, dice, shown)
            return
        lost = self.wound(t, dealt)
        self.log(
            who, f"{who} hits {whom} with {w.name} for {dealt} ({lost}).", dice, shown
        )

    def wound(self, t: _Wounds, damage: int) -> str:
        """Takes `damage` off END, then off the better of STR and DEX, then off what is
        left. Returns what changed, as "END 7 to 0, DEX 8 to 6"."""
        if t.c.side == Side.PARTY:
            self.pc_damage += min(damage, t.hp)
        # The target picks STR or DEX: the higher one keeps it standing longest.
        second, third = (
            ("STR", "DEX") if t.now["STR"] >= t.now["DEX"] else ("DEX", "STR")
        )
        changes = []
        for key in ("END", second, third):
            taken = min(damage, t.now[key])
            if taken:
                changes.append(f"{key} {t.now[key]} to {t.now[key] - taken}")
                t.now[key] -= taken
                damage -= taken
        t.hp = sum(t.now.values())
        if t.hp == 0:
            t.dead = True
            if t.c.is_pc:
                t.died_round = self.round
            self.log(t.c.name, f"{t.c.name} dies.", kind="death")
        elif not t.standing:
            t.dropped = True
            self.log(t.c.name, f"{t.c.name} falls unconscious.", kind="down")
        return ", ".join(changes)


def simulate(setup: Setup, seed: int, record: bool = True) -> Fight:
    """One fight. The same setup and seed always give the same `Fight`."""
    return _Fight(setup, seed, record).run()


def not_modelled(setup: Setup) -> list[str]:
    items = [f"{c.name}: {f}" for c in setup.combatants for f in c.features]
    return list(dict.fromkeys(items)) + list(ALWAYS_NOT_MODELLED)
