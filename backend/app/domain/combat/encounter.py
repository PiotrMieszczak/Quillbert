"""A saved encounter (ADR-0038 decisions 4 and 6): both sides as a JSON snapshot, the
party's posture, and the base seed its forecast is recomputed from."""

from dataclasses import dataclass, field
from typing import Any

from app.domain.combat.loop import ENGINE_VERSION
from app.domain.combat.model import MAX_COMBATANTS, Posture, Setup
from app.domain.combat.packs import DND_2024, Pack
from app.domain.shared import ValidationFailed

MAX_NAME = 200
SOURCES = ("sheet", "npc", "idea", "manual")


@dataclass
class Encounter:
    """Mirrors docs/data-model.md `encounter`. Scoped to one campaign (BND-003)."""

    id: int
    campaign_id: str
    name: str
    posture: Posture = Posture.STEADY
    base_seed: int = 1
    engine_version: str = ENGINE_VERSION
    combatants: list[dict[str, Any]] = field(default_factory=list)


def expand(combatants: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """A stored row may carry `count` (Goblin ×4): one fighter per count, keyed and
    numbered so each is its own creature."""
    out: list[dict[str, Any]] = []
    for raw in combatants:
        count = raw.get("count", 1) if isinstance(raw, dict) else 1
        if (
            isinstance(count, bool)
            or not isinstance(count, int)
            or not 1 <= count <= 20
        ):
            raise ValidationFailed("count must be a whole number 1 to 20")
        if count == 1:
            out.append(raw)
            continue
        base = raw.get("key") or raw.get("name") or "foe"
        for i in range(1, count + 1):
            out.append(raw | {"key": f"{base}-{i}", "name": f"{raw.get('name')} {i}"})
    if len(out) > MAX_COMBATANTS:
        raise ValidationFailed(f"At most {MAX_COMBATANTS} combatants.")
    return out


def setup_from(
    combatants: list[dict[str, Any]], posture: Posture, pack: Pack = DND_2024
) -> Setup:
    setup = Setup([pack.fighter(c) for c in expand(combatants)], posture)
    setup.validate()
    return setup


def clean_encounter(encounter: Encounter, pack: Pack = DND_2024) -> Encounter:
    encounter.name = (encounter.name or "").strip()
    if not encounter.name or len(encounter.name) > MAX_NAME:
        raise ValidationFailed(
            f"an encounter needs a name of at most {MAX_NAME} letters"
        )
    for c in encounter.combatants:
        if isinstance(c, dict) and c.get("source") not in (None, *SOURCES):
            raise ValidationFailed(f"source must be one of {', '.join(SOURCES)}")
    if encounter.combatants:
        # Refuses a setup the engine could not run.
        setup_from(encounter.combatants, encounter.posture, pack)
    return encounter
