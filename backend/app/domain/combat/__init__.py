"""Crucible's engine: deterministic combat forecasting for GM prep (ADR-0038)."""

from app.domain.combat.dice import Dice, Roller, fight_seed
from app.domain.combat.difficulty5e import NO_BUDGET, budget_lines, level_of
from app.domain.combat.encounter import Encounter, clean_encounter, setup_from
from app.domain.combat.engine import not_modelled, simulate
from app.domain.combat.forecast import FIGHTS, Count, Forecast, Kept, run
from app.domain.combat.loop import ENGINE_VERSION, Event, Fight, Option, Outcome
from app.domain.combat.model import Attack, Combatant, Posture, Setup, Side
from app.domain.combat.packs import Pack, Rules, pack_for, require_pack

__all__ = [
    "ENGINE_VERSION",
    "FIGHTS",
    "NO_BUDGET",
    "Attack",
    "Combatant",
    "Count",
    "Dice",
    "Encounter",
    "budget_lines",
    "clean_encounter",
    "level_of",
    "setup_from",
    "Event",
    "Fight",
    "Forecast",
    "Kept",
    "Option",
    "Outcome",
    "Pack",
    "Posture",
    "Roller",
    "Rules",
    "Setup",
    "Side",
    "fight_seed",
    "not_modelled",
    "pack_for",
    "require_pack",
    "run",
    "simulate",
]
