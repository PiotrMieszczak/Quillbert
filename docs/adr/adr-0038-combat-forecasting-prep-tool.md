---
title: "ADR-0038: Combat forecasting is a GM prep tool; it narrows two non-goals"
status: "Accepted"
date: "2026-12-22"
authors: "Piotr Mieszczak"
tags: ["architecture", "decision", "product", "data-model", "crucible"]
supersedes: ""
superseded_by: ""
---

# ADR-0038: Combat forecasting is a GM prep tool; it narrows two non-goals

## Status

Proposed | **Accepted** | Rejected | Superseded | Deprecated

Narrows two non-goals of [the product brief](../product-brief.md): "Not a virtual
tabletop" (its "initiative tracking, or dice rolling") and "Not a rules engine". Both
stand at the table; this ADR allows them only inside a GM's prep.

## Context

- **CON-001**: A GM building an encounter wants to know, before the session, whether it
  is too easy, fair or a likely death. Today that is a guess, or an hour of rolling by
  hand. The GM asked for a combat simulator in the MVP (epic #199, slice #259).
- **CON-002**: The brief excludes initiative tracking and dice rolling as parts of a
  virtual tabletop, a play surface the players share. It excludes a rules engine because
  Quillbert retrieves and explains rules and must never rule on them.
- **CON-003**: A forecast is neither. It runs before the session, only the GM sees it,
  and its result is odds, not a ruling. Nobody plays on it.
- **CON-004**: Citations are trustworthy only because the numbers Quillbert shows come
  from somewhere checkable (ADR-0026, BND-008). A forecast's numbers must come from
  computed fights, never from a model.
- **CON-005**: ADR-0026 item 7 removed Jev, the decision model the first plan used for
  single replays, on privacy grounds.

## Decision

**Crucible forecasts an encounter the GM builds: 1,000 seeded fights computed by a
deterministic engine, shown as odds, and any one of them replayed round by round. It is
GM-only, prep-time, and never a ruling.**

1. **Prep, not play.** Crucible has no player view, no live initiative for a session and
   no rolling for the table. It never answers "what happens now" during play.
2. **Computed, not generated.** Every number, roll and choice comes from the engine
   (`app/domain/combat`). No model call reaches it. Quillbert may set up, run and talk
   about a forecast (ADR-0040), but the figures it quotes are the engine's.
3. **Deterministic.** A fight is a function of the setup and a seed. A forecast is a
   function of the setup and a base seed. The same inputs give the same event log.
4. **A forecast is recomputed, not stored.** An encounter keeps its combatants, the
   party's posture, its base seed and the engine version. Opening it recomputes the
   same numbers. A forecast from an older engine version says so.
5. **Rules packs per system.** The engine's mechanics sit in a pack chosen by the
   campaign's `system_id` (DEC-013). The first is a slim D&D 2024 pack (SRD 5.2.1,
   CC BY 4.0). Whatever a pack ignores is listed beside the result under **Not
   modelled**, never dropped silently.
6. **Combatants are a snapshot.** The encounter stores each combatant's combat values
   (AC, HP, attacks, saves, spells, slots) as JSON, prefilled from `character.stats`
   where the sheet holds them and filled by the GM where it does not. Saving the
   encounter never writes to a character (BND-007).
7. **Not a source.** Encounters and forecasts are never indexed. A replay becomes a
   source only if the GM saves it as a note (BND-008).
8. **No Jev.** ADR-0026 item 7 stands. Opponents choose by the engine's scoring.

## Consequences

### Positive

- **POS-001**: The GM sees odds with intervals in seconds, and can watch the fight
  behind any number.
- **POS-002**: No new trust problem: numbers are reproducible, and the brief's play-time
  lines hold.
- **POS-003**: No forecast table: one `encounter` table, and history is a seed away.

### Negative

- **NEG-001**: Recomputing on open costs about a second per 1,000 fights (ADR-0039).
- **NEG-002**: A combatant snapshot drifts from the character sheet. A later story
  (#209) marks forecasts stale when a profile changes.
- **NEG-003**: The slim pack leaves out positioning, opportunity attacks, concentration
  and reactions; some fights will read easier or harder than at the table. The Not
  modelled list says so on every forecast.

## Alternatives Considered

### Let a model play the fights

- **ALT-001**: **Description**: Ask the chat model to narrate and decide each turn.
- **ALT-002**: **Rejection Reason**: Not reproducible, slow and costly at 1,000 fights,
  and its numbers would be invention presented as fact (ADR-0026).

### Store every forecast

- **ALT-003**: **Description**: A `forecast` table with counts and kept fights.
- **ALT-004**: **Rejection Reason**: The seed already reproduces it. Stored copies go
  stale silently when the engine changes; a recomputed one says which version it used.

## Implementation Notes

- **IMP-001**: Engine in `backend/app/domain/combat/`: `dice.py` (seeded roller),
  `model.py`, `rules5e.py` (the pack), `engine.py` (one fight), `forecast.py`.
- **IMP-002**: Outcomes: clean win, someone drops, a PC dies (party wins), total party
  kill, stalled at 20 rounds. Intervals are 95% Wilson.
- **IMP-003**: Party postures: Steady spends a slot when it beats the free option by its
  cost, Conserve holds slots until an ally is down or the caster is at half HP, Blaze of
  Glory spends at the first useful moment.

## References

- **REF-001**: [Product brief, non-goals](../product-brief.md#explicit-non-goals)
- **REF-002**: [ADR-0026](adr-0026-one-assistant-claim-provenance.md) — provenance, no Jev
- **REF-003**: [ADR-0032](adr-0032-gm-reference-atlas.md) — the earlier narrowing
- **REF-004**: [ADR-0039](adr-0039-combat-engine-python-server.md) — where the engine runs
- **REF-005**: [SRD 5.2.1](https://www.dndbeyond.com/srd) — CC BY 4.0
