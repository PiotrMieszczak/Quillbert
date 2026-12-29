"""Which game systems Crucible can fight, and by whose rules: one pack per system
(ADR-0038 decision 5, ADR-0041). A system with no pack is refused, never run under
another's rules."""

from collections.abc import Callable
from dataclasses import dataclass
from enum import StrEnum
from functools import partial
from typing import Any

from app.domain.combat import engine, rules5e, traveller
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
    simulate: Callable[[Setup, int], Fight]
    not_modelled: Callable[[Setup], list[str]]
    assumptions: tuple[str, ...]
    postures: bool = True  # the party has something to spend or to save
    # Refuses a setup that could be saved but not fought.
    check: Callable[[Setup], None] = lambda setup: None
    # Party members the pack plays with less than their sheet gives them.
    left_out: Callable[[Setup], list[str]] = lambda setup: []


DND_2024 = Pack(
    rules5e.PACK_ID,
    Rules.DND5E,
    engine.fighter,
    engine.simulate,
    engine.not_modelled,
    rules5e.ASSUMPTIONS,
    check=engine.check,
    left_out=engine.left_out,
)
DND_2014 = Pack(
    rules5e.PACK_ID_2014,
    Rules.DND5E,
    engine.fighter,
    partial(engine.simulate, spells=rules5e.SPELLS_2014),
    partial(engine.not_modelled, spells=rules5e.SPELLS_2014),
    rules5e.ASSUMPTIONS,
    check=engine.check,
    left_out=engine.left_out,
)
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
