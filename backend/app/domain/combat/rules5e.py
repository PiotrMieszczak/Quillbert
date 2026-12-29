"""The slim D&D packs (#259, #295): weapon and natural attacks, AC, HP, saves, crits,
death saves, multiattack, and the SRD combat spells in `spells5e`. Anything else a
combatant lists is reported under Not modelled."""

from dataclasses import dataclass

from app.domain.combat.spells5e import SPELLS, SPELLS_2014, Spell

PACK_ID = "dnd5e-2024-slim"
PACK_ID_2014 = "dnd5e-2014-slim"


@dataclass(frozen=True, eq=False)
class Edition:
    """Where the two rule sets fight differently here."""

    spells: dict[str, Spell]
    # The hardest a concentration save can get; 2014 has no limit.
    concentration_cap: int | None
    # An aura hurts at the start of a creature's turn in 2014, at its end in 2024.
    aura_at_start: bool


E2024 = Edition(SPELLS, concentration_cap=30, aura_at_start=False)
E2014 = Edition(SPELLS_2014, concentration_cap=None, aura_at_start=True)

# Always true of these packs, shown with every forecast.
ALWAYS_NOT_MODELLED = (
    "positioning and terrain",
    "opportunity attacks",
    "reactions (Shield, Counterspell)",
    "what spells do besides damage and healing (slowed, blinded, pushed, a leaping "
    "Chromatic Orb)",
    "resistances and immunities",
)
# Stated beside the result so a number never hides a guess.
ASSUMPTIONS = (
    "Area spells hit up to 3 creatures on the other side; small areas and lines hit "
    "up to 2.",
    "Spirit Guardians hurts each creature once a round. Whoever is caught in a cloud "
    "that stays put (Cloudkill, Insect Plague) walks out after one hit.",
    "Nobody harms a character who is already down.",
)
