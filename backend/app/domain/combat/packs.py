"""Which game systems Crucible can fight: one rules pack per system (ADR-0038
decision 5). A system with no pack is refused, never run under another's rules."""

from app.domain.combat import rules5e
from app.domain.shared import ValidationFailed

PACKS = {"dnd-2024": rules5e.PACK_ID}


def can_fight(system_id: str) -> bool:
    return system_id in PACKS


def require_pack(system_id: str, name: str) -> None:
    if not can_fight(system_id):
        raise ValidationFailed(f"Crucible can’t fight {name} yet.")
