---
title: "ADR-0047: Crucible casts from the SRD's own figures, by slot, with one concentration"
status: "Accepted"
date: "2026-12-29"
authors: "Piotr Mieszczak"
tags: ["architecture", "decision", "combat", "crucible", "ag-ui"]
supersedes: ""
superseded_by: ""
---

# ADR-0047: Crucible casts from the SRD's own figures, by slot, with one concentration

## Status

Proposed | **Accepted** | Rejected | Superseded | Deprecated

Extends [ADR-0038](adr-0038-combat-forecasting-prep-tool.md) decisions 2 and 5 and
[ADR-0041](adr-0041-combat-rules-packs.md). Both stand.

## Context

- **CON-001**: The D&D packs knew 11 spells, none above level 3, and a higher slot added
  nothing: a level 9 Fireball rolled 8d6 (#295). A level 17 caster fought like a level 5 one.
- **CON-002**: Foes could not cast from a chat draft at all.
- **CON-003**: The engine has no map, so who stands in an area is a guess, and a guess must be
  stated (ADR-0038 decision 5).
- **CON-004**: 1,000 fights must fit in 5 seconds (ADR-0039).

## Decision

1. **One table per edition, from its own SRD.** 56 damage and healing spells of levels 0 to 9
   for 2024 (SRD 5.2.1), 50 for 2014 (SRD 5.1). A spell the SRD of an edition does not have is
   under Not modelled there, never borrowed from the other.
2. **A slot adds what the spell's text says**, and the engine picks the slot by what it adds
   against what the slot is worth keeping. Foes keep nothing for tomorrow.
3. **One concentration at a time.** A new one ends the old one, a hit asks for the
   Constitution save (DC at most 30 in 2024), and dropping ends it.
4. **Spells that go on do so by three rules**: on the foes' own turns (Spirit Guardians), again
   for an action (Moonbeam, Sunbeam), or again for a bonus action (Spiritual Weapon).
5. **Without a map, less rather than more.** An area catches 3 creatures, a small one or a line
   2. Spirit Guardians hurts each creature once a round. A cloud that stays put hits once.
6. **Foes cast by the same rules.** `open_encounter_draft` gains `spells`, `saveDc`,
   `casterLevel` and `slots`; a spell cast so many times a day goes in as slots. No new tool,
   and nothing is saved (ADR-0011).
7. **Finishing a fighter counts for what it stops.** Everyone, foes included, values putting a
   target out by the damage that target would still have done.

## Consequences

### Positive

- **POS-001**: Turns worked out by hand from the SRD are tests, dice included.
- **POS-002**: Traveller fights are unchanged, event for event.

### Negative

- **NEG-001**: D&D fights differ from before on the same seed, so the engine version is now 0.3
  and a saved encounter says it last ran on another.
- **NEG-002**: Foes now finish characters who are nearly down (decision 7). Before, they left
  them alone, and a weaker healing spell could win more fights.
- **NEG-003**: What a spell does besides damage and healing (slowed, blinded, pushed) is not
  played, and the forecast says so.
- **NEG-004**: A spell the SRD lacks but the Player's Handbook has stays Not modelled.

## Alternatives Considered

### Put the fighters on a grid

- **ALT-001**: **Description**: Real positions, so areas and auras catch who they would catch.
- **ALT-002**: **Rejection Reason**: Crucible is a forecast, not a tabletop (ADR-0038). It would
  need a map for every encounter and would not fit the time cap.

### Let the model describe a spell the pack does not know

- **ALT-003**: **Description**: Quillbert turns a spell's text into dice for the engine.
- **ALT-004**: **Rejection Reason**: Breaks ADR-0038 decision 2: nobody could check the odds.

## Implementation Notes

- **IMP-001**: `backend/app/domain/combat/spells5e.py` holds both tables and the Polish names;
  `engine.py` chooses and casts; `rules5e.py` holds where the editions differ.
- **IMP-002**: `tests/domain/combat/test_spells.py` holds the turns worked out by hand.
- **IMP-003**: A forecast does not write the event log. Only a replay does.

## References

- **REF-001**: [ADR-0038](adr-0038-combat-forecasting-prep-tool.md): the engine
- **REF-002**: [ADR-0039](adr-0039-combat-engine-python-server.md): the time cap
- **REF-003**: [SRD 5.1 and 5.2.1](https://www.dndbeyond.com/srd): CC BY 4.0
