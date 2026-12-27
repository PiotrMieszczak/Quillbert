"""Crucible's engine: deterministic combat forecasting for GM prep (ADR-0038)."""

from app.domain.combat.dice import Dice, Roller, fight_seed
from app.domain.combat.encounter import Encounter, clean_encounter, setup_from
from app.domain.combat.engine import (
    ENGINE_VERSION,
    Event,
    Fight,
    Option,
    Outcome,
    not_modelled,
    simulate,
)
from app.domain.combat.forecast import FIGHTS, Count, Forecast, Kept, run
from app.domain.combat.model import Attack, Combatant, Posture, Setup, Side
from app.domain.combat.packs import can_fight, require_pack

__all__ = [
    "ENGINE_VERSION",
    "FIGHTS",
    "Attack",
    "Combatant",
    "Count",
    "Dice",
    "Encounter",
    "can_fight",
    "clean_encounter",
    "setup_from",
    "Event",
    "Fight",
    "Forecast",
    "Kept",
    "Option",
    "Outcome",
    "Posture",
    "Roller",
    "Setup",
    "Side",
    "fight_seed",
    "not_modelled",
    "require_pack",
    "run",
    "simulate",
]
