"""Which game systems Crucible can fight, and by whose rules: one pack per system
(ADR-0038 decision 5, ADR-0041). A system with no pack is refused, never run under
another's rules."""

from collections.abc import Callable
from dataclasses import dataclass
from enum import StrEnum
from functools import partial
from typing import Any

from app.domain.combat import engine, rules5e, traveller
from app.domain.combat.difficulty5e import SRD_2024, Difficulty
from app.domain.combat.loop import Fight
from app.domain.combat.model import Setup
from app.domain.shared import ValidationFailed


class Rules(StrEnum):
    """The stat block a pack fights with: it picks setup's fields and what Quillbert
    fills in for a foe."""

    DND5E = "dnd5e"
    TRAVELLER = "traveller"


@dataclass(frozen=True)
class Pack:
    id: str
    rules: Rules
    fighter: Callable[[dict[str, Any]], Any]  # one stored combatant, checked
    simulate: Callable[..., Fight]  # (setup, seed, record=True)
    not_modelled: Callable[[Setup], list[str]]
    assumptions: tuple[str, ...]
    postures: bool = True  # the party has something to spend or to save
    # Refuses a setup that could be saved but not fought.
    check: Callable[[Setup], None] = lambda setup: None
    # Party members the pack plays with less than their sheet gives them.
    left_out: Callable[[Setup], list[str]] = lambda setup: []
    # How to size a fight, where the system's open rules say how (ADR-0049).
    difficulty: Difficulty | None = None


def _dnd(
    pack_id: str, edition: rules5e.Edition, difficulty: Difficulty | None = None
) -> Pack:
    return Pack(
        pack_id,
        Rules.DND5E,
        partial(engine.fighter, edition=edition),
        partial(engine.simulate, edition=edition),
        partial(engine.not_modelled, edition=edition),
        rules5e.ASSUMPTIONS,
        check=partial(engine.check, edition=edition),
        left_out=partial(engine.left_out, edition=edition),
        difficulty=difficulty,
    )


DND_2024 = _dnd(rules5e.PACK_ID, rules5e.E2024, SRD_2024)
DND_2014 = _dnd(rules5e.PACK_ID_2014, rules5e.E2014)
TRAVELLER_2E = Pack(
    traveller.PACK_ID,
    Rules.TRAVELLER,
    traveller.fighter_from,
    traveller.simulate,
    traveller.not_modelled,
    traveller.ASSUMPTIONS,
    postures=False,
)

PACKS = {"dnd-2014": DND_2014, "dnd-2024": DND_2024, "traveller-2e": TRAVELLER_2E}


def pack_for(system_id: str | None) -> Pack | None:
    return PACKS.get(system_id or "")


def require_pack(system_id: str, name: str) -> Pack:
    pack = pack_for(system_id)
    if pack is None:
        raise ValidationFailed(f"Crucible can’t fight {name} yet.")
    return pack
