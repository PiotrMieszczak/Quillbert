---
title: "ADR-0041: One combat loop, a rules pack per system, each with its own stat block"
status: "Accepted"
date: "2026-12-27"
authors: "Piotr Mieszczak"
tags: ["architecture", "decision", "combat", "crucible", "traveller"]
supersedes: ""
superseded_by: ""
---

# ADR-0041: One combat loop, a rules pack per system, each with its own stat block

## Status

Proposed | **Accepted** | Rejected | Superseded | Deprecated

Extends [ADR-0038](adr-0038-combat-forecasting-prep-tool.md) decision 5, which asked for a
pack per system and shipped one. ADR-0038 stands.

## Context

- **CON-001**: The engine was the D&D 2024 pack: a d20 against AC, HP, death saves and
  spell slots were written into the fight itself.
- **CON-002**: A Traveller 2e fighter has no AC, HP or level. Attacks are 2D plus skill
  against 8, the margin adds to damage, armour subtracts, and damage comes off END, STR
  and DEX, which weakens the fighter as it goes.
- **CON-003**: Crucible must work whatever system the campaign plays (Piotr, 2026-12-27),
  and a saved D&D encounter must keep its numbers for the same seed (ADR-0038 decision 4).
- **CON-004**: The Traveller rulebook is all rights reserved. Game mechanics can be
  implemented; its text and tables cannot ship.

## Decision

1. **A shared loop.** `loop.py` owns what no system changes: rounds, sides, the event log,
   the outcome and the round cap. A pack supplies initiative, a turn, wounds and what a
   fighter who is down does.
2. **A pack is data plus functions.** `packs.py` maps `system_id` to a `Pack`: id, how a
   stored combatant is read and checked, how one fight runs, what it leaves out, what it
   assumes, and whether the party has a posture. A system with no pack is refused.
3. **Three packs.** `dnd-2024`; `dnd-2014`, the same rules with the SRD 5.1 healing dice;
   and `traveller-2e`, written from the mechanics in our own words.
4. **A block per stat block.** A Traveller combatant carries its values in a `traveller`
   object and leaves `ac` and `hp` null. A pack refuses a combatant without its own values,
   so one system's numbers are never read as another's.
5. **`crucible` names the stat block.** `GET /systems` and a campaign say `dnd5e`,
   `traveller` or null. Setup's fields and examples, prefill, and the foe lines of
   `open_encounter_draft` follow it.
6. **No posture in Traveller.** Its slim pack has nothing to spend or save, so setup hides
   the choice and the server withholds `set_posture`.

## Consequences

### Positive

- **POS-001**: Every system a campaign can choose today can be forecast and replayed.
- **POS-002**: D&D 2024 fights are unchanged, event for event, so the engine version stays.
- **POS-003**: A new system is one module, one entry in `PACKS` and one set of fields.

### Negative

- **NEG-001**: The Traveller pack leaves out range bands, cover, dodging, weapon traits,
  ammunition and morale. It says so on every forecast.
- **NEG-002**: Animals and robots, which have Hits in place of characteristics, must be
  entered as STR, DEX and END.
- **NEG-003**: An encounter saved in a Traveller campaign before this has D&D values. It
  opens with them cleared and the characters' own sheets read again.

## Alternatives Considered

### Map Traveller onto AC and HP

- **ALT-001**: **Description**: Convert characteristics to HP and Protection to AC.
- **ALT-002**: **Rejection Reason**: Effect, armour that subtracts and wounds that weaken
  the fighter do not survive it. The odds would look exact and be wrong.

### One generic pack for every system

- **ALT-003**: **Description**: Attack chance, damage and toughness, set by hand (#204).
- **ALT-004**: **Rejection Reason**: Still useful for homebrew, and still open there. It
  cannot fill itself from a sheet or show the rolls a table would make.

## Implementation Notes

- **IMP-001**: `backend/app/domain/combat/`: `loop.py`, `packs.py`, `engine.py` and
  `rules5e.py` (D&D), `traveller.py`, `stored.py` (reading a saved combatant).
- **IMP-002**: `tests/domain/combat/test_traveller.py` scripts the dice of three fights
  worked out by hand.
- **IMP-003**: Damage past END comes off the higher of STR and DEX, the choice that keeps
  the target standing longest. Nobody attacks a fighter who is already unconscious.

## References

- **REF-001**: [ADR-0038](adr-0038-combat-forecasting-prep-tool.md): the engine and its packs
- **REF-002**: [ADR-0040](adr-0040-crucible-ag-ui-tools.md): the tools a foe line reaches
- **REF-003**: [SRD 5.1 and 5.2.1](https://www.dndbeyond.com/srd): CC BY 4.0
