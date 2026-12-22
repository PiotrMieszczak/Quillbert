"""A fixed level-5 party and the #200 spike's foes (6 goblins and a goblin boss), for
tests, the timing spike and the empty-state demo. Stat lines follow the D&D 2024
rules and the SRD 5.2.1 (CC BY 4.0)."""

from app.domain.combat.dice import Dice
from app.domain.combat.model import Attack, Combatant, Posture, Setup, Side


def _a(name: str, to_hit: int, dmg: str) -> Attack:
    return Attack(name, to_hit, Dice.parse(dmg))


def party() -> list[Combatant]:
    return [
        Combatant(
            "bram",
            "Bram",
            Side.PARTY,
            ac=18,
            hp=44,
            attacks=[_a("Longsword", 7, "1d8+4")],
            multiattack=2,
            initiative=1,
            saves={"STR": 7, "CON": 6, "DEX": 1, "WIS": 1},
            level=5,
            is_pc=True,
        ),
        Combatant(
            "thorn",
            "Thorn",
            Side.PARTY,
            ac=15,
            hp=33,
            attacks=[_a("Shortsword", 7, "1d6+4")],
            initiative=4,
            saves={"DEX": 7, "INT": 4, "WIS": 1},
            level=5,
            is_pc=True,
            features=["Sneak Attack"],
        ),
        Combatant(
            "ilse",
            "Ilse",
            Side.PARTY,
            ac=13,
            hp=27,
            attacks=[_a("Dagger", 6, "1d4+3")],
            initiative=3,
            saves={"INT": 7, "WIS": 4, "DEX": 3},
            spell_attack=7,
            spell_dc=15,
            spell_mod=4,
            level=5,
            spells=[
                "Fire Bolt",
                "Magic Missile",
                "Burning Hands",
                "Scorching Ray",
                "Fireball",
                "Shield",
            ],
            slots={1: 4, 2: 3, 3: 2},
            is_pc=True,
        ),
        Combatant(
            "maren",
            "Maren",
            Side.PARTY,
            ac=18,
            hp=38,
            attacks=[_a("Mace", 5, "1d6+2")],
            initiative=0,
            saves={"WIS": 7, "CHA": 5, "DEX": 0},
            spell_attack=7,
            spell_dc=15,
            spell_mod=4,
            level=5,
            spells=[
                "Sacred Flame",
                "Guiding Bolt",
                "Healing Word",
                "Cure Wounds",
                "Spiritual Weapon",
            ],
            slots={1: 4, 2: 3, 3: 2},
            is_pc=True,
        ),
    ]


def goblin(n: int) -> Combatant:
    return Combatant(
        f"goblin-{n}",
        f"Goblin {n}",
        Side.FOES,
        ac=15,
        hp=10,
        attacks=[_a("Scimitar", 4, "1d6+2"), _a("Shortbow", 4, "1d6+2")],
        initiative=2,
        saves={"DEX": 2},
        features=["Nimble Escape"],
    )


def goblin_boss() -> Combatant:
    return Combatant(
        "grik",
        "Grik",
        Side.FOES,
        ac=17,
        hp=21,
        attacks=[_a("Scimitar", 4, "1d6+2")],
        multiattack=2,
        initiative=2,
        saves={"DEX": 2},
        features=["Redirect Attack"],
    )


def spike_setup(posture: Posture = Posture.STEADY) -> Setup:
    return Setup(party() + [goblin(i) for i in range(1, 7)] + [goblin_boss()], posture)
