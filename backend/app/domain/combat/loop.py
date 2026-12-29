"""One fight, round by round, whatever the rules: initiative order, turns, the event log
and the outcome. A rules pack subclasses `FightLoop` with its own dice, turns and wounds
(ADR-0041). Deterministic: the seed and the setup decide every roll and every choice
(ADR-0038)."""

from dataclasses import dataclass, field
from enum import StrEnum
from typing import Any

from app.domain.combat.dice import Roller
from app.domain.combat.model import Setup, Side

ENGINE_VERSION = "0.3"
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
    kind: str = "action"  # action | down | death | fled | save | stable | heal | ended
    # Every combatant's HP and status right after this event, for the replay's spine.
    state: tuple[tuple[str, int, str], ...] = ()


@dataclass
class State:
    c: Any  # the pack's combatant
    hp: int
    slots: dict[int, int] = field(default_factory=dict)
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


class FightLoop:
    def __init__(self, setup: Setup, seed: int, record: bool = True) -> None:
        """`record`: keep the event log, which only a replay reads."""
        self.setup = setup
        self.record = record
        self.seed = seed
        self.r = Roller(seed)
        self.s = {c.key: self.state_of(c) for c in setup.combatants}
        self.events: list[Event] = []
        self.round = 0
        self.pc_damage = 0
        self.used: dict[str, int] = {}
        # Drops and deaths caused by an action are logged after the action itself.
        self._after: list[Event] | None = None
        self.order: list[tuple[str, int]] = []

    # --- the sides ------------------------------------------------------------
    def side(self, side: Side) -> list[State]:
        return [st for st in self.s.values() if st.c.side == side]

    def enemies(self, st: State) -> list[State]:
        other = Side.FOES if st.c.side == Side.PARTY else Side.PARTY
        return [e for e in self.side(other) if e.standing]

    def allies(self, st: State) -> list[State]:
        return [a for a in self.side(st.c.side) if not a.dead and not a.fled]

    def party_out(self) -> bool:
        return not any(st.standing for st in self.side(Side.PARTY))

    def foes_out(self) -> bool:
        return not any(st.standing for st in self.side(Side.FOES))

    def log(
        self, actor: str, text: str, dice: str = "", options=(), kind="action"
    ) -> None:
        if not self.record:
            return
        state = tuple((k, st.hp, st.status) for k, st in self.s.items())
        event = Event(self.round, actor, text, dice, tuple(options), kind, state)
        if self._after is not None and kind in ("down", "death", "ended"):
            self._after.append(event)
        else:
            self.events.append(event)

    # --- the run --------------------------------------------------------------
    def run(self) -> Fight:
        order = self.initiative()
        self.order = [(k, total) for k, total in order]
        self.round = 0
        self.log(
            "",
            "Initiative: "
            + ", ".join(f"{self.s[k].c.name} {total}" for k, total in order),
            kind="save",
        )
        while self.round < MAX_ROUNDS and not self.party_out() and not self.foes_out():
            self.round += 1
            for key, _ in order:
                st = self.s[key]
                if self.party_out() or self.foes_out():
                    break
                if st.dead or st.fled:
                    continue
                if st.down:
                    self.down_turn(st)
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

    # --- what a rules pack supplies ---------------------------------------------
    def state_of(self, c) -> State:
        return State(c, c.hp)

    def initiative(self) -> list[tuple[str, int]]:
        """(combatant key, initiative total), first to act first."""
        raise NotImplementedError

    def turn(self, st: State) -> None:
        raise NotImplementedError

    def down_turn(self, st: State) -> None:
        """What a fighter who is down does on their turn; nothing by default."""

    # --- a turn's action ----------------------------------------------------------
    def best(self, st: State, options: list) -> None:
        """Does the highest-scored of (score, label, action), showing the top few."""
        options.sort(key=lambda o: (-o[0], o[1]))
        shown = [
            Option(label, round(score, 1)) for score, label, _ in options[:TOP_OPTIONS]
        ]
        self.act(options[0][2], shown)

    def act(self, fn, shown) -> None:
        self._after = []
        try:
            fn(shown)
        finally:
            after, self._after = self._after, None
            self.events.extend(after)
