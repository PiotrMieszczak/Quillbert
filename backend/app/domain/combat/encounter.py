"""A saved encounter (ADR-0038 decisions 4 and 6): both sides as a JSON snapshot, the
party's posture, and the base seed its forecast is recomputed from."""

from dataclasses import dataclass, field
from typing import Any

from app.domain.combat.dice import Dice
from app.domain.combat.engine import ENGINE_VERSION
from app.domain.combat.model import (
    ABILITIES,
    MAX_COMBATANTS,
    Attack,
    Combatant,
    Posture,
    Setup,
    Side,
)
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

    def setup(self) -> Setup:
        return setup_from(self.combatants, self.posture)


def _int(raw: dict, key: str, default: int, lo: int, hi: int, who: str) -> int:
    value = raw.get(key, default)
    if isinstance(value, bool) or not isinstance(value, int) or not lo <= value <= hi:
        raise ValidationFailed(f"{who}: {key} must be a whole number {lo} to {hi}")
    return value


def _text(raw: dict, key: str, who: str, limit: int = 120) -> str:
    value = raw.get(key, "")
    if not isinstance(value, str) or len(value) > limit:
        raise ValidationFailed(f"{who}: {key} must be text of at most {limit} letters")
    return value.strip()


def _texts(raw: dict, key: str, who: str) -> list[str]:
    value = raw.get(key) or []
    if not isinstance(value, list) or len(value) > 30:
        raise ValidationFailed(f"{who}: {key} must be a list of at most 30 items")
    return [_text({"v": v}, "v", who) for v in value if str(v).strip()]


def combatant_from(raw: dict[str, Any]) -> Combatant:
    """One stored combatant. Unknown keys are ignored; bad values are refused."""
    if not isinstance(raw, dict):
        raise ValidationFailed("a combatant must be an object")
    name = _text(raw, "name", "combatant")
    who = name or "combatant"
    side = raw.get("side")
    if side not in (Side.PARTY.value, Side.FOES.value):
        raise ValidationFailed(f"{who}: side must be party or foes")
    attacks = []
    for a in raw.get("attacks") or []:
        if not isinstance(a, dict):
            raise ValidationFailed(f"{who}: an attack must be an object")
        attacks.append(
            Attack(
                _text(a, "name", who) or "Attack",
                _int(a, "to_hit", 0, -5, 30, who),
                Dice.parse(_text(a, "damage", who)),
            )
        )
    if len(attacks) > 6:
        raise ValidationFailed(f"{who}: at most 6 attacks")
    saves_raw = raw.get("saves") or {}
    if not isinstance(saves_raw, dict) or not set(saves_raw) <= set(ABILITIES):
        raise ValidationFailed(f"{who}: saves are keyed STR, DEX, CON, INT, WIS, CHA")
    saves = {k: _int(saves_raw, k, 0, -5, 30, who) for k in saves_raw}
    slots_raw = raw.get("slots") or {}
    if not isinstance(slots_raw, dict):
        raise ValidationFailed(f"{who}: slots must map a level to a count")
    slots = {}
    for level, count in slots_raw.items():
        if str(level) not in {str(i) for i in range(1, 10)}:
            raise ValidationFailed(f"{who}: slot levels are 1 to 9")
        slots[int(level)] = _int({"n": count}, "n", 0, 0, 9, who)
    combatant = Combatant(
        key=_text(raw, "key", who, 60) or name,
        name=name,
        side=Side(side),
        ac=_int(raw, "ac", 10, 0, 40, who),
        hp=_int(raw, "hp", 1, 1, 2000, who),
        attacks=attacks,
        multiattack=_int(raw, "multiattack", 1, 1, 6, who),
        initiative=_int(raw, "initiative", 0, -5, 20, who),
        saves=saves,
        spell_attack=_int(raw, "spell_attack", 0, -5, 30, who),
        spell_dc=_int(raw, "spell_dc", 10, 0, 40, who),
        spell_mod=_int(raw, "spell_mod", 0, -5, 15, who),
        level=_int(raw, "level", 1, 0, 30, who),
        spells=_texts(raw, "spells", who),
        slots=slots,
        is_pc=bool(raw.get("is_pc", False)),
        features=_texts(raw, "features", who),
    )
    combatant.validate()
    return combatant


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


def setup_from(combatants: list[dict[str, Any]], posture: Posture) -> Setup:
    setup = Setup([combatant_from(c) for c in expand(combatants)], posture)
    setup.validate()
    return setup


def clean_encounter(encounter: Encounter) -> Encounter:
    encounter.name = (encounter.name or "").strip()
    if not encounter.name or len(encounter.name) > MAX_NAME:
        raise ValidationFailed(
            f"an encounter needs a name of at most {MAX_NAME} letters"
        )
    for c in encounter.combatants:
        if isinstance(c, dict) and c.get("source") not in (None, *SOURCES):
            raise ValidationFailed(f"source must be one of {', '.join(SOURCES)}")
    if encounter.combatants:
        encounter.setup()  # refuses a setup the engine could not run
    return encounter
