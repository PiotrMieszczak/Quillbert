from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.domain.combat import Posture
from app.domain.combat.difficulty5e import CREATURES

CAMEL = ConfigDict(populate_by_name=True, ser_json_by_alias=True)


class AttackIn(BaseModel):
    model_config = CAMEL

    name: str = Field(max_length=120)
    to_hit: int = Field(alias="toHit", ge=-5, le=30)
    damage: str = Field(max_length=40)


class WeaponIn(BaseModel):
    name: str = Field(max_length=120)
    skill: int = Field(-3, ge=-3, le=10)
    melee: bool = False
    # Empty when the sheet has none: it can be shown, not saved or run.
    damage: str = Field("", max_length=40)


class TravellerIn(BaseModel):
    """What a Traveller fighter has in place of AC, HP, attacks and spells."""

    strength: int | None = Field(None, ge=0, le=50)
    dexterity: int | None = Field(None, ge=0, le=50)
    endurance: int | None = Field(None, ge=0, le=50)
    intellect: int | None = Field(None, ge=0, le=50)
    protection: int = Field(0, ge=0, le=50)
    unarmed: int = Field(-3, ge=-3, le=10)
    weapons: list[WeaponIn] = Field(default_factory=list, max_length=6)


class CombatantIn(BaseModel):
    """One side's creature, as docs/api-contract.md Crucible lists it. `count` makes
    identical foes (Goblin ×4)."""

    model_config = CAMEL

    key: str = Field(max_length=60)
    name: str = Field(max_length=120)
    side: Literal["party", "foes"]
    count: int = Field(1, ge=1, le=20)
    # Required by the D&D packs, which refuse a fighter without them.
    ac: int | None = Field(None, ge=0, le=40)
    hp: int | None = Field(None, ge=1, le=2000)
    attacks: list[AttackIn] = Field(default_factory=list, max_length=6)
    multiattack: int = Field(1, ge=1, le=6)
    # What `multiattack` was worked out from ("Wojownik 17"); empty when typed.
    multiattack_from: str = Field("", alias="multiattackFrom", max_length=80)
    initiative: int = Field(0, ge=-5, le=20)
    saves: dict[str, int] = Field(default_factory=dict)
    spell_attack: int = Field(0, alias="spellAttack", ge=-5, le=30)
    spell_dc: int = Field(10, alias="spellDc", ge=0, le=40)
    spell_mod: int = Field(0, alias="spellMod", ge=-5, le=15)
    level: int = Field(1, ge=0, le=30)
    # A foe's Challenge Rating ("1/4", "17"): it sizes the fight, the engine ignores it.
    cr: str | None = Field(None, max_length=3)
    spells: list[str] = Field(default_factory=list, max_length=30)
    slots: dict[str, int] = Field(default_factory=dict)
    is_pc: bool = Field(False, alias="isPc")
    features: list[str] = Field(default_factory=list, max_length=30)
    # Set in a Traveller campaign, null in any other.
    traveller: TravellerIn | None = None
    # Where the values came from: a character's sheet, a cast NPC, the GM, or an idea
    # Quillbert drafted (BND-008). Shown, never trusted for anything else.
    source: Literal["sheet", "npc", "idea", "manual"] = "manual"
    character_id: int | None = Field(None, alias="characterId")

    @field_validator("cr")
    @classmethod
    def _known_cr(cls, value: str | None) -> str | None:
        if value is not None and value not in CREATURES:
            raise ValueError("cr must be 0, 1/8, 1/4, 1/2 or 1 to 30")
        return value

    def stored(self) -> dict[str, Any]:
        return self.model_dump(by_alias=False)


def combatant_out(raw: dict[str, Any]) -> dict[str, Any]:
    return CombatantIn.model_validate(raw).model_dump(by_alias=True)


class CreateEncounterBody(BaseModel):
    model_config = CAMEL

    name: str = Field(max_length=200)
    posture: Posture = Posture.STEADY
    combatants: list[CombatantIn] = Field(default_factory=list, max_length=24)
    base_seed: int | None = Field(None, alias="baseSeed", ge=1, le=2**31 - 1)


class UpdateEncounterBody(BaseModel):
    model_config = CAMEL

    name: str | None = Field(None, max_length=200)
    posture: Posture | None = None
    combatants: list[CombatantIn] | None = Field(None, max_length=24)


class EncounterOut(BaseModel):
    model_config = CAMEL

    id: int
    name: str
    posture: Posture
    base_seed: int = Field(alias="baseSeed")
    engine_version: str = Field(alias="engineVersion")
    combatants: list[dict[str, Any]]


class DraftBody(BaseModel):
    """An unsaved encounter: what is on screen, run without saving (BND-007)."""

    model_config = CAMEL

    posture: Posture = Posture.STEADY
    combatants: list[CombatantIn] = Field(max_length=24)
    seed: int = Field(ge=1, le=2**31 - 1)


class DraftReplayBody(DraftBody):
    index: int = Field(ge=0, le=999)


class ReplayBody(BaseModel):
    index: int = Field(ge=0, le=999)


class CreatureOut(BaseModel):
    """A Challenge Rating's XP, and the AC, HP and damage a turn SRD creatures of about
    that rating have, lowest and highest."""

    cr: str
    xp: int
    ac: tuple[int, int]
    hp: tuple[int, int]
    damage: tuple[int, int]


class DifficultyOut(BaseModel):
    """The SRD's encounter budget: XP a character by level (low, moderate, high)."""

    budget: dict[int, tuple[int, int, int]]
    creatures: list[CreatureOut]
    credit: str


class CountOut(BaseModel):
    n: int
    low: float
    high: float


class KeptOut(BaseModel):
    model_config = CAMEL

    label: str
    index: int
    seed: int
    outcome: str
    rounds: int


class ForecastOut(BaseModel):
    model_config = CAMEL

    base_seed: int = Field(alias="baseSeed")
    fights: int
    engine_version: str = Field(alias="engineVersion")
    # The encounter was saved under another engine version: same seeds, new engine.
    engine_changed: bool = Field(False, alias="engineChanged")
    pack: str
    counts: dict[str, CountOut]
    wins: int
    deaths: int
    outcomes: list[str]
    median_rounds: float = Field(alias="medianRounds")
    rounds_low: int = Field(alias="roundsLow")
    rounds_high: int = Field(alias="roundsHigh")
    kept: list[KeptOut]
    not_modelled: list[str] = Field(alias="notModelled")
    assumptions: list[str]
    # Party members fought without some of their spells: the odds may read low.
    left_out: list[str] = Field(alias="leftOut")
    spent: dict[str, float]


class OptionOut(BaseModel):
    label: str
    score: float


class CombatantStateOut(BaseModel):
    key: str
    hp: int
    status: str


class EventOut(BaseModel):
    round: int
    actor: str
    text: str
    dice: str
    kind: str
    options: list[OptionOut]
    state: list[CombatantStateOut]


class OrderOut(BaseModel):
    key: str
    initiative: int


class FightOut(BaseModel):
    model_config = CAMEL

    seed: int
    outcome: str
    rounds: int
    order: list[OrderOut]
    events: list[EventOut]
